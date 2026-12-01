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
	"errors"
	"slices"
	"sort"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	k8stypes "k8s.io/apimachinery/pkg/types"
	k8svalidation "k8s.io/apimachinery/pkg/util/validation"
	"k8s.io/klog/v2"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/oam-dev/kubevela/apis/core.oam.dev/v1beta1"
	"github.com/oam-dev/kubevela/pkg/multicluster"
	pkgUtils "github.com/oam-dev/kubevela/pkg/utils"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/domain/repository"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

const labelPromote = "wax100.io/promote"

func isLocalClusterName(clusterName string) bool {
	return clusterName == "" || clusterName == multicluster.ClusterLocalName
}

// isDeletableDevNamespace returns true only for writable Dev target namespaces
// that are not terminating and not promoted to production (wax100.io/promote=true).
func isDeletableDevNamespace(ns *corev1.Namespace) bool {
	if !isWritableDevNamespace(ns) || ns.DeletionTimestamp != nil {
		return false
	}
	return ns.Labels[labelPromote] != "true"
}

func collectReferencedLocalNamespaces(ctx context.Context, store datastore.DataStore) (map[string]struct{}, error) {
	referenced := make(map[string]struct{})
	envs, err := store.List(ctx, &model.Env{}, &datastore.ListOptions{})
	if err != nil {
		return nil, err
	}
	for _, entity := range envs {
		if env, ok := entity.(*model.Env); ok && env.Namespace != "" {
			referenced[env.Namespace] = struct{}{}
		}
	}
	targets, err := store.List(ctx, &model.Target{}, &datastore.ListOptions{})
	if err != nil {
		return nil, err
	}
	for _, entity := range targets {
		t, ok := entity.(*model.Target)
		if ok && t.Cluster != nil && isLocalClusterName(t.Cluster.ClusterName) && t.Cluster.Namespace != "" {
			referenced[t.Cluster.Namespace] = struct{}{}
		}
	}
	return referenced, nil
}

func hasActiveApplicationsInNamespace(ctx context.Context, cli client.Client, nsName string) (bool, error) {
	var appList v1beta1.ApplicationList
	if err := cli.List(ctx, &appList, client.InNamespace(nsName)); err != nil {
		return false, err
	}
	for i := range appList.Items {
		if appList.Items[i].DeletionTimestamp == nil {
			return true, nil
		}
	}
	return false, nil
}

// ListUnusedDevNamespaces returns all writable, unpromoted Dev namespaces on the local cluster
// that are no longer referenced by any VelaUX Environment, Delivery Target, or active Application CR.
func (c *clusterServiceImpl) ListUnusedDevNamespaces(ctx context.Context, clusterName string) (*apisv1.ListUnusedDevNamespacesResponse, error) {
	if !isLocalClusterName(clusterName) || c.K8sClient == nil || c.Store == nil {
		return &apisv1.ListUnusedDevNamespacesResponse{Namespaces: []apisv1.UnusedDevNamespaceItem{}}, nil
	}
	referenced, err := collectReferencedLocalNamespaces(ctx, c.Store)
	if err != nil {
		return nil, err
	}
	var nsList corev1.NamespaceList
	if err := c.K8sClient.List(ctx, &nsList); err != nil {
		return nil, err
	}
	items := make([]apisv1.UnusedDevNamespaceItem, 0)
	for i := range nsList.Items {
		ns := &nsList.Items[i]
		if !isDeletableDevNamespace(ns) {
			continue
		}
		if _, used := referenced[ns.Name]; used {
			continue
		}
		hasApps, appErr := hasActiveApplicationsInNamespace(ctx, c.K8sClient, ns.Name)
		if appErr != nil || hasApps {
			continue
		}
		items = append(items, apisv1.UnusedDevNamespaceItem{
			Name:       ns.Name,
			CreateTime: ns.CreationTimestamp.Time,
		})
	}
	sort.Slice(items, func(i, j int) bool {
		return items[i].Name < items[j].Name
	})
	return &apisv1.ListUnusedDevNamespacesResponse{Namespaces: items}, nil
}

