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

package service

import (
	"bytes"
	"context"
	"errors"
	"os"
	"slices"
	"strings"

	terraformapi "github.com/oam-dev/terraform-controller/api/v1beta1"
	corev1 "k8s.io/api/core/v1"
	rbacv1 "k8s.io/api/rbac/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/api/meta"
	ktypes "k8s.io/apimachinery/pkg/types"
	"k8s.io/klog/v2"
	"sigs.k8s.io/controller-runtime/pkg/client"

	"github.com/oam-dev/kubevela/apis/types"
	"github.com/oam-dev/kubevela/pkg/auth"
	"github.com/oam-dev/kubevela/pkg/utils"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	apiutils "github.com/kubevela/velaux/pkg/server/utils"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

const envDisableProjectNamespace = "VELAUX_DISABLE_PROJECT_NAMESPACE"

func isProjectNamespaceDisabled() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv(envDisableProjectNamespace)), "true")
}

// ProjectService project manage service.
type ProjectService interface {
	GetProject(ctx context.Context, projectName string) (*model.Project, error)
	DetailProject(ctx context.Context, projectName string) (*apisv1.ProjectBase, error)
	ListProjects(ctx context.Context, page, pageSize int) (*apisv1.ListProjectResponse, error)
	ListUserProjects(ctx context.Context, userName string) ([]*apisv1.ProjectBase, error)
	CreateProject(ctx context.Context, req apisv1.CreateProjectRequest) (*apisv1.ProjectBase, error)
	DeleteProject(ctx context.Context, projectName string) error
	UpdateProject(ctx context.Context, projectName string, req apisv1.UpdateProjectRequest) (*apisv1.ProjectBase, error)
	ListProjectUser(ctx context.Context, projectName string, page, pageSize int) (*apisv1.ListProjectUsersResponse, error)
	AddProjectUser(ctx context.Context, projectName string, req apisv1.AddProjectUserRequest) (*apisv1.ProjectUserBase, error)
	DeleteProjectUser(ctx context.Context, projectName string, userName string) error
	UpdateProjectUser(ctx context.Context, projectName string, userName string, req apisv1.UpdateProjectUserRequest) (*apisv1.ProjectUserBase, error)
	ListTerraformProviders(ctx context.Context, projectName string) ([]*apisv1.TerraformProvider, error)
	ListStaleProjectAccess(ctx context.Context) ([]apisv1.StaleProjectAccess, error)
	RemoveStaleProjectAccess(ctx context.Context, access apisv1.StaleProjectAccess) error
}

type projectServiceImpl struct {
	Store         datastore.DataStore `inject:"datastore"`
	K8sClient     client.Client       `inject:"kubeClient"`
	RbacService   RBACService         `inject:""`
	TargetService TargetService       `inject:""`
	UserService   UserService         `inject:""`
	EnvService    EnvService          `inject:""`
}

// NewProjectService new project service
func NewProjectService() ProjectService {
	return &projectServiceImpl{}
}

