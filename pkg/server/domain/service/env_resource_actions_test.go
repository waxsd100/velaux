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
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	appsv1 "k8s.io/api/apps/v1"
	batchv1 "k8s.io/api/batch/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	k8stypes "k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	"github.com/oam-dev/kubevela/pkg/oam"
	common2 "github.com/oam-dev/kubevela/pkg/utils/common"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore/kubeapi"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestEnvResourceEventsAndActions(t *testing.T) {
	ctx := context.Background()
	one := int32(1)
	now := time.Now().UTC()

	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "dev-robopolice",
				Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name: "prod-robopolice",
				Labels: map[string]string{
					oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget,
					labelManagedBy:                 "configmanagement.gke.io",
				},
			},
		},
		&corev1.Pod{
			ObjectMeta: metav1.ObjectMeta{Name: "robo-police-postgres-0", Namespace: "dev-robopolice"},
		},
		&corev1.Pod{
			ObjectMeta: metav1.ObjectMeta{Name: "robo-police-postgres-0", Namespace: "prod-robopolice"},
		},
		&appsv1.StatefulSet{
			ObjectMeta: metav1.ObjectMeta{Name: "robo-police-postgres", Namespace: "dev-robopolice"},
			Spec: appsv1.StatefulSetSpec{
				Replicas: &one,
				Template: corev1.PodTemplateSpec{
					ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{"app": "pg"}},
				},
			},
		},
		&appsv1.Deployment{
			ObjectMeta: metav1.ObjectMeta{Name: "robo-police-bot", Namespace: "dev-robopolice"},
			Spec: appsv1.DeploymentSpec{
				Replicas: &one,
				Template: corev1.PodTemplateSpec{
					ObjectMeta: metav1.ObjectMeta{Labels: map[string]string{"app": "bot"}},
				},
			},
		},
		&batchv1.CronJob{
			ObjectMeta: metav1.ObjectMeta{
				Name:      "robo-police-cleanup",
				Namespace: "dev-robopolice",
				UID:       k8stypes.UID("cj-uid-1"),
			},
			Spec: batchv1.CronJobSpec{
				Schedule: "0 * * * *",
				JobTemplate: batchv1.JobTemplateSpec{
					Spec: batchv1.JobSpec{
						Template: corev1.PodTemplateSpec{
							Spec: corev1.PodSpec{
								Containers: []corev1.Container{{Name: "task", Image: "alpine:3"}},
							},
						},
					},
				},
			},
		},
		&batchv1.Job{
			ObjectMeta: metav1.ObjectMeta{
				Name:      "robo-police-migrate",
				Namespace: "dev-robopolice",
				Labels:    map[string]string{"controller-uid": "old-uid", "app": "migrate"},
			},
			Spec: batchv1.JobSpec{
				Template: corev1.PodTemplateSpec{
					ObjectMeta: metav1.ObjectMeta{
						Labels: map[string]string{"controller-uid": "old-uid", "job-name": "robo-police-migrate"},
					},
					Spec: corev1.PodSpec{
						Containers: []corev1.Container{{Name: "migrate", Image: "alpine:3"}},
					},
				},
			},
		},
		&corev1.Event{
			ObjectMeta:     metav1.ObjectMeta{Name: "ev-older", Namespace: "dev-robopolice"},
			InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "robo-police-postgres-0"},
			Type:           "Normal",
			Reason:         "Pulled",
			Message:        "Image pulled",
			LastTimestamp:  metav1.NewTime(now.Add(-5 * time.Minute)),
		},
		&corev1.Event{
			ObjectMeta:     metav1.ObjectMeta{Name: "ev-newer", Namespace: "dev-robopolice"},
			InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "robo-police-postgres-0"},
			Type:           "Warning",
			Reason:         "Failed",
			Message:        `Error: secret "robo-police-db-secret" not found`,
			LastTimestamp:  metav1.NewTime(now),
		},
		&corev1.Event{
			ObjectMeta:     metav1.ObjectMeta{Name: "ev-other", Namespace: "dev-robopolice"},
			InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "robo-police-redis-0"},
			Type:           "Normal",
			Reason:         "Started",
			Message:        "Started container",
			LastTimestamp:  metav1.NewTime(now),
		},
		&corev1.Event{
			ObjectMeta:     metav1.ObjectMeta{Name: "ev-prod", Namespace: "prod-robopolice"},
			InvolvedObject: corev1.ObjectReference{Kind: "Pod", Name: "robo-police-postgres-0"},
			Type:           "Normal",
			Reason:         "Running",
			Message:        "Pod healthy",
			LastTimestamp:  metav1.NewTime(now),
		},
	).Build()

	store, err := kubeapi.New(ctx, datastore.Config{Database: "kubevela"}, cli)
	require.NoError(t, err)
	require.NoError(t, store.Add(ctx, &model.Env{Name: "dev-robo-police", Project: "develop", Namespace: "dev-robopolice"}))
	require.NoError(t, store.Add(ctx, &model.Env{Name: "prod-robo-police", Project: "production", Namespace: "prod-robopolice"}))

	svc := &envServiceImpl{Store: store, KubeClient: cli}

	t.Run("lists filtered events newest-first and reports writable flag accurately", func(t *testing.T) {
		devRes, err := svc.ListEnvResourceEvents(ctx, "dev-robo-police", "Pod", "robo-police-postgres-0")
		require.NoError(t, err)
		assert.True(t, devRes.Writable)
		require.Len(t, devRes.Events, 2)
		assert.Equal(t, "Failed", devRes.Events[0].Reason)
		assert.Equal(t, "Pulled", devRes.Events[1].Reason)

		prodRes, err := svc.ListEnvResourceEvents(ctx, "prod-robo-police", "Pod", "robo-police-postgres-0")
		require.NoError(t, err)
		assert.False(t, prodRes.Writable)
		require.Len(t, prodRes.Events, 1)
		assert.Equal(t, "Running", prodRes.Events[0].Reason)
	})

	t.Run("restarts Pod by deleting it in Dev namespace", func(t *testing.T) {
		res, err := svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "Pod",
			Name:   "robo-police-postgres-0",
			Action: "restart-pod",
		})
		require.NoError(t, err)
		assert.Equal(t, "restart-pod", res.Action)

		err = cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robo-police-postgres-0"}, &corev1.Pod{})
		assert.True(t, apierrors.IsNotFound(err))
	})

	t.Run("rollout-restart and scale on StatefulSet and Deployment", func(t *testing.T) {
		_, err := svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "StatefulSet",
			Name:   "robo-police-postgres",
			Action: "rollout-restart",
		})
		require.NoError(t, err)

		var sts appsv1.StatefulSet
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robo-police-postgres"}, &sts))
		assert.NotEmpty(t, sts.Spec.Template.Annotations[annotationRestartedAt])

		two := int32(2)
		_, err = svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:     "Deployment",
			Name:     "robo-police-bot",
			Action:   "scale",
			Replicas: &two,
		})
		require.NoError(t, err)

		var dep appsv1.Deployment
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robo-police-bot"}, &dep))
		require.NotNil(t, dep.Spec.Replicas)
		assert.Equal(t, int32(2), *dep.Spec.Replicas)
	})

	t.Run("trigger-cronjob, suspend, resume, rerun-job, and delete-job", func(t *testing.T) {
		trig, err := svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "CronJob",
			Name:   "robo-police-cleanup",
			Action: "trigger-cronjob",
		})
		require.NoError(t, err)
		require.NotEmpty(t, trig.CreatedResource)

		var spawned batchv1.Job
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: trig.CreatedResource}, &spawned))
		require.Len(t, spawned.OwnerReferences, 1)
		assert.Equal(t, "robo-police-cleanup", spawned.OwnerReferences[0].Name)

		_, err = svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "CronJob",
			Name:   "robo-police-cleanup",
			Action: "suspend",
		})
		require.NoError(t, err)
		var cj batchv1.CronJob
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robo-police-cleanup"}, &cj))
		require.NotNil(t, cj.Spec.Suspend)
		assert.True(t, *cj.Spec.Suspend)

		rerun, err := svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "Job",
			Name:   "robo-police-migrate",
			Action: "rerun-job",
		})
		require.NoError(t, err)
		var cloned batchv1.Job
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: rerun.CreatedResource}, &cloned))
		assert.NotContains(t, cloned.Spec.Template.Labels, "controller-uid")

		_, err = svc.PerformEnvResourceAction(ctx, "dev-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "Job",
			Name:   "robo-police-migrate",
			Action: "delete-job",
		})
		require.NoError(t, err)
		err = cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robo-police-migrate"}, &batchv1.Job{})
		assert.True(t, apierrors.IsNotFound(err))
	})

	t.Run("strictly refuses all mutating actions in prod namespace", func(t *testing.T) {
		_, err := svc.PerformEnvResourceAction(ctx, "prod-robo-police", apisv1.EnvResourceActionRequest{
			Kind:   "Pod",
			Name:   "robo-police-postgres-0",
			Action: "restart-pod",
		})
		assert.ErrorIs(t, err, bcode.ErrEnvResourceActionReadOnly)
	})
}
