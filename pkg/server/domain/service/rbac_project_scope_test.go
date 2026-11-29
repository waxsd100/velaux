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
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/emicklei/go-restful/v3"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	"github.com/oam-dev/kubevela/pkg/oam"
	common2 "github.com/oam-dev/kubevela/pkg/utils/common"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore/kubeapi"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestCheckPermPreventsCrossProjectSpoofingAndEnforcesRoleBoundaries(t *testing.T) {
	ctx := context.Background()
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: "velaux-rbac-scope-test"}},
	).Build()

	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-rbac-scope-test"}, cli)
	require.NoError(t, err)

	rbac := &rbacServiceImpl{Store: store, KubeClient: cli}
	require.NoError(t, rbac.Init(ctx))

	// Seed two isolated projects with default roles/permissions.
	for _, proj := range []*model.Project{
		{Name: "project-a", Owner: "alice"},
		{Name: "project-b", Owner: "bob"},
	} {
		require.NoError(t, store.Add(ctx, proj))
		require.NoError(t, rbac.SyncDefaultRoleAndUsersForProject(ctx, proj))
	}

	// Users:
	// - alice: project-admin ONLY in project-a
	// - bob: project-admin ONLY in project-b (no platform target/namespace delete)
	// - viewer-b: project-viewer ONLY in project-b (read-only)
	// - platform-ops: project-admin in project-b + platform target-management role
	require.NoError(t, store.Add(ctx, &model.Role{
		Name:        "target-ops",
		Alias:       "Target Ops",
		Permissions: []string{"target-management"},
	}))
	for _, u := range []*model.User{
		{Name: "alice"},
		{Name: "bob"},
		{Name: "viewer-b"},
		{Name: "platform-ops", UserRoles: []string{"target-ops"}},
	} {
		require.NoError(t, store.Add(ctx, u))
	}
	require.NoError(t, store.Add(ctx, &model.ProjectUser{
		ProjectName: "project-b",
		Username:    "viewer-b",
		UserRoles:   []string{"project-viewer"},
	}))
	require.NoError(t, store.Add(ctx, &model.ProjectUser{
		ProjectName: "project-b",
		Username:    "platform-ops",
		UserRoles:   []string{"project-admin"},
	}))

	// Resources owned by project-b.
	require.NoError(t, store.Add(ctx, &model.Env{
		Name:      "env-b",
		Project:   "project-b",
		Namespace: "dev-env-b",
	}))
	require.NoError(t, store.Add(ctx, &model.Application{
		Name:    "app-b",
		Project: "project-b",
	}))

	okHandler := func(_ *restful.Request, res *restful.Response) {
		res.WriteHeader(http.StatusOK)
	}
	whenBool := func(param string, f restful.FilterFunction) restful.FilterFunction {
		return func(req *restful.Request, res *restful.Response, chain *restful.FilterChain) {
			if req.QueryParameter(param) != "true" {
				chain.ProcessFilter(req, res)
				return
			}
			if req.PathParameter("clusterName") == "" {
				req.PathParameters()["clusterName"] = "local"
			}
			f(req, res, chain)
		}
	}

	ws := new(restful.WebService)
	ws.Path("/api/v1").Consumes(restful.MIME_JSON).Produces(restful.MIME_JSON)
	ws.Route(ws.GET("/envs/{envName}/secrets").Filter(rbac.CheckPerm("environment", "list")).To(okHandler))
	ws.Route(ws.PUT("/envs/{envName}/secrets/{secretName}").Filter(rbac.CheckPerm("environment", "update")).To(okHandler))
	ws.Route(ws.DELETE("/envs/{envName}/secrets/{secretName}").Filter(rbac.CheckPerm("environment", "update")).To(okHandler))
	ws.Route(ws.POST("/envs/{envName}/resource_actions").Filter(rbac.CheckPerm("environment", "update")).To(okHandler))
	ws.Route(ws.DELETE("/envs/{envName}").
		Filter(rbac.CheckPerm("environment", "delete")).
		Filter(whenBool("deleteNamespace", rbac.CheckPerm("target", "delete"))).
		Filter(whenBool("deleteNamespace", rbac.CheckPerm("cluster/namespace", "delete"))).
		To(okHandler))
	ws.Route(ws.DELETE("/applications/{appName}").
		Filter(rbac.CheckPerm("application", "delete")).
		Filter(whenBool("force", rbac.CheckPerm("envBinding", "recycle"))).
		To(okHandler))
	ws.Route(ws.DELETE("/applications/{appName}/components/{compName}").
		Filter(rbac.CheckPerm("component", "delete")).
		To(okHandler))

	container := restful.NewContainer()
	container.Add(ws)

	callAs := func(user, method, path string) int {
		req := httptest.NewRequest(method, path, strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json")
		req = req.WithContext(context.WithValue(req.Context(), &apisv1.CtxKeyUser, user))
		rec := httptest.NewRecorder()
		container.ServeHTTP(rec, req)
		return rec.Code
	}

	// 1. Cross-project query spoofing (?project=project-a / ?projectName=project-a) MUST be blocked (403).
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodGet, "/api/v1/envs/env-b/secrets?project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodPut, "/api/v1/envs/env-b/secrets/db?project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodPut, "/api/v1/envs/env-b/secrets/db?projectName=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodPost, "/api/v1/envs/env-b/resource_actions?project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodDelete, "/api/v1/envs/env-b?project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodDelete, "/api/v1/applications/app-b?force=true&project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodDelete, "/api/v1/applications/app-b/components/web?project=project-a"))
	assert.Equal(t, http.StatusForbidden, callAs("alice", http.MethodGet, "/api/v1/envs/nonexistent/secrets?project=project-a"))

	// 2. Read-only viewer in project-b can list secrets metadata, but cannot mutate secrets, run actions, or delete apps.
	assert.Equal(t, http.StatusOK, callAs("viewer-b", http.MethodGet, "/api/v1/envs/env-b/secrets"))
	assert.Equal(t, http.StatusForbidden, callAs("viewer-b", http.MethodPut, "/api/v1/envs/env-b/secrets/db"))
	assert.Equal(t, http.StatusForbidden, callAs("viewer-b", http.MethodDelete, "/api/v1/envs/env-b/secrets/db"))
	assert.Equal(t, http.StatusForbidden, callAs("viewer-b", http.MethodPost, "/api/v1/envs/env-b/resource_actions"))
	assert.Equal(t, http.StatusForbidden, callAs("viewer-b", http.MethodDelete, "/api/v1/applications/app-b?force=true"))

	// 3. Project admin in project-b can manage env-b and force-delete app-b,
	//    but CANNOT escalate to platform Target/Namespace deletion (?deleteNamespace=true) without platform permissions.
	assert.Equal(t, http.StatusOK, callAs("bob", http.MethodPost, "/api/v1/envs/env-b/resource_actions"))
	assert.Equal(t, http.StatusOK, callAs("bob", http.MethodDelete, "/api/v1/applications/app-b?force=true"))
	assert.Equal(t, http.StatusOK, callAs("bob", http.MethodDelete, "/api/v1/envs/env-b"))
	assert.Equal(t, http.StatusForbidden, callAs("bob", http.MethodDelete, "/api/v1/envs/env-b?deleteNamespace=true"))

	// 4. User with both project-b env-management and platform target-management CAN delete with ?deleteNamespace=true.
	assert.Equal(t, http.StatusOK, callAs("platform-ops", http.MethodDelete, "/api/v1/envs/env-b?deleteNamespace=true"))
}