// Init logs stale project access left behind by deleted projects and, when project-dedicated namespaces are disabled,
// migrates legacy develop project namespace settings and cleans up unused develop namespace.
func (p *projectServiceImpl) Init(ctx context.Context) error {
	if p.K8sClient != nil && p.Store != nil {
		stale, err := p.ListStaleProjectAccess(ctx)
		if err != nil {
			klog.Warningf("failed to check for access left by deleted projects: %s", err.Error())
		} else {
			for _, a := range stale {
				klog.Warningf("RoleBinding %s/%s still grants group %s%s, whose project no longer exists; remove it on the Project Access admin page in VelaUX, or with kubectl",
					a.Namespace, a.Binding, apiutils.KubeVelaProjectGroupPrefix, a.Project)
			}
		}
	}
	if !isProjectNamespaceDisabled() || p.Store == nil {
		return nil
	}
	const developProjectName = "develop"
	pro := &model.Project{Name: developProjectName}
	if err := p.Store.Get(ctx, pro); err != nil {
		if errors.Is(err, datastore.ErrRecordNotExist) {
			return nil
		}
		return err
	}
	referenced, err := collectReferencedLocalNamespaces(ctx, p.Store)
	if err != nil {
		return err
	}
	if _, used := referenced[developProjectName]; used {
		return nil
	}
	if pro.GetNamespace() == developProjectName {
		pro.Namespace = model.DefaultInitNamespace
		if err := p.Store.Put(ctx, pro); err != nil {
			return err
		}
		klog.Infof("migrated project %s namespace to %s", developProjectName, model.DefaultInitNamespace)
	}
	if pro.GetNamespace() == model.DefaultInitNamespace {
		if nsErr := deleteDevNamespaceIfUnused(apiutils.WithProject(ctx, ""), p.Store, p.K8sClient, developProjectName); nsErr != nil {
			klog.Warningf("cleanup unused %s namespace failed: %v", developProjectName, nsErr)
		}
	}
	return nil
}

// GetProject get project
func (p *projectServiceImpl) GetProject(ctx context.Context, projectName string) (*model.Project, error) {
	project := &model.Project{Name: projectName}
	if err := p.Store.Get(ctx, project); err != nil {
		if errors.Is(err, datastore.ErrRecordNotExist) {
			return nil, bcode.ErrProjectIsNotExist
		}
		return nil, err
	}
	return project, nil
}

func (p *projectServiceImpl) DetailProject(ctx context.Context, projectName string) (*apisv1.ProjectBase, error) {
	project, err := p.GetProject(ctx, projectName)
	if err != nil {
		return nil, err
	}
	var user = &model.User{Name: project.Owner}
	if project.Owner != "" {
		if err := p.Store.Get(ctx, user); err != nil {
			klog.Warningf("get project owner %s info failure %s", project.Owner, err.Error())
		}
	}
	return ConvertProjectModel2Base(project, user), nil
}

func listProjects(ctx context.Context, ds datastore.DataStore, page, pageSize int) (*apisv1.ListProjectResponse, error) {
	var project = model.Project{}
	entities, err := ds.List(ctx, &project, &datastore.ListOptions{Page: page, PageSize: pageSize, SortBy: []datastore.SortOption{{Key: keyCreateTime, Order: datastore.SortOrderDescending}}})
	if err != nil {
		return nil, err
	}
	var projects []*apisv1.ProjectBase
	for _, entity := range entities {
		project := entity.(*model.Project)
		var user = &model.User{Name: project.Owner}
		if project.Owner != "" {
			if err := ds.Get(ctx, user); err != nil {
				klog.Warningf("get project owner %s info failure %s", project.Owner, err.Error())
			}
		}
		projects = append(projects, ConvertProjectModel2Base(project, user))
	}
	total, err := ds.Count(ctx, &project, nil)
	if err != nil {
		return nil, err
	}
	return &apisv1.ListProjectResponse{Projects: projects, Total: total}, nil
}

func (p *projectServiceImpl) ListUserProjects(ctx context.Context, userName string) ([]*apisv1.ProjectBase, error) {
	var projectUser = model.ProjectUser{
		Username: userName,
	}
	entities, err := p.Store.List(ctx, &projectUser, nil)
	if err != nil {
		return nil, err
	}
	var projectNames []string
	for _, entity := range entities {
		projectNames = append(projectNames, entity.(*model.ProjectUser).ProjectName)
	}
	if len(projectNames) == 0 {
		return []*apisv1.ProjectBase{}, nil
	}
	projectEntities, err := p.Store.List(ctx, &model.Project{}, &datastore.ListOptions{FilterOptions: datastore.FilterOptions{In: []datastore.InQueryOption{{
		Key:    keyName,
		Values: projectNames,
	}}}})
	if err != nil {
		return nil, err
	}
	var projectBases []*apisv1.ProjectBase
	for _, entity := range projectEntities {
		projectBases = append(projectBases, ConvertProjectModel2Base(entity.(*model.Project), nil))
	}
	return projectBases, nil
}