func isProtectedNamespaceByName(name string) bool {
	if _, protected := protectedSecretNamespaces[name]; protected {
		return true
	}
	for _, prefix := range protectedSecretNamespacePrefixes {
		if len(name) >= len(prefix) && name[:len(prefix)] == prefix {
			return true
		}
	}
	return false
}

// DeleteClusterNamespace deletes an unused writable Dev Kubernetes namespace on the local cluster.
func (c *clusterServiceImpl) DeleteClusterNamespace(ctx context.Context, clusterName, namespace string) error {
	if !isLocalClusterName(clusterName) {
		return bcode.ErrDevNamespaceProtected
	}
	if namespace == "" || len(k8svalidation.IsDNS1123Label(namespace)) > 0 || isProtectedNamespaceByName(namespace) {
		return bcode.ErrDevNamespaceProtected
	}
	var ns corev1.Namespace
	if err := c.KubeClientGetNamespace(ctx, namespace, &ns); err != nil {
		return err
	}
	if ns.Name == "" || ns.DeletionTimestamp != nil {
		return nil
	}
	if !isDeletableDevNamespace(&ns) {
		return bcode.ErrDevNamespaceProtected
	}
	referenced, err := collectReferencedLocalNamespaces(ctx, c.Store)
	if err != nil {
		return err
	}
	if _, used := referenced[namespace]; used {
		return bcode.ErrDevNamespaceInUse
	}
	hasApps, err := hasActiveApplicationsInNamespace(ctx, c.K8sClient, namespace)
	if err != nil {
		return err
	}
	if hasApps {
		return bcode.ErrDevNamespaceInUse
	}
	if err := c.K8sClient.Delete(ctx, &ns); err != nil && !apierrors.IsNotFound(err) {
		return err
	}
	return nil
}

func (c *clusterServiceImpl) KubeClientGetNamespace(ctx context.Context, namespace string, ns *corev1.Namespace) error {
	if err := c.K8sClient.Get(ctx, k8stypes.NamespacedName{Name: namespace}, ns); err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return err
	}
	return nil
}

func deleteDevNamespaceIfUnused(ctx context.Context, store datastore.DataStore, cli client.Client, nsName string) error {
	if nsName == "" || store == nil || cli == nil {
		return nil
	}
	var ns corev1.Namespace
	if err := cli.Get(ctx, k8stypes.NamespacedName{Name: nsName}, &ns); err != nil {
		if apierrors.IsNotFound(err) {
			return nil
		}
		return err
	}
	if !isDeletableDevNamespace(&ns) {
		return nil
	}
	referenced, err := collectReferencedLocalNamespaces(ctx, store)
	if err != nil {
		return err
	}
	if _, used := referenced[nsName]; used {
		return nil
	}
	hasApps, err := hasActiveApplicationsInNamespace(ctx, cli, nsName)
	if err != nil || hasApps {
		return err
	}
	if err := cli.Delete(ctx, &ns); err != nil && !apierrors.IsNotFound(err) {
		return err
	}
	klog.Infof("deleted unused Dev namespace %s", pkgUtils.Sanitize(nsName))
	return nil
}

