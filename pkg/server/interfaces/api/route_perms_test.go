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

package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/emicklei/go-restful/v3"
	"github.com/stretchr/testify/assert"

	"github.com/kubevela/velaux/pkg/server/domain/service"
)

// permAsker answers a route's permission check with the resource and
// actions it asks for, and goes no further.
type permAsker struct {
	service.RBACService
}

func (permAsker) CheckPerm(resource string, actions ...string) func(*restful.Request, *restful.Response, *restful.FilterChain) {
	return func(_ *restful.Request, res *restful.Response, _ *restful.FilterChain) {
		res.AddHeader("X-Perm", resource+":"+strings.Join(actions, ","))
		res.WriteHeader(http.StatusNoContent)
	}
}

// permOf is the permission a request to ws asks for.
func permOf(t *testing.T, ws *restful.WebService, method, path string) string {
	t.Helper()
	container := restful.NewContainer()
	container.Add(ws)
	req := httptest.NewRequest(method, path, strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken(t, "admin", time.Now().Add(time.Hour)))
	rec := httptest.NewRecorder()
	container.ServeHTTP(rec, req)
	return rec.Header().Get("X-Perm")
}

func TestConfigRoutesAskForTheirAction(t *testing.T) {
	withSessions(t, parsingSessions{})
	project := (&project{RbacService: permAsker{}, RBACService: permAsker{}}).GetWebServiceRoute()
	global := (&config{RbacService: permAsker{}}).GetWebServiceRoute()
	for _, c := range []struct {
		ws           *restful.WebService
		method, path string
		want         string
	}{
		{project, http.MethodGet, "/api/v1/projects/shop/configs", "project/config:list"},
		{project, http.MethodGet, "/api/v1/projects/shop/configs/db", "project/config:detail"},
		{project, http.MethodGet, "/api/v1/projects/shop/config_templates/db", "project/config:detail"},
		{project, http.MethodPost, "/api/v1/projects/shop/configs", "project/config:create"},
		{project, http.MethodPut, "/api/v1/projects/shop/configs/db", "project/config:update"},
		{project, http.MethodDelete, "/api/v1/projects/shop/configs/db", "project/config:delete"},
		{project, http.MethodGet, "/api/v1/projects/shop/distributions", "project/config:list"},
		{global, http.MethodGet, "/api/v1/configs/db", "config:detail"},
	} {
		assert.Equal(t, c.want, permOf(t, c.ws, c.method, c.path), "%s %s", c.method, c.path)
	}
}

type chainPermAsker struct {
	service.RBACService
}

func (chainPermAsker) CheckPerm(resource string, actions ...string) func(*restful.Request, *restful.Response, *restful.FilterChain) {
	return func(req *restful.Request, res *restful.Response, chain *restful.FilterChain) {
		entry := resource + ":" + strings.Join(actions, ",")
		if cluster := req.PathParameter("clusterName"); cluster != "" && strings.HasPrefix(resource, "cluster/") {
			entry += "@" + cluster
		}
		if prev := res.Header().Get("X-Perms"); prev != "" {
			res.Header().Set("X-Perms", prev+";"+entry)
		} else {
			res.Header().Set("X-Perms", entry)
		}
		chain.ProcessFilter(req, res)
	}
}

func permsOfChain(t *testing.T, ws *restful.WebService, method, path string) string {
	t.Helper()
	// Stop before running domain handlers once all route filters have executed.
	for i := range ws.Routes() {
		ws.Routes()[i].Function = func(_ *restful.Request, res *restful.Response) {
			res.WriteHeader(http.StatusNoContent)
		}
	}
	container := restful.NewContainer()
	container.Add(ws)
	req := httptest.NewRequest(method, path, strings.NewReader("{}"))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+accessToken(t, "admin", time.Now().Add(time.Hour)))
	rec := httptest.NewRecorder()
	container.ServeHTTP(rec, req)
	return rec.Header().Get("X-Perms")
}

func TestOperationalAndCleanupRoutesAskForExpectedPermissions(t *testing.T) {
	withSessions(t, parsingSessions{})
	envWS := (&env{RBACService: chainPermAsker{}}).GetWebServiceRoute()
	clusterWS := (&Cluster{RbacService: chainPermAsker{}}).GetWebServiceRoute()
	appWS := (&application{RbacService: chainPermAsker{}}).GetWebServiceRoute()
	// Replace appCheckFilter/targetCheckFilter by testing route-level RBAC filters before handler execution:
	targetAPI := &Target{RbacService: chainPermAsker{}}
	targetWS := targetAPI.GetWebServiceRoute()
	for i := range targetWS.Routes() {
		// Strip targetCheckFilter (first filter on item routes) so pure RBAC chain can be inspected without Store.
		if len(targetWS.Routes()[i].Filters) > 1 && strings.Contains(targetWS.Routes()[i].Path, "{targetName}") {
			targetWS.Routes()[i].Filters = targetWS.Routes()[i].Filters[1:]
		}
	}
	for i := range appWS.Routes() {
		if appWS.Routes()[i].Method == http.MethodDelete && appWS.Routes()[i].Path == "/api/v1/applications/{appName}" {
			// Keep RBAC filters, drop trailing appCheckFilter so pure RBAC chain is asserted.
			appWS.Routes()[i].Filters = appWS.Routes()[i].Filters[:2]
		}
	}

	for _, c := range []struct {
		ws           *restful.WebService
		method, path string
		want         string
	}{
		{envWS, http.MethodGet, "/api/v1/envs/dev-a/secrets", "environment:list"},
		{envWS, http.MethodPut, "/api/v1/envs/dev-a/secrets/db", "environment:update"},
		{envWS, http.MethodDelete, "/api/v1/envs/dev-a/secrets/db", "environment:update"},
		{envWS, http.MethodGet, "/api/v1/envs/dev-a/resource_events", "environment:list"},
		{envWS, http.MethodPost, "/api/v1/envs/dev-a/resource_actions", "environment:update"},
		{envWS, http.MethodDelete, "/api/v1/envs/dev-a", "environment:delete"},
		{envWS, http.MethodDelete, "/api/v1/envs/dev-a?deleteNamespace=true", "environment:delete;target:delete;cluster/namespace:delete@local"},
		{targetWS, http.MethodDelete, "/api/v1/targets/dev-a", "target:delete"},
		{targetWS, http.MethodDelete, "/api/v1/targets/dev-a?deleteNamespace=true", "target:delete;cluster/namespace:delete@local"},
		{clusterWS, http.MethodGet, "/api/v1/clusters/local/unused_dev_namespaces", "cluster/namespace:list@local"},
		{clusterWS, http.MethodDelete, "/api/v1/clusters/local/namespaces/dev-a", "cluster/namespace:delete@local"},
		{appWS, http.MethodDelete, "/api/v1/applications/app-a", "application:delete"},
		{appWS, http.MethodDelete, "/api/v1/applications/app-a?force=true", "application:delete;envBinding:recycle"},
	} {
		assert.Equal(t, c.want, permsOfChain(t, c.ws, c.method, c.path), "%s %s", c.method, c.path)
	}
}