// ListProjects list projects
func (p *projectServiceImpl) ListProjects(ctx context.Context, page, pageSize int) (*apisv1.ListProjectResponse, error) {
	return listProjects(ctx, p.Store, page, pageSize)
}

// DeleteProject delete a project
func (p *projectServiceImpl) DeleteProject(ctx context.Context, name string) error {
	project, err := p.GetProject(ctx, name)
	if err != nil {
		return err
	}

	count, err := p.Store.Count(ctx, &model.Application{Project: name}, nil)
	if err != nil {
		return err
	}
	if count > 0 {
		return bcode.ErrProjectDenyDeleteByApplication
	}

	count, err = p.Store.Count(ctx, &model.Target{Project: name}, nil)
	if err != nil {
		return err
	}
	if count > 0 {
		return bcode.ErrProjectDenyDeleteByTarget
	}

	count, err = p.Store.Count(ctx, &model.Env{Project: name}, nil)
	if err != nil {
		return err
	}
	if count > 0 {
		return bcode.ErrProjectDenyDeleteByEnvironment
	}

	users, _ := p.ListProjectUser(ctx, name, 0, 0)
	for _, user := range users.Users {
		err := p.DeleteProjectUser(ctx, name, user.UserName)
		if err != nil {
			return err
		}
	}

	roles, _ := p.RbacService.ListRole(ctx, name, 0, 0)
	for _, role := range roles.Roles {
		err := p.RbacService.DeleteRole(ctx, name, role.Name)
		if err != nil {
			return err
		}
	}

	permissions, _ := p.RbacService.ListPermissions(ctx, name)
	for _, perm := range permissions {
		err := p.RbacService.DeletePermission(ctx, name, perm.Name)
		if err != nil {
			return err
		}
	}
	if err := p.Store.Delete(ctx, &model.Project{Name: name}); err != nil {
		return err
	}

	return managePrivilegesForProject(apiutils.WithProject(ctx, ""), p.K8sClient, project, true)
}

func resolveNewProjectNamespace(ctx context.Context, cli client.Client, req apisv1.CreateProjectRequest) (string, error) {
	if req.Namespace == "" && isProjectNamespaceDisabled() {
		return model.DefaultInitNamespace, nil
	}
	namespace := req.Namespace
	if namespace == "" {
		namespace = req.Name
	}
	if isProjectNamespaceDisabled() && namespace == model.DefaultInitNamespace {
		return namespace, nil
	}
	if err := utils.CreateNamespace(ctx, cli, namespace); err != nil && !apierrors.IsAlreadyExists(err) {
		if req.Namespace == "" && apierrors.IsForbidden(err) {
			klog.Infof("project namespace creation for %s forbidden by policy; falling back to %s", utils.Sanitize(req.Name), model.DefaultInitNamespace)
			return model.DefaultInitNamespace, nil
		}
		return "", bcode.ErrProjectNamespaceFail
	}
	return namespace, nil
}

// listProjectRoleBindings lists all RoleBindings when permitted, or falls back to named Get calls
// for VelaUX's managed RoleBindings when minimal RBAC restricts cluster-wide RoleBinding list.
func listProjectRoleBindings(ctx context.Context, cli client.Client) ([]rbacv1.RoleBinding, error) {
	var bindings rbacv1.RoleBindingList
	err := cli.List(ctx, &bindings)
	if err == nil {
		return bindings.Items, nil
	}
	if !apierrors.IsForbidden(err) {
		return nil, err
	}
	var nsList corev1.NamespaceList
	if nsErr := cli.List(ctx, &nsList); nsErr != nil {
		if apierrors.IsForbidden(nsErr) {
			return nil, nil
		}
		return nil, nsErr
	}
	managedNames := []string{"kubevela:writer:binding", "kubevela:writer:application:binding"}
	var items []rbacv1.RoleBinding
	for _, ns := range nsList.Items {
		if ns.DeletionTimestamp != nil || isProtectedNamespaceByName(ns.Name) {
			continue
		}
		for _, name := range managedNames {
			var rb rbacv1.RoleBinding
			if getErr := cli.Get(ctx, ktypes.NamespacedName{Namespace: ns.Name, Name: name}, &rb); getErr == nil {
				items = append(items, rb)
			}
		}
	}
	return items, nil
}

