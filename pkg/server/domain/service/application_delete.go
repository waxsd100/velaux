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
	"fmt"
	"time"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/klog/v2"

	"github.com/oam-dev/kubevela/apis/core.oam.dev/v1beta1"
	pkgUtils "github.com/oam-dev/kubevela/pkg/utils"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/domain/repository"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

const (
	forceDeleteWaitTimeout  = 5 * time.Second
	forceDeletePollInterval = 100 * time.Millisecond
)

func (c *applicationServiceImpl) allCRsTerminatingInWritableDev(ctx context.Context, app *model.Application, crs []v1beta1.Application) bool {
	if app == nil || app.IsReadOnly() || c.KubeClient == nil {
		return false
	}
	for i := range crs {
		if crs[i].DeletionTimestamp == nil {
			return false
		}
		var ns corev1.Namespace
		if err := c.KubeClient.Get(ctx, types.NamespacedName{Name: crs[i].Namespace}, &ns); err != nil || !isWritableDevNamespace(&ns) {
			return false
		}
	}
	return true
}

// ForceDeleteApplication recycles all deployed Application CRs in writable Dev namespaces
// and removes all VelaUX datastore records for the application in one operation.
// It refuses read-only applications and any application deployed outside writable Dev namespaces.
func (c *applicationServiceImpl) ForceDeleteApplication(ctx context.Context, app *model.Application) error {
	if app == nil || app.IsReadOnly() {
		return bcode.ErrApplicationRefusedDelete
	}
	if err := requireAuthorizedProject(ctx, app.Project); err != nil {
		return err
	}
	crs, err := c.GetApplicationCR(ctx, app)
	if err != nil {
		return err
	}
	if len(crs) > 0 {
		for i := range crs {
			var ns corev1.Namespace
			if err := c.KubeClient.Get(ctx, types.NamespacedName{Name: crs[i].Namespace}, &ns); err != nil {
				if apierrors.IsNotFound(err) {
					return bcode.ErrEnvResourceActionReadOnly
				}
				return err
			}
			if !isWritableDevNamespace(&ns) {
				return bcode.ErrEnvResourceActionReadOnly
			}
		}
		for i := range crs {
			if err := c.KubeClient.Delete(ctx, &crs[i]); err != nil && !apierrors.IsNotFound(err) {
				return err
			}
		}
		deadline := time.Now().Add(forceDeleteWaitTimeout)
		for {
			remaining, err := c.GetApplicationCR(ctx, app)
			if err != nil {
				return err
			}
			if len(remaining) == 0 {
				break
			}
			if time.Now().After(deadline) {
				for i := range remaining {
					if remaining[i].DeletionTimestamp == nil {
						return bcode.ErrApplicationRefusedDelete
					}
				}
				break
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(forceDeletePollInterval):
			}
		}
	}
	return c.deleteApplicationStoreRecords(ctx, app)
}

func hasComponentInSpec(app *v1beta1.Application, compName string) bool {
	if app == nil {
		return false
	}
	for i := range app.Spec.Components {
		if app.Spec.Components[i].Name == compName {
			return true
		}
	}
	return false
}

func (c *applicationServiceImpl) pruneDeletedComponentDependsOn(ctx context.Context, app *model.Application, deletedCompName string) {
	list, err := c.Store.List(ctx, &model.ApplicationComponent{AppPrimaryKey: app.PrimaryKey()}, &datastore.ListOptions{})
	if err != nil {
		klog.Warningf("list components while pruning dependsOn for %s/%s: %v", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(deletedCompName), err)
		return
	}
	for _, entity := range list {
		comp, ok := entity.(*model.ApplicationComponent)
		if !ok || len(comp.DependsOn) == 0 {
			continue
		}
		filtered := make([]string, 0, len(comp.DependsOn))
		changed := false
		for _, dep := range comp.DependsOn {
			if dep == deletedCompName {
				changed = true
				continue
			}
			filtered = append(filtered, dep)
		}
		if changed {
			comp.DependsOn = filtered
			if putErr := c.Store.Put(ctx, comp); putErr != nil {
				klog.Warningf("prune dependsOn %s from component %s/%s: %v", pkgUtils.Sanitize(deletedCompName), pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(comp.Name), putErr)
			}
		}
	}
}

