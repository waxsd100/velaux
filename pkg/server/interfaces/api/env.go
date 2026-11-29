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
	"strconv"

	restfulspec "github.com/emicklei/go-restful-openapi/v2"
	"github.com/emicklei/go-restful/v3"
	"k8s.io/klog/v2"

	"github.com/kubevela/velaux/pkg/server/domain/service"
	apis "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

type env struct {
	EnvService         service.EnvService         `inject:""`
	ApplicationService service.ApplicationService `inject:""`
	RBACService        service.RBACService        `inject:""`
}

// NewEnv new env
func NewEnv() Interface {
	return &env{}
}

func (n *env) GetWebServiceRoute() *restful.WebService {
	ws := new(restful.WebService)
	ws.Path(versionPrefix+"/envs").
		Consumes(restful.MIME_XML, restful.MIME_JSON).
		Produces(restful.MIME_JSON, restful.MIME_XML).
		Doc("api for env management")

	tags := []string{"env"}

	ws.Route(ws.GET("/").To(n.list).
		Operation("envlist").
		Doc("list all envs").
		// This api will filter the environments by user's permissions
		// Filter(n.RbacService.CheckPerm("environment", "list")).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Returns(200, "OK", apis.ListEnvResponse{}).
		Writes(apis.ListEnvResponse{}))

	ws.Route(ws.POST("/").To(n.create).
		Operation("envcreate").
		Doc("create an env").
		Filter(n.RBACService.CheckPerm("environment", "create")).
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Reads(apis.CreateEnvRequest{}).
		Returns(200, "OK", apis.Env{}).
		Writes(apis.Env{}))

	ws.Route(ws.PUT("/{envName}").To(n.update).
		Operation("envupdate").
		Doc("update an env").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "update")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Reads(apis.CreateEnvRequest{}).
		Returns(200, "OK", apis.Env{}).
		Writes(apis.Env{}))

	ws.Route(ws.DELETE("/{envName}").To(n.delete).
		Operation("envdelete").
		Doc("delete one env").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "delete")).
		Filter(whenQueryBool("deleteNamespace", n.RBACService.CheckPerm("target", "delete"))).
		Filter(whenQueryBool("deleteNamespace", withDefaultClusterLocal(n.RBACService.CheckPerm("cluster/namespace", "delete")))).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Param(ws.QueryParameter("deleteNamespace", "Also delete exclusive Dev targets and the underlying writable Dev Kubernetes namespace if unused").DataType("boolean").Required(false)).
		Returns(200, "OK", apis.EmptyResponse{}).
		Returns(400, "Bad Request", bcode.Bcode{}).
		Returns(403, "Forbidden", bcode.Bcode{}).
		Writes(apis.EmptyResponse{}))

	ws.Route(ws.GET("/{envName}/secrets").To(n.listSecrets).
		Operation("envsecretlist").
		Doc("list opaque secret metadata in an environment's namespace").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "list")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Returns(200, "OK", apis.ListEnvSecretsResponse{}).
		Writes(apis.ListEnvSecretsResponse{}))

	ws.Route(ws.PUT("/{envName}/secrets/{secretName}").To(n.upsertSecret).
		Operation("envsecretupsert").
		Doc("create or update an opaque secret in a writable Dev environment namespace").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "update")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Param(ws.PathParameter("secretName", "name of the secret").DataType("string")).
		Reads(apis.UpsertEnvSecretRequest{}).
		Returns(200, "OK", apis.EnvSecretItem{}).
		Returns(400, "Bad Request", bcode.Bcode{}).
		Returns(403, "Forbidden", bcode.Bcode{}).
		Writes(apis.EnvSecretItem{}))

	ws.Route(ws.DELETE("/{envName}/secrets/{secretName}").To(n.deleteSecret).
		Operation("envsecretdelete").
		Doc("delete an opaque secret in a writable Dev environment namespace").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "update")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Param(ws.PathParameter("secretName", "name of the secret").DataType("string")).
		Returns(200, "OK", apis.EmptyResponse{}).
		Returns(400, "Bad Request", bcode.Bcode{}).
		Returns(403, "Forbidden", bcode.Bcode{}).
		Writes(apis.EmptyResponse{}))

	ws.Route(ws.GET("/{envName}/resource_events").To(n.listResourceEvents).
		Operation("envresourceevents").
		Doc("list Kubernetes events for a resource in an environment's namespace").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "list")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Param(ws.QueryParameter("kind", "resource kind filter").DataType("string")).
		Param(ws.QueryParameter("name", "resource name filter").DataType("string")).
		Returns(200, "OK", apis.ListEnvResourceEventsResponse{}).
		Writes(apis.ListEnvResourceEventsResponse{}))

	ws.Route(ws.POST("/{envName}/resource_actions").To(n.performResourceAction).
		Operation("envresourceaction").
		Doc("execute an operational action on a workload or Pod in a writable Dev environment namespace").
		Metadata(restfulspec.KeyOpenAPITags, tags).
		Filter(n.RBACService.CheckPerm("environment", "update")).
		Param(ws.PathParameter("envName", "identifier of the environment").DataType("string")).
		Reads(apis.EnvResourceActionRequest{}).
		Returns(200, "OK", apis.EnvResourceActionResponse{}).
		Returns(400, "Bad Request", bcode.Bcode{}).
		Returns(403, "Forbidden", bcode.Bcode{}).
		Returns(404, "Not Found", bcode.Bcode{}).
		Writes(apis.EnvResourceActionResponse{}))

	ws.Filter(authCheckFilter)
	return ws
}