// ListStaleProjectAccess lists RoleBindings on the hub that still name the group of a project that no longer exists.
func (p *projectServiceImpl) ListStaleProjectAccess(ctx context.Context) ([]apisv1.StaleProjectAccess, error) {
	if p.K8sClient == nil {
		return nil, nil
	}
	hubCtx := apiutils.WithProject(ctx, "")
	items, err := listProjectRoleBindings(hubCtx, p.K8sClient)
	if err != nil {
		return nil, err
	}
	exists := map[string]bool{}
	var stale []apisv1.StaleProjectAccess
	for _, b := range items {
		for _, s := range b.Subjects {
			project, ok := projectOfGroup(s)
			if !ok {
				continue
			}
			live, checked := exists[project]
			if !checked {
				var err error
				if live, err = p.Store.IsExist(ctx, &model.Project{Name: project}); err != nil {
					return nil, err
				}
				exists[project] = live
			}
			if !live {
				stale = append(stale, apisv1.StaleProjectAccess{Namespace: b.Namespace, Binding: b.Name, Project: project, Role: b.RoleRef.Name})
			}
		}
	}
	return stale, nil
}

// RemoveStaleProjectAccess removes a deleted project's group from one RoleBinding, and the binding with its last subject.
func (p *projectServiceImpl) RemoveStaleProjectAccess(ctx context.Context, access apisv1.StaleProjectAccess) error {
	live, err := p.Store.IsExist(ctx, &model.Project{Name: access.Project})
	if err != nil {
		return err
	}
	if live {
		return bcode.ErrProjectAccessNotStale
	}
	hubCtx := apiutils.WithProject(ctx, "")
	var binding rbacv1.RoleBinding
	if err := p.K8sClient.Get(hubCtx, ktypes.NamespacedName{Namespace: access.Namespace, Name: access.Binding}, &binding); err != nil {
		return client.IgnoreNotFound(err)
	}
	subjects := slices.DeleteFunc(slices.Clone(binding.Subjects), func(s rbacv1.Subject) bool {
		project, ok := projectOfGroup(s)
		return ok && project == access.Project
	})
	if len(subjects) == len(binding.Subjects) {
		return nil
	}
	if len(subjects) == 0 {
		return client.IgnoreNotFound(p.K8sClient.Delete(hubCtx, &binding))
	}
	binding.Subjects = subjects
	return p.K8sClient.Update(hubCtx, &binding)
}

// projectOfGroup returns the project a VelaUX project group subject stands for.
func projectOfGroup(s rbacv1.Subject) (string, bool) {
	if s.Kind != rbacv1.GroupKind || !strings.HasPrefix(s.Name, apiutils.KubeVelaProjectGroupPrefix) {
		return "", false
	}
	project := strings.TrimPrefix(s.Name, apiutils.KubeVelaProjectGroupPrefix)
	return project, project != ""
}

