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
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	"github.com/oam-dev/kubevela/apis/core.oam.dev/common"
	"github.com/oam-dev/kubevela/apis/core.oam.dev/v1beta1"
	velatypes "github.com/oam-dev/kubevela/apis/types"
	"github.com/oam-dev/kubevela/pkg/oam"
	"github.com/oam-dev/kubevela/pkg/utils/apply"
	common2 "github.com/oam-dev/kubevela/pkg/utils/common"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore/kubeapi"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func setupAppDeleteTestServices(t *testing.T, objs ...client.Object) (*applicationServiceImpl, datastore.DataStore, client.Client) {
	t.Helper()
	ctx := context.Background()
	baseObjs := []client.Object{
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
	}
	baseObjs = append(baseObjs, objs...)

	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(baseObjs...).Build()
	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-delete-test"}, cli)
	require.NoError(t, err)

	wfSvc := &workflowServiceImpl{Store: store, KubeClient: cli, Apply: apply.NewAPIApplicator(cli)}
	envSvc := &envServiceImpl{Store: store, KubeClient: cli}
	defSvc := &definitionServiceImpl{KubeClient: cli}
	ebSvc := &envBindingServiceImpl{
		Store:             store,
		KubeClient:        cli,
		WorkflowService:   wfSvc,
		EnvService:        envSvc,
		DefinitionService: defSvc,
	}
	appSvc := &applicationServiceImpl{
		Store:             store,
		KubeClient:        cli,
		Apply:             apply.NewAPIApplicator(cli),
		WorkflowService:   wfSvc,
		EnvService:        envSvc,
		EnvBindingService: ebSvc,
		DefinitionService: defSvc,
	}
	return appSvc, store, cli
}

func TestForceDeleteApplication_DevAndProdGuard(t *testing.T) {
	ctx := context.Background()
	devCR := &v1beta1.Application{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "demo-app",
			Namespace: "dev-robopolice",
		},
		Spec: v1beta1.ApplicationSpec{
			Components: []common.ApplicationComponent{{Name: "web", Type: "webservice"}},
		},
	}
	prodCR := &v1beta1.Application{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "prod-app",
			Namespace: "prod-robopolice",
		},
		Spec: v1beta1.ApplicationSpec{
			Components: []common.ApplicationComponent{{Name: "web", Type: "webservice"}},
		},
	}
	appSvc, store, cli := setupAppDeleteTestServices(t, devCR, prodCR)

	require.NoError(t, store.Add(ctx, &model.Env{Name: "dev-robopolice", Namespace: "dev-robopolice", Project: "robopolice"}))
	require.NoError(t, store.Add(ctx, &model.Env{Name: "prod-robopolice", Namespace: "prod-robopolice", Project: "robopolice"}))

	// 1. Deployed Dev application: plain DeleteApplication refuses (10019), ForceDeleteApplication recycles CR + deletes store records.
	devApp := &model.Application{Name: "demo-app", Project: "robopolice"}
	require.NoError(t, store.Add(ctx, devApp))
	require.NoError(t, store.Add(ctx, &model.ApplicationComponent{AppPrimaryKey: "demo-app", Name: "web", Type: "webservice"}))
	require.NoError(t, store.Add(ctx, &model.EnvBinding{AppPrimaryKey: "demo-app", Name: "dev-robopolice", AppDeployName: "demo-app"}))

	err := appSvc.DeleteApplication(ctx, devApp)
	assert.ErrorIs(t, err, bcode.ErrApplicationRefusedDelete)

	require.NoError(t, appSvc.ForceDeleteApplication(ctx, devApp))

	var checkCR v1beta1.Application
	err = cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "demo-app"}, &checkCR)
	assert.True(t, apierrors.IsNotFound(err), "Dev Application CR must be deleted by ForceDeleteApplication")

	err = store.Get(ctx, &model.Application{Name: "demo-app"})
	assert.ErrorIs(t, err, datastore.ErrRecordNotExist)

	// 2. Deployed Prod application: ForceDeleteApplication MUST refuse with ErrEnvResourceActionReadOnly and leave Prod CR untouched.
	prodApp := &model.Application{Name: "prod-app", Project: "robopolice"}
	require.NoError(t, store.Add(ctx, prodApp))
	require.NoError(t, store.Add(ctx, &model.EnvBinding{AppPrimaryKey: "prod-app", Name: "prod-robopolice", AppDeployName: "prod-app"}))

	err = appSvc.ForceDeleteApplication(ctx, prodApp)
	assert.ErrorIs(t, err, bcode.ErrEnvResourceActionReadOnly)

	err = cli.Get(ctx, k8stypes.NamespacedName{Namespace: "prod-robopolice", Name: "prod-app"}, &checkCR)
	require.NoError(t, err, "Prod Application CR must never be deleted by ForceDeleteApplication")

	// 3. Read-only (inner/addon) application: ForceDeleteApplication MUST refuse.
	innerApp := &model.Application{
		Name:    "addon-velaux",
		Project: "default",
		Labels:  map[string]string{velatypes.LabelSourceOfTruth: velatypes.FromInner},
	}
	err = appSvc.ForceDeleteApplication(ctx, innerApp)
	assert.ErrorIs(t, err, bcode.ErrApplicationRefusedDelete)
}