// DeleteTargetWithOptions deletes a Delivery Target and, when deleteNamespace is true,
// also deletes its writable Dev Kubernetes namespace if no other Env/Target/Application uses it.
func (dt *targetServiceImpl) DeleteTargetWithOptions(ctx context.Context, targetName string, deleteNamespace bool) error {
	if !deleteNamespace {
		return dt.DeleteTarget(ctx, targetName)
	}
	ddt, err := dt.GetTarget(ctx, targetName)
	if errors.Is(err, datastore.ErrRecordExist) {
		return nil
	}
	if err != nil {
		return err
	}
	envs, err := dt.Store.List(ctx, &model.Env{}, nil)
	if err != nil {
		return err
	}
	for _, e := range envs {
		if slices.Contains(e.(*model.Env).Targets, targetName) {
			return bcode.ErrTargetInUseByEnv
		}
	}
	if ddt.Cluster == nil || !isLocalClusterName(ddt.Cluster.ClusterName) || ddt.Cluster.Namespace == "" || dt.K8sClient == nil {
		return dt.DeleteTarget(ctx, targetName)
	}
	allTargets, err := dt.Store.List(ctx, &model.Target{}, nil)
	if err != nil {
		return err
	}
	for _, entity := range allTargets {
		t := entity.(*model.Target)
		if t.Name != ddt.Name && t.Cluster != nil && *t.Cluster == *ddt.Cluster {
			return dt.DeleteTarget(ctx, targetName)
		}
	}
	var ns corev1.Namespace
	if getErr := dt.K8sClient.Get(ctx, k8stypes.NamespacedName{Name: ddt.Cluster.Namespace}, &ns); getErr != nil || !isDeletableDevNamespace(&ns) {
		return dt.DeleteTarget(ctx, targetName)
	}
	candidateNs := ddt.Cluster.Namespace
	if err = managePrivilegesForTarget(ctx, dt.K8sClient, ddt, true); err != nil {
		return err
	}
	if err = dt.Store.Delete(ctx, &model.Target{Name: targetName}); err != nil {
		if errors.Is(err, datastore.ErrRecordNotExist) {
			return bcode.ErrTargetNotExist
		}
		return err
	}
	if nsErr := deleteDevNamespaceIfUnused(ctx, dt.Store, dt.K8sClient, candidateNs); nsErr != nil {
		klog.Warningf("delete Dev namespace %s after target %s deletion failed: %v", pkgUtils.Sanitize(candidateNs), pkgUtils.Sanitize(ddt.Name), nsErr)
		_ = repository.DeleteTargetNamespace(ctx, dt.K8sClient, ddt.Cluster.ClusterName, ddt.Cluster.Namespace)
	}
	return nil
}

// DeleteEnvWithOptions deletes an Environment and, when deleteNamespace is true,
// also cleans up any exclusive Delivery Targets bound solely to this Environment's Dev namespace
// and deletes the underlying Dev Kubernetes namespace if unused.
func (p *envServiceImpl) DeleteEnvWithOptions(ctx context.Context, envName string, deleteNamespace bool) error {
	env := &model.Env{Name: envName}
	if err := p.Store.Get(ctx, env); err != nil {
		if errors.Is(err, datastore.ErrRecordNotExist) {
			return nil
		}
		return err
	}
	if err := requireAuthorizedProject(ctx, env.Project); err != nil {
		return err
	}
	if err := p.DeleteEnv(ctx, envName); err != nil {
		return err
	}
	if !deleteNamespace || env.Namespace == "" || p.KubeClient == nil {
		return nil
	}
	p.deleteExclusiveEnvTargets(ctx, env)
	if nsErr := deleteDevNamespaceIfUnused(ctx, p.Store, p.KubeClient, env.Namespace); nsErr != nil {
		klog.Warningf("delete Dev namespace %s after env %s deletion failed: %v", pkgUtils.Sanitize(env.Namespace), pkgUtils.Sanitize(env.Name), nsErr)
	}
	return nil
}

func (p *envServiceImpl) deleteExclusiveEnvTargets(ctx context.Context, deletedEnv *model.Env) {
	if len(deletedEnv.Targets) == 0 {
		return
	}
	otherEnvTargets := make(map[string]struct{})
	if envs, err := p.Store.List(ctx, &model.Env{}, &datastore.ListOptions{}); err == nil {
		for _, entity := range envs {
			if e, ok := entity.(*model.Env); ok {
				for _, tn := range e.Targets {
					otherEnvTargets[tn] = struct{}{}
				}
			}
		}
	}
	for _, targetName := range deletedEnv.Targets {
		if _, stillUsed := otherEnvTargets[targetName]; stillUsed {
			continue
		}
		t := &model.Target{Name: targetName}
		if err := p.Store.Get(ctx, t); err != nil {
			continue
		}
		if t.Cluster == nil || !isLocalClusterName(t.Cluster.ClusterName) || t.Cluster.Namespace != deletedEnv.Namespace {
			continue
		}
		_ = managePrivilegesForTarget(ctx, p.KubeClient, t, true)
		_ = p.Store.Delete(ctx, t)
	}
}
