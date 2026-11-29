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
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	k8stypes "k8s.io/apimachinery/pkg/types"
	k8svalidation "k8s.io/apimachinery/pkg/util/validation"
	"sigs.k8s.io/controller-runtime/pkg/client"

	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

const (
	annotationRestartedAt = "kubectl.kubernetes.io/restartedAt"
	maxScaleReplicas      = int32(20)
)

var systemJobTemplateLabels = []string{
	"controller-uid",
	"batch.kubernetes.io/controller-uid",
	"job-name",
	"batch.kubernetes.io/job-name",
}

func validateResourceName(name string) error {
	if name == "" || len(k8svalidation.IsDNS1123Subdomain(name)) > 0 {
		return bcode.ErrEnvResourceActionInvalid
	}
	return nil
}

func eventTimestamp(ev *corev1.Event) time.Time {
	if !ev.LastTimestamp.IsZero() {
		return ev.LastTimestamp.Time
	}
	if !ev.EventTime.IsZero() {
		return ev.EventTime.Time
	}
	return ev.CreationTimestamp.Time
}

func eventFirstTimestamp(ev *corev1.Event) time.Time {
	if !ev.FirstTimestamp.IsZero() {
		return ev.FirstTimestamp.Time
	}
	if !ev.EventTime.IsZero() {
		return ev.EventTime.Time
	}
	return ev.CreationTimestamp.Time
}

// ListEnvResourceEvents lists Kubernetes Events in an environment's namespace (filtered by kind/name when given)
// and reports whether mutating Dev resource actions are permitted in that namespace.
func (p *envServiceImpl) ListEnvResourceEvents(ctx context.Context, envName, kind, name string) (*apisv1.ListEnvResourceEventsResponse, error) {
	nsName, ns, err := p.resolveEnvNamespace(ctx, envName)
	if err != nil {
		return nil, err
	}
	writable := isWritableDevNamespace(ns)
	if ns == nil {
		return &apisv1.ListEnvResourceEventsResponse{
			Events:    []apisv1.EnvResourceEventItem{},
			Namespace: nsName,
			Writable:  false,
		}, nil
	}

	var list corev1.EventList
	if err := p.KubeClient.List(ctx, &list, client.InNamespace(nsName)); err != nil {
		return nil, err
	}

	wantKind := strings.TrimSpace(kind)
	wantName := strings.TrimSpace(name)
	items := make([]apisv1.EnvResourceEventItem, 0, len(list.Items))
	for i := range list.Items {
		ev := &list.Items[i]
		if wantKind != "" && !strings.EqualFold(ev.InvolvedObject.Kind, wantKind) {
			continue
		}
		if wantName != "" && ev.InvolvedObject.Name != wantName {
			continue
		}
		source := ev.Source.Component
		if source == "" {
			source = ev.ReportingController
		}
		count := ev.Count
		if count == 0 {
			count = 1
		}
		items = append(items, apisv1.EnvResourceEventItem{
			Type:           ev.Type,
			Reason:         ev.Reason,
			Message:        ev.Message,
			Count:          count,
			Source:         source,
			FirstTimestamp: eventFirstTimestamp(ev),
			LastTimestamp:  eventTimestamp(ev),
		})
	}

	sort.Slice(items, func(i, j int) bool {
		return items[i].LastTimestamp.After(items[j].LastTimestamp)
	})
	return &apisv1.ListEnvResourceEventsResponse{
		Events:    items,
		Namespace: nsName,
		Writable:  writable,
	}, nil
}

// PerformEnvResourceAction runs an Argo CD-style operational command on a workload/Pod in a writable Dev namespace.
// Production (prod-*), Config Sync-managed, and platform namespaces are strictly refused.
func (p *envServiceImpl) PerformEnvResourceAction(ctx context.Context, envName string, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	if err := validateResourceName(req.Name); err != nil {
		return nil, err
	}
	nsName, ns, err := p.resolveEnvNamespace(ctx, envName)
	if err != nil {
		return nil, err
	}
	if !isWritableDevNamespace(ns) {
		return nil, bcode.ErrEnvResourceActionReadOnly
	}

	key := k8stypes.NamespacedName{Namespace: nsName, Name: req.Name}
	now := time.Now().UTC()

	switch req.Kind {
	case "Pod":
		return p.performPodAction(ctx, key, req)
	case "Deployment":
		return p.performDeploymentAction(ctx, key, now, req)
	case "StatefulSet":
		return p.performStatefulSetAction(ctx, key, now, req)
	case "DaemonSet":
		return p.performDaemonSetAction(ctx, key, now, req)
	case "CronJob":
		return p.performCronJobAction(ctx, key, nsName, now, req)
	case "Job":
		return p.performJobAction(ctx, key, nsName, now, req)
	default:
		return nil, bcode.ErrEnvResourceActionInvalid
	}
}

