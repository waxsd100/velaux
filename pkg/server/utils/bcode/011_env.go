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

package bcode

// ErrEnvAlreadyExists Env name is existed
var ErrEnvAlreadyExists = NewBcode(400, 11001, "env name already exists")

// ErrEnvNotExisted means env is not existed
var ErrEnvNotExisted = NewBcode(404, 11002, "env is not existed")

// ErrEnvNamespaceFail env binds namespace failure
var ErrEnvNamespaceFail = NewBcode(400, 11003, "env bind namespace failure")

// ErrEnvNamespaceAlreadyBound indicates the namespace already belongs to other env
var ErrEnvNamespaceAlreadyBound = NewBcode(400, 11004, "the namespace specified already belongs to other env")

// ErrDeleteEnvButAppExist reports an error when delete an Env but still has apps inside
var ErrDeleteEnvButAppExist = NewBcode(400, 11005, "env can't be deleted as app existed inside")

// ErrEnvTargetConflict in one project, one target can only belong to one env
var ErrEnvTargetConflict = NewBcode(400, 11006, "in one project, one target can only belong to one env.")

// ErrEnvTargetNotAllowDelete means can not remove existing targets from this environment, because there are applications deployed.
var ErrEnvTargetNotAllowDelete = NewBcode(400, 11007, "target can not be deleted, because there are applications deployed.")

// ErrEnvSecretInvalidName indicates the secret name is not a valid DNS-1123 subdomain.
var ErrEnvSecretInvalidName = NewBcode(400, 11008, "invalid secret name: must be a lowercase DNS-1123 subdomain")

// ErrEnvSecretInvalidData indicates the secret has no keys or an invalid key name.
var ErrEnvSecretInvalidData = NewBcode(400, 11009, "invalid secret data: at least one valid key is required")

// ErrEnvSecretReadOnly indicates the environment's namespace is not a writable Dev namespace or the secret is not Opaque.
var ErrEnvSecretReadOnly = NewBcode(403, 11010, "secrets can only be managed in writable Dev namespaces")

// ErrEnvResourceActionReadOnly indicates mutating resource actions are forbidden outside writable Dev namespaces.
var ErrEnvResourceActionReadOnly = NewBcode(403, 11011, "resource actions are only allowed in writable Dev namespaces")

// ErrEnvResourceActionInvalid indicates an unsupported kind, action, resource name, or replica count.
var ErrEnvResourceActionInvalid = NewBcode(400, 11012, "invalid resource action request")

// ErrEnvResourceNotFound indicates the target Kubernetes resource was not found in the environment's namespace.
var ErrEnvResourceNotFound = NewBcode(404, 11013, "target resource not found in environment namespace")

// ErrDevNamespaceProtected indicates the namespace is protected, promoted, or outside writable Dev namespaces.
var ErrDevNamespaceProtected = NewBcode(403, 11014, "only unpromoted writable Dev namespaces can be deleted")

// ErrDevNamespaceInUse indicates the namespace is still referenced by an environment, target, or deployed application.
var ErrDevNamespaceInUse = NewBcode(400, 11015, "namespace cannot be deleted while still referenced by an environment, target, or deployed application")

// ErrEnvTargetNotInProject means a target belongs to a different project from the env
var ErrEnvTargetNotInProject = NewBcode(400, 11016, "the target belongs to a different project from the env")