// CreateProject create project
func (p *projectServiceImpl) CreateProject(ctx context.Context, req apisv1.CreateProjectRequest) (*apisv1.ProjectBase, error) {
	exist, err := p.Store.IsExist(ctx, &model.Project{Name: req.Name})
	if err != nil {
		klog.Errorf("check project name is exist failure %s", err.Error())
		return nil, bcode.ErrProjectIsExist
	}
	if exist {
		return nil, bcode.ErrProjectIsExist
	}
	owner := req.Owner
	if owner == "" {
		loginUserName, ok := ctx.Value(&apisv1.CtxKeyUser).(string)
		if ok {
			owner = loginUserName
		}
	}
	var user = &model.User{Name: owner}
	if owner != "" {
		if err := p.Store.Get(ctx, user); err != nil {
			return nil, bcode.ErrProjectOwnerInvalid
		}
	}

	createCtx := apiutils.WithProject(ctx, "")
	namespace, err := resolveNewProjectNamespace(createCtx, p.K8sClient, req)
	if err != nil {
		return nil, err
	}
	newProject := &model.Project{
		Name:        req.Name,
		Description: req.Description,
		Alias:       req.Alias,
		Owner:       owner,
		Namespace:   namespace,
	}

	if err := p.Store.Add(ctx, newProject); err != nil {
		return nil, err
	}

	if err := managePrivilegesForProject(createCtx, p.K8sClient, newProject, false); err != nil {
		return nil, err
	}

	if err := p.RbacService.SyncDefaultRoleAndUsersForProject(ctx, newProject); err != nil {
		klog.Errorf("fail to sync the default role and users for the project: %s", err.Error())
	}

	return ConvertProjectModel2Base(newProject, user), nil
}

func shouldSkipProjectPrivileges(project *model.Project) bool {
	ns := project.GetNamespace()
	if ns == "" {
		return true
	}
	if project.Name != model.DefaultInitName && isProtectedNamespaceByName(ns) {
		return true
	}
	return isProjectNamespaceDisabled() && isProtectedNamespaceByName(ns)
}

// managePrivilegesForProject grant or revoke privileges for project
func managePrivilegesForProject(ctx context.Context, cli client.Client, project *model.Project, revoke bool) error {
	if cli == nil || project == nil || shouldSkipProjectPrivileges(project) {
		return nil
	}
	ns := project.GetNamespace()
	p := &auth.ApplicationPrivilege{Cluster: types.ClusterLocalName, Namespace: ns}
	identity := &auth.Identity{Groups: []string{apiutils.KubeVelaProjectGroupPrefix + project.Name}}
	writer := &bytes.Buffer{}
	f, msg := auth.GrantPrivileges, grantMsg
	if revoke {
		f, msg = auth.RevokePrivileges, revokeMsg
	}
	if err := f(ctx, cli, []auth.PrivilegeDescription{p}, identity, writer); err != nil {
		if (revoke && apierrors.IsNotFound(err)) || apierrors.IsForbidden(err) {
			klog.Warningf("skip project privilege sync for %s in namespace %s: %v", utils.Sanitize(project.Name), utils.Sanitize(ns), err)
			return nil
		}
		return err
	}
	klog.Infof("%s: %s", msg, writer.String())
	return nil
}

// UpdateProject update project
func (p *projectServiceImpl) UpdateProject(ctx context.Context, projectName string, req apisv1.UpdateProjectRequest) (*apisv1.ProjectBase, error) {
	project, err := p.GetProject(ctx, projectName)
	if err != nil {
		return nil, err
	}
	project.Alias = req.Alias
	project.Description = req.Description
	var user = &model.User{Name: req.Owner}
	if req.Owner != "" {
		if err := p.Store.Get(ctx, user); err != nil {
			if errors.Is(err, datastore.ErrRecordNotExist) {
				return nil, bcode.ErrProjectOwnerInvalid
			}
			return nil, err
		}
		if _, err := p.AddProjectUser(ctx, projectName, apisv1.AddProjectUserRequest{
			UserName:  req.Owner,
			UserRoles: []string{"project-admin"},
		}); err != nil && !errors.Is(err, bcode.ErrProjectUserExist) {
			return nil, err
		}
		project.Owner = req.Owner
	}
	err = p.Store.Put(ctx, project)
	if err != nil {
		return nil, err
	}
	if err := managePrivilegesForProject(apiutils.WithProject(ctx, ""), p.K8sClient, project, false); err != nil {
		return nil, err
	}
	return ConvertProjectModel2Base(project, user), nil
}

