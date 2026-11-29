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
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	corev1 "k8s.io/api/core/v1"
	rbacv1 "k8s.io/api/rbac/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime/schema"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"
	"sigs.k8s.io/controller-runtime/pkg/client/interceptor"

	"github.com/oam-dev/kubevela/pkg/config"
	"github.com/oam-dev/kubevela/pkg/oam"
	common2 "github.com/oam-dev/kubevela/pkg/utils/common"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore/kubeapi"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestGetProjectDoesNotRecreateDeletedNamespace(t *testing.T) {
	ctx := context.Background()
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).Build()
	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
	require.NoError(t, err)
	require.NoError(t, store.Add(ctx, &model.Project{Name: "develop", Namespace: "develop"}))

	svc := NewTestProjectService(store, cli)
	pro, err := svc.GetProject(ctx, "develop")
	require.NoError(t, err)
	assert.Equal(t, "develop", pro.Name)

	var ns corev1.Namespace
	err = cli.Get(ctx, client.ObjectKey{Name: "develop"}, &ns)
	assert.True(t, apierrors.IsNotFound(err), "GetProject must never create a Kubernetes Namespace as a read side-effect")
}

func TestProjectInitMigratesAndDeletesUnusedDevelopNamespace(t *testing.T) {
	t.Setenv(envDisableProjectNamespace, "true")
	ctx := context.Background()

	t.Run("migrates pj-develop to default and deletes unused develop Dev namespace", func(t *testing.T) {
		cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
			&corev1.Namespace{
				ObjectMeta: metav1.ObjectMeta{
					Name:   "develop",
					Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
				},
			},
		).Build()
		store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
		require.NoError(t, err)
		require.NoError(t, store.Add(ctx, &model.Project{Name: "develop", Alias: "Develop", Namespace: "develop"}))

		svc := NewTestProjectService(store, cli).(*projectServiceImpl)
		require.NoError(t, svc.Init(ctx))

		pro, err := svc.GetProject(ctx, "develop")
		require.NoError(t, err)
		assert.Equal(t, model.DefaultInitNamespace, pro.GetNamespace())

		var ns corev1.Namespace
		err = cli.Get(ctx, client.ObjectKey{Name: "develop"}, &ns)
		assert.True(t, apierrors.IsNotFound(err), "unused develop Dev namespace should be cleaned up on Init")
	})

	t.Run("preserves develop namespace when referenced by an Environment", func(t *testing.T) {
		cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
			&corev1.Namespace{
				ObjectMeta: metav1.ObjectMeta{
					Name:   "develop",
					Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
				},
			},
		).Build()
		store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
		require.NoError(t, err)
		require.NoError(t, store.Add(ctx, &model.Project{Name: "develop", Namespace: "develop"}))
		require.NoError(t, store.Add(ctx, &model.Env{Name: "legacy-dev", Project: "develop", Namespace: "develop"}))

		svc := NewTestProjectService(store, cli).(*projectServiceImpl)
		require.NoError(t, svc.Init(ctx))

		pro, err := svc.GetProject(ctx, "develop")
		require.NoError(t, err)
		assert.Equal(t, "develop", pro.GetNamespace())

		var ns corev1.Namespace
		require.NoError(t, cli.Get(ctx, client.ObjectKey{Name: "develop"}, &ns))
	})
}