func TestDomainServicesEnforceAuthorizedProjectScope(t *testing.T) {
	ctx := context.Background()
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.Namespace{ObjectMeta: metav1.ObjectMeta{Name: "velaux-domain-scope-test"}},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "dev-payments",
				Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
			},
		},
	).Build()

	store, err := kubeapi.New(ctx, datastore.Config{Database: "velaux-domain-scope-test"}, cli)
	require.NoError(t, err)

	require.NoError(t, store.Add(ctx, &model.Env{
		Name:      "env-payments",
		Project:   "payments",
		Namespace: "dev-payments",
	}))
	appPayments := &model.Application{Name: "app-payments", Project: "payments"}
	require.NoError(t, store.Add(ctx, appPayments))
	compPayments := &model.ApplicationComponent{AppPrimaryKey: appPayments.PrimaryKey(), Name: "worker"}
	require.NoError(t, store.Add(ctx, compPayments))

	envSvc := &envServiceImpl{Store: store, KubeClient: cli}
	appSvc := &applicationServiceImpl{Store: store, KubeClient: cli}

	wrongProjectCtx := utils.WithProject(ctx, "shop")

	_, err = envSvc.ListEnvSecrets(wrongProjectCtx, "env-payments")
	assert.ErrorIs(t, err, bcode.ErrProjectNotAuthorized)

	_, err = envSvc.UpsertEnvSecret(wrongProjectCtx, "env-payments", "db-secret", apisv1.UpsertEnvSecretRequest{
		Data: map[string]string{"PASS": "secret"},
	})
	assert.ErrorIs(t, err, bcode.ErrProjectNotAuthorized)

	assert.ErrorIs(t, envSvc.DeleteEnvSecret(wrongProjectCtx, "env-payments", "db-secret"), bcode.ErrProjectNotAuthorized)

	_, err = envSvc.ListEnvResourceEvents(wrongProjectCtx, "env-payments", "Pod", "web-0")
	assert.ErrorIs(t, err, bcode.ErrProjectNotAuthorized)

	_, err = envSvc.PerformEnvResourceAction(wrongProjectCtx, "env-payments", apisv1.EnvResourceActionRequest{
		Kind:   "Pod",
		Name:   "web-0",
		Action: "restart-pod",
	})
	assert.ErrorIs(t, err, bcode.ErrProjectNotAuthorized)

	_, err = envSvc.UpdateEnv(wrongProjectCtx, "env-payments", apisv1.UpdateEnvRequest{Alias: "hijack"})
	assert.ErrorIs(t, err, bcode.ErrProjectNotAuthorized)

	assert.ErrorIs(t, envSvc.DeleteEnv(wrongProjectCtx, "env-payments"), bcode.ErrProjectNotAuthorized)
	assert.ErrorIs(t, envSvc.DeleteEnvWithOptions(wrongProjectCtx, "env-payments", true), bcode.ErrProjectNotAuthorized)

	assert.ErrorIs(t, appSvc.DeleteApplication(wrongProjectCtx, appPayments), bcode.ErrProjectNotAuthorized)
	assert.ErrorIs(t, appSvc.ForceDeleteApplication(wrongProjectCtx, appPayments), bcode.ErrProjectNotAuthorized)
	assert.ErrorIs(t, appSvc.DeleteComponent(wrongProjectCtx, appPayments, compPayments), bcode.ErrProjectNotAuthorized)
}