func (p *projectServiceImpl) ListProjectUser(ctx context.Context, projectName string, page, pageSize int) (*apisv1.ListProjectUsersResponse, error) {
	var projectUser = model.ProjectUser{
		ProjectName: projectName,
	}
	entities, err := p.Store.List(ctx, &projectUser, &datastore.ListOptions{Page: page, PageSize: pageSize, SortBy: []datastore.SortOption{{Key: keyCreateTime, Order: datastore.SortOrderDescending}}})
	if err != nil {
		return nil, err
	}
	var usernames []string
	for _, entity := range entities {
		usernames = append(usernames, entity.(*model.ProjectUser).Username)
	}
	var userMap = make(map[string]*model.User, len(usernames))
	if len(usernames) > 0 {
		users, _ := p.Store.List(ctx, &model.User{}, &datastore.ListOptions{
			FilterOptions: datastore.FilterOptions{
				In: []datastore.InQueryOption{
					{Key: keyName, Values: usernames},
				},
			},
		})
		for i := range users {
			user := users[i].(*model.User)
			userMap[user.Name] = user
		}
	}
	var res apisv1.ListProjectUsersResponse
	for _, entity := range entities {
		projectUser := entity.(*model.ProjectUser)
		res.Users = append(res.Users, ConvertProjectUserModel2Base(projectUser, userMap[projectUser.Username]))
	}
	count, err := p.Store.Count(ctx, &projectUser, nil)
	if err != nil {
		return nil, err
	}
	res.Total = count
	return &res, nil
}

func (p *projectServiceImpl) AddProjectUser(ctx context.Context, projectName string, req apisv1.AddProjectUserRequest) (*apisv1.ProjectUserBase, error) {
	project, err := p.GetProject(ctx, projectName)
	if err != nil {
		return nil, err
	}
	user, err := p.UserService.GetUser(ctx, req.UserName)
	if err != nil {
		return nil, err
	}
	// check user roles
	for _, role := range req.UserRoles {
		var projectUser = model.Role{
			Name:    role,
			Project: projectName,
		}
		if err := p.Store.Get(ctx, &projectUser); err != nil {
			return nil, bcode.ErrProjectRoleCheckFailure
		}
		if projectUser.Project != "" && projectUser.Project != projectName {
			return nil, bcode.ErrProjectRoleCheckFailure
		}
	}
	var projectUser = model.ProjectUser{
		Username:    req.UserName,
		ProjectName: project.Name,
		UserRoles:   req.UserRoles,
	}
	if err := p.Store.Add(ctx, &projectUser); err != nil {
		if errors.Is(err, datastore.ErrRecordExist) {
			return nil, bcode.ErrProjectUserExist
		}
		return nil, err
	}
	return ConvertProjectUserModel2Base(&projectUser, user), nil
}

func (p *projectServiceImpl) DeleteProjectUser(ctx context.Context, projectName string, userName string) error {
	project, err := p.GetProject(ctx, projectName)
	if err != nil {
		return err
	}
	var projectUser = model.ProjectUser{
		Username:    userName,
		ProjectName: project.Name,
	}
	if err := p.Store.Delete(ctx, &projectUser); err != nil {
		if errors.Is(err, datastore.ErrRecordExist) {
			return bcode.ErrProjectUserExist
		}
		return err
	}
	return nil
}