func TestProjectCRUDWithoutDedicatedProjectNamespace(t *testing.T) {
	ctx := context.Background()

	t.Run("VELAUX_DISABLE_PROJECT_NAMESPACE=true skips namespace and default RoleBinding creation", func(t *testing.T) {
		t.Setenv(envDisableProjectNamespace, "true")
		cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithInterceptorFuncs(interceptor.Funcs{
			Create: func(ctx context.Context, c client.WithWatch, obj client.Object, opts ...client.CreateOption) error {
				switch o := obj.(type) {
				case *corev1.Namespace:
					if o.Name != "velaux-store" {
						return apierrors.NewForbidden(schema.GroupResource{Resource: "namespaces"}, o.Name, errors.New("VAP denied namespace creation"))
					}
				case *rbacv1.RoleBinding:
					if o.Namespace == model.DefaultInitNamespace {
						return apierrors.NewForbidden(schema.GroupResource{Group: "rbac.authorization.k8s.io", Resource: "rolebindings"}, o.Name, errors.New("VAP denied default RoleBinding"))
					}
				}
				return c.Create(ctx, obj, opts...)
			},
		}).Build()
		store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
		require.NoError(t, err)
		require.NoError(t, store.Add(ctx, &model.User{Name: "admin", Alias: "Admin"}))

		svc := NewTestProjectService(store, cli)

		created, err := svc.CreateProject(ctx, apisv1.CreateProjectRequest{
			Name:  "sandbox-team",
			Alias: "Sandbox Team",
			Owner: "admin",
		})
		require.NoError(t, err)
		assert.Equal(t, model.DefaultInitNamespace, created.Namespace)

		var ns corev1.Namespace
		assert.True(t, apierrors.IsNotFound(cli.Get(ctx, client.ObjectKey{Name: "sandbox-team"}, &ns)))

		updated, err := svc.UpdateProject(ctx, "sandbox-team", apisv1.UpdateProjectRequest{
			Alias:       "Updated Team",
			Description: "Updated",
			Owner:       "admin",
		})
		require.NoError(t, err)
		assert.Equal(t, "Updated Team", updated.Alias)

		require.NoError(t, svc.DeleteProject(ctx, "sandbox-team"))
	})

	t.Run("VAP Forbidden on unlabeled project namespace falls back to default even without env var", func(t *testing.T) {
		t.Setenv(envDisableProjectNamespace, "")
		cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithInterceptorFuncs(interceptor.Funcs{
			Create: func(ctx context.Context, c client.WithWatch, obj client.Object, opts ...client.CreateOption) error {
				if ns, ok := obj.(*corev1.Namespace); ok && ns.Name != "velaux-store" {
					return apierrors.NewForbidden(schema.GroupResource{Resource: "namespaces"}, ns.Name, errors.New("VAP denied unlabeled namespace"))
				}
				return c.Create(ctx, obj, opts...)
			},
		}).Build()
		store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
		require.NoError(t, err)
		require.NoError(t, store.Add(ctx, &model.User{Name: "admin", Alias: "Admin"}))

		svc := NewTestProjectService(store, cli)

		created, err := svc.CreateProject(ctx, apisv1.CreateProjectRequest{
			Name:  "team-alpha",
			Owner: "admin",
		})
		require.NoError(t, err)
		assert.Equal(t, model.DefaultInitNamespace, created.Namespace)
	})
}

