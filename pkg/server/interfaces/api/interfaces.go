/*
Copyright 2021 The KubeVela Authors.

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
	"strconv"

	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"

	"github.com/emicklei/go-restful/v3"
)

// versionPrefix API version prefix.
var versionPrefix = "/api/v1"

// GetAPIPrefix return the prefix of the api route path
func GetAPIPrefix() []string {
	return []string{versionPrefix, viewPrefix, "/v1"}
}

// viewPrefix the path prefix for view page
var viewPrefix = "/view"

// Interface the API should define the http route
type Interface interface {
	GetWebServiceRoute() *restful.WebService
}

var registeredAPI []Interface

// RegisterAPI register API handler
func RegisterAPI(ws Interface) {
	registeredAPI = append(registeredAPI, ws)
}

// GetRegisteredAPI return all API handlers
func GetRegisteredAPI() []Interface {
	return registeredAPI
}

func returns200(b *restful.RouteBuilder) {
	b.Returns(http.StatusOK, "OK", apisv1.SimpleResponse{Status: "ok"})
}

func returns500(b *restful.RouteBuilder) {
	b.Returns(http.StatusInternalServerError, "Bummer, something went wrong", nil)
}

// whenQueryBool runs filter only when the boolean query parameter param is true.
func whenQueryBool(param string, filter restful.FilterFunction) restful.FilterFunction {
	return func(req *restful.Request, res *restful.Response, chain *restful.FilterChain) {
		enabled, _ := strconv.ParseBool(req.QueryParameter(param))
		if !enabled {
			chain.ProcessFilter(req, res)
			return
		}
		filter(req, res, chain)
	}
}

// withDefaultClusterLocal sets clusterName="local" when absent in path parameters
// so cluster/namespace RBAC checks match both cluster:*/namespace:* and cluster:local/namespace:*.
func withDefaultClusterLocal(filter restful.FilterFunction) restful.FilterFunction {
	return func(req *restful.Request, res *restful.Response, chain *restful.FilterChain) {
		if req.PathParameter("clusterName") == "" {
			req.PathParameters()["clusterName"] = "local"
		}
		filter(req, res, chain)
	}
}

// InitAPIBean inits all API handlers, pass in the required parameter object.
// It can be implemented using the idea of dependency injection.
func InitAPIBean() []interface{} {
	// Application
	RegisterAPI(NewApplication())
	RegisterAPI(NewProject())
	RegisterAPI(NewEnv())
	RegisterAPI(NewPipeline())
	RegisterAPI(NewSharedWorkflow())

	// Extension
	RegisterAPI(NewDefinition())
	RegisterAPI(NewExpression())
	RegisterAPI(NewPackage())
	RegisterAPI(NewDefKit())
	RegisterAPI(NewCustomisation())
	RegisterAPI(NewAddon())
	RegisterAPI(NewEnabledAddon())
	RegisterAPI(NewAddonRegistry())
	RegisterAPI(NewPlugin())
	RegisterAPI(NewManagePlugin())

	// Config management
	RegisterAPI(Config())
	RegisterAPI(ConfigTemplate())

	// Resources
	RegisterAPI(NewCluster())
	RegisterAPI(NewOAMApplication())
	RegisterAPI(NewPayloadTypes())
	RegisterAPI(NewTarget())
	RegisterAPI(NewVelaQL())
	RegisterAPI(NewWebhook())
	RegisterAPI(NewRepository())
	RegisterAPI(NewCloudShell())

	// Authentication
	RegisterAPI(NewAuthentication())
	RegisterAPI(NewUser())
	RegisterAPI(NewSystemInfo())
	RegisterAPI(NewCloudShellView())

	// RBAC
	RegisterAPI(NewRBAC())
	RegisterAPI(NewGroupMapping())
	var beans []interface{}
	for i := range registeredAPI {
		beans = append(beans, registeredAPI[i])
	}
	beans = append(beans, NewWorkflow())
	return beans
}