func (p *projectServiceImpl) UpdateProjectUser(ctx context.Context, projectName string, userName string, req apisv1.UpdateProjectUserRequest) (*apisv1.ProjectUserBase, error) {
	project, err := p.GetProject(ctx, projectName)
	if err != nil {
		return nil, err
	}
	user, err := p.UserService.GetUser(ctx, userName)
	if err != nil {
		return nil, err
	}
	// check user roles
	for _, role := range req.UserRoles {
		var projectUser = model.Role{
			Name:    role,
			Project: projectName,
		}
		if err := p.Store.Get(ctx, &projectUser); err != nil {
			return nil, bcode.ErrProjectRoleCheckFailure
		}
		if projectUser.Project != "" && projectUser.Project != projectName {
			return nil, bcode.ErrProjectRoleCheckFailure
		}
	}
	var projectUser = model.ProjectUser{
		Username:    userName,
		ProjectName: project.Name,
	}
	if err := p.Store.Get(ctx, &projectUser); err != nil {
		if errors.Is(err, datastore.ErrRecordExist) {
			return nil, bcode.ErrProjectUserExist
		}
		return nil, err
	}
	projectUser.UserRoles = req.UserRoles
	if err := p.Store.Put(ctx, &projectUser); err != nil {
		return nil, err
	}
	return ConvertProjectUserModel2Base(&projectUser, user), nil
}

func (p *projectServiceImpl) ListTerraformProviders(ctx context.Context, _ string) ([]*apisv1.TerraformProvider, error) {
	l := &terraformapi.ProviderList{}
	listCtx := apiutils.WithProject(ctx, "")
	if err := p.K8sClient.List(listCtx, l, client.InNamespace(types.ProviderNamespace)); err != nil {
		if meta.IsNoMatchError(err) {
			return []*apisv1.TerraformProvider{}, nil
		}
		return nil, err
	}
	var res []*apisv1.TerraformProvider
	for _, provider := range l.Items {
		res = append(res, &apisv1.TerraformProvider{
			Name:       provider.Name,
			Region:     provider.Spec.Region,
			Provider:   provider.Spec.Provider,
			CreateTime: provider.CreationTimestamp.Time,
		})
	}
	return res, nil
}

// ConvertProjectModel2Base convert project model to base struct
func ConvertProjectModel2Base(project *model.Project, owner *model.User) *apisv1.ProjectBase {
	base := &apisv1.ProjectBase{
		Name:        project.Name,
		Description: project.Description,
		Alias:       project.Alias,
		CreateTime:  project.CreateTime,
		UpdateTime:  project.UpdateTime,
		Owner:       apisv1.NameAlias{Name: project.Owner},
		Namespace:   project.GetNamespace(),
	}
	if owner != nil && owner.Name == project.Owner {
		base.Owner = apisv1.NameAlias{Name: owner.Name, Alias: owner.Alias}
	}
	return base
}

// ConvertProjectUserModel2Base convert project user model to base struct
func ConvertProjectUserModel2Base(user *model.ProjectUser, userModel *model.User) *apisv1.ProjectUserBase {
	base := &apisv1.ProjectUserBase{
		UserName:   user.Username,
		UserRoles:  user.UserRoles,
		CreateTime: user.CreateTime,
		UpdateTime: user.UpdateTime,
	}
	if userModel != nil {
		base.UserAlias = userModel.Alias
	}
	return base
}

// NewTestProjectService create the project service instance for testing
func NewTestProjectService(ds datastore.DataStore, c client.Client) ProjectService {
	targetService := &targetServiceImpl{K8sClient: c, Store: ds}
	envService := &envServiceImpl{KubeClient: c, Store: ds}
	rbacService := &rbacServiceImpl{Store: ds}
	userService := &userServiceImpl{Store: ds, RbacService: rbacService, SysService: systemInfoServiceImpl{Store: ds}, EnvService: envService, TargetService: targetService}
	projectService := &projectServiceImpl{
		K8sClient:     c,
		Store:         ds,
		RbacService:   rbacService,
		TargetService: targetService,
		UserService:   userService,
		EnvService:    envService,
	}
	userService.ProjectService = projectService
	envService.ProjectService = projectService
	return projectService
}