func validateScaleReplicas(replicas *int32) (int32, error) {
	if replicas == nil || *replicas < 0 || *replicas > maxScaleReplicas {
		return 0, bcode.ErrEnvResourceActionInvalid
	}
	return *replicas, nil
}

func (p *envServiceImpl) performPodAction(ctx context.Context, key k8stypes.NamespacedName, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	if req.Action != "restart-pod" {
		return nil, bcode.ErrEnvResourceActionInvalid
	}
	pod := &corev1.Pod{}
	if err := p.KubeClient.Get(ctx, key, pod); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	if err := p.KubeClient.Delete(ctx, pod); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	return &apisv1.EnvResourceActionResponse{
		Kind:    req.Kind,
		Name:    req.Name,
		Action:  req.Action,
		Message: fmt.Sprintf("Pod %s deleted for restart", req.Name),
	}, nil
}

func (p *envServiceImpl) performDeploymentAction(ctx context.Context, key k8stypes.NamespacedName, now time.Time, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	deploy := &appsv1.Deployment{}
	if err := p.KubeClient.Get(ctx, key, deploy); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	switch req.Action {
	case "rollout-restart":
		if deploy.Spec.Template.Annotations == nil {
			deploy.Spec.Template.Annotations = map[string]string{}
		}
		deploy.Spec.Template.Annotations[annotationRestartedAt] = now.Format(time.RFC3339)
		if err := p.KubeClient.Update(ctx, deploy); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Triggered rollout restart for Deployment %s", req.Name),
		}, nil
	case "scale":
		replicas, err := validateScaleReplicas(req.Replicas)
		if err != nil {
			return nil, err
		}
		deploy.Spec.Replicas = &replicas
		if err := p.KubeClient.Update(ctx, deploy); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Scaled Deployment %s to %d replicas", req.Name, replicas),
		}, nil
	default:
		return nil, bcode.ErrEnvResourceActionInvalid
	}
}

func (p *envServiceImpl) performStatefulSetAction(ctx context.Context, key k8stypes.NamespacedName, now time.Time, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	sts := &appsv1.StatefulSet{}
	if err := p.KubeClient.Get(ctx, key, sts); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	switch req.Action {
	case "rollout-restart":
		if sts.Spec.Template.Annotations == nil {
			sts.Spec.Template.Annotations = map[string]string{}
		}
		sts.Spec.Template.Annotations[annotationRestartedAt] = now.Format(time.RFC3339)
		if err := p.KubeClient.Update(ctx, sts); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Triggered rollout restart for StatefulSet %s", req.Name),
		}, nil
	case "scale":
		replicas, err := validateScaleReplicas(req.Replicas)
		if err != nil {
			return nil, err
		}
		sts.Spec.Replicas = &replicas
		if err := p.KubeClient.Update(ctx, sts); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Scaled StatefulSet %s to %d replicas", req.Name, replicas),
		}, nil
	default:
		return nil, bcode.ErrEnvResourceActionInvalid
	}
}

func (p *envServiceImpl) performDaemonSetAction(ctx context.Context, key k8stypes.NamespacedName, now time.Time, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	if req.Action != "rollout-restart" {
		return nil, bcode.ErrEnvResourceActionInvalid
	}
	ds := &appsv1.DaemonSet{}
	if err := p.KubeClient.Get(ctx, key, ds); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	if ds.Spec.Template.Annotations == nil {
		ds.Spec.Template.Annotations = map[string]string{}
	}
	ds.Spec.Template.Annotations[annotationRestartedAt] = now.Format(time.RFC3339)
	if err := p.KubeClient.Update(ctx, ds); err != nil {
		return nil, err
	}
	return &apisv1.EnvResourceActionResponse{
		Kind:    req.Kind,
		Name:    req.Name,
		Action:  req.Action,
		Message: fmt.Sprintf("Triggered rollout restart for DaemonSet %s", req.Name),
	}, nil
}