func TestDeleteComponent_AutoSyncsDevClusterAndPreventsDeadlock(t *testing.T) {
	ctx := context.Background()
	liveDevCR := &v1beta1.Application{
		ObjectMeta: metav1.ObjectMeta{
			Name:      "multi-comp-app",
			Namespace: "dev-robopolice",
			Annotations: map[string]string{
				oam.AnnotationPublishVersion: "v1",
			},
		},
		Spec: v1beta1.ApplicationSpec{
			Components: []common.ApplicationComponent{
				{Name: "api", Type: "webservice"},
				{Name: "worker", Type: "worker", DependsOn: []string{"api"}},
			},
		},
	}
	appSvc, store, cli := setupAppDeleteTestServices(t, liveDevCR)

	isDefault := true
	require.NoError(t, store.Add(ctx, &model.Env{Name: "dev-robopolice", Namespace: "dev-robopolice", Project: "robopolice"}))
	appModel := &model.Application{Name: "multi-comp-app", Project: "robopolice"}
	require.NoError(t, store.Add(ctx, appModel))
	compAPI := &model.ApplicationComponent{
		AppPrimaryKey: "multi-comp-app",
		Name:          "api",
		Type:          "webservice",
		Properties:    &model.JSONStruct{"image": "nginx:alpine"},
	}
	compWorker := &model.ApplicationComponent{
		AppPrimaryKey: "multi-comp-app",
		Name:          "worker",
		Type:          "worker",
		DependsOn:     []string{"api"},
		Properties:    &model.JSONStruct{"image": "busybox:latest"},
	}
	require.NoError(t, store.Add(ctx, compAPI))
	require.NoError(t, store.Add(ctx, compWorker))
	require.NoError(t, store.Add(ctx, &model.EnvBinding{
		AppPrimaryKey: "multi-comp-app",
		Name:          "dev-robopolice",
		AppDeployName: "multi-comp-app",
	}))
	require.NoError(t, store.Add(ctx, &model.Workflow{
		AppPrimaryKey: "multi-comp-app",
		Name:          "workflow-dev-robopolice",
		EnvName:       "dev-robopolice",
		Default:       &isDefault,
	}))

	// Step 1: Delete "api" while "worker" still remains -> should prune DependsOn on "worker" and auto-redeploy CR with only "worker"!
	require.NoError(t, appSvc.DeleteComponent(ctx, appModel, compAPI))

	var updatedCR v1beta1.Application
	require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "multi-comp-app"}, &updatedCR))
	require.Len(t, updatedCR.Spec.Components, 1, "Deleted component must be removed from live Dev Application CR immediately")
	assert.Equal(t, "worker", updatedCR.Spec.Components[0].Name)
	assert.Empty(t, updatedCR.Spec.Components[0].DependsOn, "Dangling DependsOn to deleted component must be pruned")
	assert.NotEqual(t, "v1", updatedCR.Annotations[oam.AnnotationPublishVersion], "publishVersion must advance so KubeVela garbage-collects the deleted component's Pod")

	// Step 2: Delete the last remaining component ("worker") -> should automatically recycle the Dev Application CR so 0-component deadlock never occurs!
	workerReloaded, err := appSvc.GetApplicationComponent(ctx, appModel, "worker")
	require.NoError(t, err)
	require.NoError(t, appSvc.DeleteComponent(ctx, appModel, workerReloaded))

	err = cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "multi-comp-app"}, &updatedCR)
	assert.True(t, apierrors.IsNotFound(err), "Deleting the last component must automatically recycle the Dev Application CR")

	// Now plain DeleteApplication succeeds immediately without 10019 deadlock!
	require.NoError(t, appSvc.DeleteApplication(ctx, appModel))
}

func TestDeleteWhileFinalizerTerminating(t *testing.T) {
	ctx := context.Background()
	terminatingCR := &v1beta1.Application{
		ObjectMeta: metav1.ObjectMeta{
			Name:       "terminating-app",
			Namespace:  "dev-robopolice",
			Finalizers: []string{"vela.io/tracked-resource-gc-finalizer"},
		},
		Spec: v1beta1.ApplicationSpec{
			Components: []common.ApplicationComponent{{Name: "web", Type: "webservice"}},
		},
	}
	appSvc, store, cli := setupAppDeleteTestServices(t, terminatingCR)
	require.NoError(t, store.Add(ctx, &model.Env{Name: "dev-robopolice", Namespace: "dev-robopolice", Project: "robopolice"}))
	appModel := &model.Application{Name: "terminating-app", Project: "robopolice"}
	require.NoError(t, store.Add(ctx, appModel))
	require.NoError(t, store.Add(ctx, &model.EnvBinding{AppPrimaryKey: "terminating-app", Name: "dev-robopolice", AppDeployName: "terminating-app"}))

	// Recycle sets DeletionTimestamp != nil while finalizer keeps CR in etcd.
	require.NoError(t, cli.Delete(ctx, terminatingCR))
	var checkCR v1beta1.Application
	require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "terminating-app"}, &checkCR))
	require.NotNil(t, checkCR.DeletionTimestamp)

	// Both DeleteEnvBinding and DeleteApplication must succeed without 10020 / 10019 deadlock while finalizer finishes GC!
	require.NoError(t, appSvc.EnvBindingService.DeleteEnvBinding(ctx, appModel, "dev-robopolice", false))
	require.NoError(t, store.Add(ctx, &model.EnvBinding{AppPrimaryKey: "terminating-app", Name: "dev-robopolice", AppDeployName: "terminating-app"}))
	require.NoError(t, appSvc.DeleteApplication(ctx, appModel))
}
