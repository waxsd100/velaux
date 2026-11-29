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

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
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
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestDevNamespaceUnusedListAndCleanup(t *testing.T) {
	ctx := context.Background()
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "dev-robo-police",
				Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "dev-active",
				Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name: "dev-promoted",
				Labels: map[string]string{
					oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget,
					labelPromote:                   "true",
				},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name: "prod-robo-police",
				Labels: map[string]string{
					oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget,
					labelManagedBy:                 "configmanagement.gke.io",
				},
			},
		},
	).Build()

	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-dev-ns-test"}, cli)
	require.NoError(t, err)

	require.NoError(t, store.Add(ctx, &model.Target{
		Name:    "dev-active",
		Project: "default",
		Cluster: &model.ClusterTarget{ClusterName: "local", Namespace: "dev-active"},
	}))
	require.NoError(t, store.Add(ctx, &model.Env{
		Name:      "dev-active",
		Project:   "default",
		Namespace: "dev-active",
		Targets:   []string{"dev-active"},
	}))

	clusterSvc := &clusterServiceImpl{Store: store, K8sClient: cli}
	envSvc := &envServiceImpl{Store: store, KubeClient: cli}

	// 1. Only orphan unpromoted writable Dev namespace (dev-robo-police) is listed as unused.
	unused, err := clusterSvc.ListUnusedDevNamespaces(ctx, "local")
	require.NoError(t, err)
	require.Len(t, unused.Namespaces, 1)
	assert.Equal(t, "dev-robo-police", unused.Namespaces[0].Name)

	// 2. Deleting protected / promoted / in-use namespaces is strictly refused.
	assert.ErrorIs(t, clusterSvc.DeleteClusterNamespace(ctx, "local", "prod-robo-police"), bcode.ErrDevNamespaceProtected)
	assert.ErrorIs(t, clusterSvc.DeleteClusterNamespace(ctx, "local", "dev-promoted"), bcode.ErrDevNamespaceProtected)
	assert.ErrorIs(t, clusterSvc.DeleteClusterNamespace(ctx, "local", "vela-system"), bcode.ErrDevNamespaceProtected)
	assert.ErrorIs(t, clusterSvc.DeleteClusterNamespace(ctx, "local", "dev-active"), bcode.ErrDevNamespaceInUse)

	// 3. Deleting unused dev-robo-police succeeds and removes the Namespace from K8s.
	require.NoError(t, clusterSvc.DeleteClusterNamespace(ctx, "local", "dev-robo-police"))
	var checkNs corev1.Namespace
	err = cli.Get(ctx, k8stypes.NamespacedName{Name: "dev-robo-police"}, &checkNs)
	assert.True(t, apierrors.IsNotFound(err))

	// 4. DeleteEnvWithOptions(..., deleteNamespace=true) deletes Env + exclusive Target + Dev Namespace in one call!
	require.NoError(t, envSvc.DeleteEnvWithOptions(ctx, "dev-active", true))
	err = store.Get(ctx, &model.Target{Name: "dev-active"})
	assert.ErrorIs(t, err, datastore.ErrRecordNotExist)
	err = cli.Get(ctx, k8stypes.NamespacedName{Name: "dev-active"}, &checkNs)
	assert.True(t, apierrors.IsNotFound(err))
}
