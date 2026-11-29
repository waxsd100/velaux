/*
Copyright 2026 The KubeVela Authors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

	http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package service

import (
	"context"
	"sort"
	"strings"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	k8stypes "k8s.io/apimachinery/pkg/types"
	k8svalidation "k8s.io/apimachinery/pkg/util/validation"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/oam-dev/kubevela/pkg/oam"

	"github.com/kubevela/velaux/pkg/server/domain/repository"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

const (
	labelManagedBy           = "app.kubernetes.io/managed-by"
	labelSyncAlias           = "app.oam.dev/sync-alias"
	annotationServiceAccount = "kubernetes.io/service-account.name"
)

var protectedSecretNamespaces = map[string]struct{}{
	"default":               {},
	"prod":                  {},
	"infra":                 {},
	"kyverno":               {},
	"external-secrets":      {},
	"reloader":              {},
	"headlamp":              {},
	"dev-access":            {},
	"resource-group-system": {},
	"vela-system":           {},
	"velaux-store":          {},
}

var protectedSecretNamespacePrefixes = []string{
	"prod-",
	"kube-",
	"gke-",
	"gmp-",
	"config-management-",
}

// isWritableDevNamespace returns true only for Dev target namespaces managed outside Config Sync
// and outside protected/production namespaces (defense-in-depth alongside RBAC/VAP/Kyverno).
func isWritableDevNamespace(ns *corev1.Namespace) bool {
	if ns == nil || ns.Name == "" {
		return false
	}
	if _, protected := protectedSecretNamespaces[ns.Name]; protected {
		return false
	}
	for _, prefix := range protectedSecretNamespacePrefixes {
		if strings.HasPrefix(ns.Name, prefix) {
			return false
		}
	}
	if ns.Labels == nil {
		return false
	}
	if _, managed := ns.Labels[labelManagedBy]; managed {
		return false
	}
	return ns.Labels[oam.LabelRuntimeNamespaceUsage] == oam.VelaNamespaceUsageTarget
}

func secretMetadataItem(s *corev1.Secret) apisv1.EnvSecretItem {
	keys := make([]string, 0, len(s.Data))
	for k := range s.Data {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return apisv1.EnvSecretItem{
		Name:       s.Name,
		Keys:       keys,
		CreateTime: s.CreationTimestamp.Time,
	}
}

func validateSecretName(name string) error {
	if name == "" || len(k8svalidation.IsDNS1123Subdomain(name)) > 0 {
		return bcode.ErrEnvSecretInvalidName
	}
	return nil
}

func validateSecretKey(key string) error {
	if key == "" || len(k8svalidation.IsConfigMapKey(key)) > 0 {
		return bcode.ErrEnvSecretInvalidData
	}
	return nil
}

func (p *envServiceImpl) resolveEnvNamespace(ctx context.Context, envName string) (string, *corev1.Namespace, error) {
	env, err := repository.GetEnv(ctx, p.Store, envName)
	if err != nil {
		return "", nil, err
	}
	if err := requireAuthorizedProject(ctx, env.Project); err != nil {
		return "", nil, err
	}
	ns := &corev1.Namespace{}
	if err := p.KubeClient.Get(ctx, k8stypes.NamespacedName{Name: env.Namespace}, ns); err != nil {
		if apierrors.IsNotFound(err) {
			return env.Namespace, nil, nil
		}
		return env.Namespace, nil, err
	}
	return env.Namespace, ns, nil
}

// ListEnvSecrets lists Opaque Secret metadata (names and key names only; values are never returned)
// in an environment's namespace. Non-Dev/production namespaces return writable=false without listing Secrets.
func (p *envServiceImpl) ListEnvSecrets(ctx context.Context, envName string) (*apisv1.ListEnvSecretsResponse, error) {
	nsName, ns, err := p.resolveEnvNamespace(ctx, envName)
	if err != nil {
		return nil, err
	}
	if !isWritableDevNamespace(ns) {
		return &apisv1.ListEnvSecretsResponse{
			Secrets:   []apisv1.EnvSecretItem{},
			Namespace: nsName,
			Writable:  false,
		}, nil
	}

	var list corev1.SecretList
	if err := p.KubeClient.List(ctx, &list, client.InNamespace(nsName)); err != nil {
		return nil, err
	}
	items := make([]apisv1.EnvSecretItem, 0, len(list.Items))
	for i := range list.Items {
		s := &list.Items[i]
		if s.Type != corev1.SecretTypeOpaque {
			continue
		}
		if _, isSAToken := s.Annotations[annotationServiceAccount]; isSAToken {
			continue
		}
		items = append(items, secretMetadataItem(s))
	}
	sort.Slice(items, func(i, j int) bool {
		return items[i].Name < items[j].Name
	})
	return &apisv1.ListEnvSecretsResponse{
		Secrets:   items,
		Namespace: nsName,
		Writable:  true,
	}, nil
}

// UpsertEnvSecret creates or updates an Opaque Secret in a writable Dev environment namespace.
// Existing keys listed in KeepKeys are preserved unchanged; keys in Data are written/overwritten.
func (p *envServiceImpl) UpsertEnvSecret(ctx context.Context, envName, secretName string, req apisv1.UpsertEnvSecretRequest) (*apisv1.EnvSecretItem, error) {
	if err := validateSecretName(secretName); err != nil {
		return nil, err
	}
	for k := range req.Data {
		if err := validateSecretKey(k); err != nil {
			return nil, err
		}
	}
	for _, k := range req.KeepKeys {
		if err := validateSecretKey(k); err != nil {
			return nil, err
		}
	}

	nsName, ns, err := p.resolveEnvNamespace(ctx, envName)
	if err != nil {
		return nil, err
	}
	if !isWritableDevNamespace(ns) {
		return nil, bcode.ErrEnvSecretReadOnly
	}

	existing := &corev1.Secret{}
	err = p.KubeClient.Get(ctx, k8stypes.NamespacedName{Namespace: nsName, Name: secretName}, existing)
	if err != nil && !apierrors.IsNotFound(err) {
		return nil, err
	}

	if apierrors.IsNotFound(err) {
		if len(req.Data) == 0 {
			return nil, bcode.ErrEnvSecretInvalidData
		}
		data := make(map[string][]byte, len(req.Data))
		for k, v := range req.Data {
			data[k] = []byte(v)
		}
		created := &corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:      secretName,
				Namespace: nsName,
				Labels: map[string]string{
					labelSyncAlias: secretName,
				},
			},
			Type: corev1.SecretTypeOpaque,
			Data: data,
		}
		if err := p.KubeClient.Create(ctx, created); err != nil {
			return nil, err
		}
		item := secretMetadataItem(created)
		return &item, nil
	}

	// Refuse to modify non-Opaque or service-account-bound Secrets.
	if existing.Type != corev1.SecretTypeOpaque {
		return nil, bcode.ErrEnvSecretReadOnly
	}
	if _, isSAToken := existing.Annotations[annotationServiceAccount]; isSAToken {
		return nil, bcode.ErrEnvSecretReadOnly
	}

	merged := make(map[string][]byte, len(req.KeepKeys)+len(req.Data))
	for _, k := range req.KeepKeys {
		if oldVal, ok := existing.Data[k]; ok {
			cp := make([]byte, len(oldVal))
			copy(cp, oldVal)
			merged[k] = cp
		}
	}
	for k, v := range req.Data {
		merged[k] = []byte(v)
	}
	if len(merged) == 0 {
		return nil, bcode.ErrEnvSecretInvalidData
	}

	if existing.Labels == nil {
		existing.Labels = map[string]string{}
	}
	existing.Labels[labelSyncAlias] = secretName
	existing.Data = merged
	existing.StringData = nil

	if err := p.KubeClient.Update(ctx, existing); err != nil {
		return nil, err
	}
	item := secretMetadataItem(existing)
	return &item, nil
}

// DeleteEnvSecret deletes an Opaque Secret from a writable Dev environment namespace.
func (p *envServiceImpl) DeleteEnvSecret(ctx context.Context, envName, secretName string) error {
	if err := validateSecretName(secretName); err != nil {
		return err
	}
	nsName, ns, err := p.resolveEnvNamespace(ctx, envName)
	if err != nil {
		return err
	}
	if !isWritableDevNamespace(ns) {
		return bcode.ErrEnvSecretReadOnly
	}

	existing := &corev1.Secret{}
	if err := p.KubeClient.Get(ctx, k8stypes.NamespacedName{Namespace: nsName, Name: secretName}, existing); err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return err
	}
	if existing.Type != corev1.SecretTypeOpaque {
		return bcode.ErrEnvSecretReadOnly
	}
	if _, isSAToken := existing.Annotations[annotationServiceAccount]; isSAToken {
		return bcode.ErrEnvSecretReadOnly
	}
	return p.KubeClient.Delete(ctx, existing)
}