func TestPlaceholderDefaultProjectNamespaceIsolation(t *testing.T) {
	ctx := context.Background()
	forbidden := apierrors.NewForbidden(schema.GroupResource{Resource: "configmaps"}, "", errors.New("default is protected"))
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.ConfigMap{
			ObjectMeta: metav1.ObjectMeta{
				Name:      "builtin-apps",
				Namespace: "vela-system",
				Labels:    map[string]string{reportLabel: True},
			},
			Data: map[string]string{reportTemplateKey: `
report: {
	title: "Apps"
	description: "Global apps report"
	columns: [{key: "name", label: "Name"}]
	rows: []
}
`},
		},
	).WithInterceptorFuncs(interceptor.Funcs{
		List: func(ctx context.Context, c client.WithWatch, list client.ObjectList, opts ...client.ListOption) error {
			if namespaceOf(opts) == model.DefaultInitNamespace {
				return forbidden
			}
			return c.List(ctx, list, opts...)
		},
	}).Build()
	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
	require.NoError(t, err)
	require.NoError(t, store.Add(ctx, &model.Project{Name: "develop", Namespace: model.DefaultInitNamespace}))
	require.NoError(t, store.Add(ctx, &model.Project{Name: "production", Namespace: model.DefaultInitNamespace}))
	require.NoError(t, store.Add(ctx, &model.Env{Name: "dev-demo", Project: "develop", Namespace: "dev-demo"}))

	envSvc := &envServiceImpl{Store: store, KubeClient: cli}
	ns, err := envSvc.defaultEnvNamespace(ctx, "develop", "dev-next")
	require.NoError(t, err)
	assert.Equal(t, "dev-next", ns, "Environment in develop project must never default to placeholder default namespace")

	vql := &velaQLServiceImpl{Store: store, ServerKubeClient: cli}
	viewNs, namespaces, err := vql.projectNamespaces(ctx, "develop")
	require.NoError(t, err)
	assert.Empty(t, viewNs)
	assert.Equal(t, []string{"dev-demo"}, namespaces, "placeholder default namespace must not be included in VelaQL guard")

	viewNs, namespaces, err = vql.projectNamespaces(ctx, "production")
	require.NoError(t, err)
	assert.Empty(t, viewNs)
	assert.Empty(t, namespaces)

	repSvc := &reportServiceImpl{Store: store, KubeClient: cli, ServerKubeClient: cli}
	reports, err := repSvc.ListReports(ctx, "develop")
	require.NoError(t, err)
	require.Len(t, reports.Reports, 1)
	assert.Equal(t, "builtin-apps", reports.Reports[0].ID)
}

func TestConfigServiceWithoutProjectSecretAccess(t *testing.T) {
	ctx := context.Background()
	secretsForbidden := func(ns string) error {
		return apierrors.NewForbidden(schema.GroupResource{Resource: "secrets"}, "", errors.New("cannot list resource secrets in namespace "+ns))
	}
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithInterceptorFuncs(interceptor.Funcs{
		List: func(ctx context.Context, c client.WithWatch, list client.ObjectList, opts ...client.ListOption) error {
			if _, ok := list.(*corev1.SecretList); ok {
				ns := namespaceOf(opts)
				if ns != GlobalConfigNamespace {
					return secretsForbidden(ns)
				}
			}
			return c.List(ctx, list, opts...)
		},
	}).Build()
	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-store"}, cli)
	require.NoError(t, err)
	require.NoError(t, store.Add(ctx, &model.Project{Name: "develop", Namespace: "develop"}))
	require.NoError(t, store.Add(ctx, &model.Project{Name: "production", Namespace: model.DefaultInitNamespace}))

	projSvc := NewTestProjectService(store, cli)
	cfgSvc := &configServiceImpl{
		KubeClient:     cli,
		ProjectService: projSvc,
		Factory:        config.NewConfigFactory(cli),
	}

	t.Run("deleted develop namespace returning 403 Forbidden on SecretList does not fail ListConfigs or ListConfigDistributions", func(t *testing.T) {
		t.Setenv(envDisableProjectNamespace, "")
		configs, err := cfgSvc.ListConfigs(ctx, "develop", "", false)
		require.NoError(t, err)
		assert.Empty(t, configs)

		dists, err := cfgSvc.ListConfigDistributions(ctx, "develop")
		require.NoError(t, err)
		assert.Empty(t, dists)

		templates, err := cfgSvc.ListTemplates(ctx, "develop", configScopeProject)
		require.NoError(t, err)
		assert.Empty(t, templates)
	})

	t.Run("placeholder default namespace and VELAUX_DISABLE_PROJECT_NAMESPACE=true skip project Secret queries cleanly", func(t *testing.T) {
		t.Setenv(envDisableProjectNamespace, "true")
		configs, err := cfgSvc.ListConfigs(ctx, "production", "", false)
		require.NoError(t, err)
		assert.Empty(t, configs)

		dists, err := cfgSvc.ListConfigDistributions(ctx, "production")
		require.NoError(t, err)
		assert.Empty(t, dists)

		_, err = cfgSvc.CreateConfig(ctx, "develop", apisv1.CreateConfigRequest{Name: "my-cfg"})
		assert.ErrorIs(t, err, bcode.ErrForbidden)
	})
}