func (n *env) list(req *restful.Request, res *restful.Response) {
	page, pageSize, err := utils.ExtractPagingParams(req, minPageSize, maxPageSize)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	project := req.QueryParameter("project")
	envs, err := n.EnvService.ListEnvs(req.Request.Context(), page, pageSize, apis.ListEnvOptions{Project: project})
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(envs); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

// it will prevent the deletion if there's still application in it.
func (n *env) delete(req *restful.Request, res *restful.Response) {
	envname := req.PathParameter("envName")

	ctx := req.Request.Context()
	lists, err := n.ApplicationService.ListApplications(ctx, apis.ListApplicationOptions{Env: envname})
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if len(lists) > 0 {
		klog.Infof("detected %d applications in this env, the first is %s", len(lists), lists[0].Name)
		bcode.ReturnError(req, res, bcode.ErrDeleteEnvButAppExist)
		return
	}

	deleteNs, _ := strconv.ParseBool(req.QueryParameter("deleteNamespace"))
	err = n.EnvService.DeleteEnvWithOptions(ctx, envname, deleteNs)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err = res.WriteEntity(apis.EmptyResponse{}); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) create(req *restful.Request, res *restful.Response) {
	// Verify the validity of parameters
	var createReq apis.CreateEnvRequest
	if err := req.ReadEntity(&createReq); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := validate.Struct(&createReq); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	// Call the Domain layer code
	env, err := n.EnvService.CreateEnv(req.Request.Context(), createReq)
	if err != nil {
		klog.Errorf("create environment failure %s", err.Error())
		bcode.ReturnError(req, res, err)
		return
	}

	// Write back response data
	if err := res.WriteEntity(env); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) update(req *restful.Request, res *restful.Response) {
	// Verify the validity of parameters
	var updateReq apis.UpdateEnvRequest
	if err := req.ReadEntity(&updateReq); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := validate.Struct(&updateReq); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}

	env, err := n.EnvService.UpdateEnv(req.Request.Context(), req.PathParameter("envName"), updateReq)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}

	// Write back response data
	if err := res.WriteEntity(env); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) listSecrets(req *restful.Request, res *restful.Response) {
	secrets, err := n.EnvService.ListEnvSecrets(req.Request.Context(), req.PathParameter("envName"))
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(secrets); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) upsertSecret(req *restful.Request, res *restful.Response) {
	var body apis.UpsertEnvSecretRequest
	if err := req.ReadEntity(&body); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	item, err := n.EnvService.UpsertEnvSecret(req.Request.Context(), req.PathParameter("envName"), req.PathParameter("secretName"), body)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(item); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) deleteSecret(req *restful.Request, res *restful.Response) {
	if err := n.EnvService.DeleteEnvSecret(req.Request.Context(), req.PathParameter("envName"), req.PathParameter("secretName")); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(apis.EmptyResponse{}); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) listResourceEvents(req *restful.Request, res *restful.Response) {
	events, err := n.EnvService.ListEnvResourceEvents(
		req.Request.Context(),
		req.PathParameter("envName"),
		req.QueryParameter("kind"),
		req.QueryParameter("name"),
	)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(events); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}

func (n *env) performResourceAction(req *restful.Request, res *restful.Response) {
	var body apis.EnvResourceActionRequest
	if err := req.ReadEntity(&body); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	out, err := n.EnvService.PerformEnvResourceAction(req.Request.Context(), req.PathParameter("envName"), body)
	if err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
	if err := res.WriteEntity(out); err != nil {
		bcode.ReturnError(req, res, err)
		return
	}
}