func (p *envServiceImpl) performCronJobAction(ctx context.Context, key k8stypes.NamespacedName, nsName string, now time.Time, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	cj := &batchv1.CronJob{}
	if err := p.KubeClient.Get(ctx, key, cj); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	switch req.Action {
	case "trigger-cronjob":
		jobName := truncateK8sName(cj.Name, "manual-"+strconv.FormatInt(now.Unix(), 36))
		jobSpec := *cj.Spec.JobTemplate.Spec.DeepCopy()
		job := &batchv1.Job{
			ObjectMeta: metav1.ObjectMeta{
				Name:        jobName,
				Namespace:   nsName,
				Labels:      copyStringMap(cj.Spec.JobTemplate.Labels),
				Annotations: copyStringMap(cj.Spec.JobTemplate.Annotations),
				OwnerReferences: []metav1.OwnerReference{
					{
						APIVersion: batchv1.SchemeGroupVersion.String(),
						Kind:       "CronJob",
						Name:       cj.Name,
						UID:        cj.UID,
					},
				},
			},
			Spec: jobSpec,
		}
		if job.Annotations == nil {
			job.Annotations = map[string]string{}
		}
		job.Annotations["cronjob.kubernetes.io/instantiate"] = "manual"
		if err := p.KubeClient.Create(ctx, job); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:            req.Kind,
			Name:            req.Name,
			Action:          req.Action,
			CreatedResource: jobName,
			Message:         fmt.Sprintf("Created Job %s from CronJob %s", jobName, req.Name),
		}, nil
	case "suspend", "resume":
		suspend := req.Action == "suspend"
		cj.Spec.Suspend = &suspend
		if err := p.KubeClient.Update(ctx, cj); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Updated CronJob %s (suspend=%v)", req.Name, suspend),
		}, nil
	default:
		return nil, bcode.ErrEnvResourceActionInvalid
	}
}

func (p *envServiceImpl) performJobAction(ctx context.Context, key k8stypes.NamespacedName, nsName string, now time.Time, req apisv1.EnvResourceActionRequest) (*apisv1.EnvResourceActionResponse, error) {
	job := &batchv1.Job{}
	if err := p.KubeClient.Get(ctx, key, job); err != nil {
		if apierrors.IsNotFound(err) {
			return nil, bcode.ErrEnvResourceNotFound
		}
		return nil, err
	}
	switch req.Action {
	case "rerun-job":
		baseName := strings.Split(job.Name, "-rerun-")[0]
		newName := truncateK8sName(baseName, "rerun-"+strconv.FormatInt(now.Unix(), 36))
		tpl := *job.Spec.Template.DeepCopy()
		for _, sysKey := range systemJobTemplateLabels {
			delete(tpl.Labels, sysKey)
		}
		objLabels := copyStringMap(job.Labels)
		for _, sysKey := range systemJobTemplateLabels {
			delete(objLabels, sysKey)
		}
		cloned := &batchv1.Job{
			ObjectMeta: metav1.ObjectMeta{
				Name:        newName,
				Namespace:   nsName,
				Labels:      objLabels,
				Annotations: copyStringMap(job.Annotations),
			},
			Spec: batchv1.JobSpec{
				Parallelism:             job.Spec.Parallelism,
				Completions:             job.Spec.Completions,
				ActiveDeadlineSeconds:   job.Spec.ActiveDeadlineSeconds,
				BackoffLimit:            job.Spec.BackoffLimit,
				TTLSecondsAfterFinished: job.Spec.TTLSecondsAfterFinished,
				Template:                tpl,
			},
		}
		if err := p.KubeClient.Create(ctx, cloned); err != nil {
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:            req.Kind,
			Name:            req.Name,
			Action:          req.Action,
			CreatedResource: newName,
			Message:         fmt.Sprintf("Created rerun Job %s", newName),
		}, nil
	case "delete-job":
		if err := p.KubeClient.Delete(ctx, job, client.PropagationPolicy(metav1.DeletePropagationBackground)); err != nil {
			if apierrors.IsNotFound(err) {
				return nil, bcode.ErrEnvResourceNotFound
			}
			return nil, err
		}
		return &apisv1.EnvResourceActionResponse{
			Kind:    req.Kind,
			Name:    req.Name,
			Action:  req.Action,
			Message: fmt.Sprintf("Deleted Job %s", req.Name),
		}, nil
	default:
		return nil, bcode.ErrEnvResourceActionInvalid
	}
}

func truncateK8sName(base, suffix string) string {
	maxBase := 63 - 1 - len(suffix)
	if maxBase < 1 {
		maxBase = 1
	}
	b := strings.TrimRight(base, "-.")
	if len(b) > maxBase {
		b = strings.TrimRight(b[:maxBase], "-.")
	}
	if b == "" {
		b = "job"
	}
	return b + "-" + suffix
}

func copyStringMap(in map[string]string) map[string]string {
	if len(in) == 0 {
		return nil
	}
	out := make(map[string]string, len(in))
	for k, v := range in {
		out[k] = v
	}
	return out
}