// syncDevClusterOnComponentDelete synchronizes writable Dev cluster deployments in real time
// when a component is deleted in VelaUX:
//   - When the last component is deleted (remaining == 0), it recycles the Dev Application CR
//     so Kubernetes deletes all Pods/Services/PVCs immediately and prevents the 0-component deadlock.
//   - When other components remain (remaining > 0) and the deleted component is currently deployed
//     in a writable Dev namespace, it triggers an automatic force re-deploy so KubeVela's ResourceTracker
//     garbage-collects the deleted component's Pods/Services immediately.
func (c *applicationServiceImpl) syncDevClusterOnComponentDelete(ctx context.Context, app *model.Application, deletedCompName string) {
	if app == nil || app.IsReadOnly() || c.Store == nil || c.KubeClient == nil || c.EnvBindingService == nil {
		return
	}
	c.pruneDeletedComponentDependsOn(ctx, app, deletedCompName)

	remaining, err := c.Store.Count(ctx, &model.ApplicationComponent{AppPrimaryKey: app.PrimaryKey()}, nil)
	if err != nil {
		klog.Warningf("count remaining components for app %s after deleting %s: %v", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(deletedCompName), err)
		return
	}

	envBindings, err := c.EnvBindingService.GetEnvBindings(ctx, app)
	if err != nil {
		klog.Warningf("list envbindings for app %s after deleting component %s: %v", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(deletedCompName), err)
		return
	}

	for _, eb := range envBindings {
		c.syncDevEnvBindingOnComponentDelete(ctx, app, eb, deletedCompName, remaining)
	}
}

func (c *applicationServiceImpl) syncDevEnvBindingOnComponentDelete(ctx context.Context, app *model.Application, eb *apisv1.EnvBindingBase, deletedCompName string, remaining int64) {
	if eb == nil || eb.AppDeployNamespace == "" {
		return
	}
	var ns corev1.Namespace
	if err := c.KubeClient.Get(ctx, types.NamespacedName{Name: eb.AppDeployNamespace}, &ns); err != nil || !isWritableDevNamespace(&ns) {
		return
	}
	deployName := eb.AppDeployName
	if deployName == "" {
		deployName = app.Name
	}
	var devApp v1beta1.Application
	if err := c.KubeClient.Get(ctx, types.NamespacedName{Namespace: eb.AppDeployNamespace, Name: deployName}, &devApp); err != nil || devApp.DeletionTimestamp != nil {
		return
	}

	if remaining == 0 {
		recycleErr := c.EnvBindingService.ApplicationEnvRecycle(ctx, app, &model.EnvBinding{
			AppPrimaryKey: app.PrimaryKey(),
			Name:          eb.Name,
			AppDeployName: deployName,
		})
		if recycleErr != nil {
			klog.Warningf("auto-recycle app %s in dev env %s after deleting last component %s failed: %v", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(eb.Name), pkgUtils.Sanitize(deletedCompName), recycleErr)
		} else {
			klog.Infof("auto-recycled app %s from dev env %s after deleting last component %s", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(eb.Name), pkgUtils.Sanitize(deletedCompName))
		}
		return
	}

	if !hasComponentInSpec(&devApp, deletedCompName) || c.Apply == nil || c.WorkflowService == nil || c.EnvService == nil {
		return
	}
	wfName := repository.ConvertWorkflowName(eb.Name)
	if wf, wfErr := repository.GetWorkflowByEnv(ctx, c.Store, app, eb.Name); wfErr == nil && wf != nil && wf.Name != "" {
		wfName = wf.Name
	}
	if _, deployErr := c.Deploy(ctx, app, apisv1.ApplicationDeployRequest{
		WorkflowName: wfName,
		TriggerType:  "web",
		Force:        true,
		Note:         fmt.Sprintf("auto-sync after deleting component %s", deletedCompName),
	}); deployErr != nil {
		klog.Warningf("auto-redeploy app %s in dev env %s after deleting component %s failed: %v", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(eb.Name), pkgUtils.Sanitize(deletedCompName), deployErr)
	} else {
		klog.Infof("auto-redeployed app %s in dev env %s after deleting component %s", pkgUtils.Sanitize(app.Name), pkgUtils.Sanitize(eb.Name), pkgUtils.Sanitize(deletedCompName))
	}
}
