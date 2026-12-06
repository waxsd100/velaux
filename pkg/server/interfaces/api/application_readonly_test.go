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
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/emicklei/go-restful/v3"
	"github.com/oam-dev/kubevela/apis/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	apis "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestAppWritableFilter(t *testing.T) {
	handler := &application{}

	runFilter := func(app *model.Application) (*httptest.ResponseRecorder, bool) {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/applications/"+app.Name+"/components/web/traits", nil)
		r = r.WithContext(context.WithValue(r.Context(), &apis.CtxKeyApplication, app))
		req := restful.NewRequest(r)
		rec := httptest.NewRecorder()
		res := restful.NewResponse(rec)
		res.SetRequestAccepts(restful.MIME_JSON)

		reached := false
		chain := &restful.FilterChain{
			Target: func(_ *restful.Request, _ *restful.Response) {
				reached = true
			},
		}
		handler.appWritableFilter(req, res, chain)
		return rec, reached
	}

	t.Run("rejects GitOps production application", func(t *testing.T) {
		app := &model.Application{
			Name:    "robopolice-prod-robopolice",
			Project: "production",
			Labels: map[string]string{
				types.LabelSourceOfTruth: types.FromCR,
				model.LabelSyncNamespace: "prod-robopolice",
			},
		}
		rec, reached := runFilter(app)
		assert.False(t, reached)
		assert.Equal(t, http.StatusForbidden, rec.Code)

		var got bcode.Bcode
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
		assert.Equal(t, bcode.ErrApplicationReadOnly.BusinessCode, got.BusinessCode)
	})

	t.Run("rejects FromInner addon application", func(t *testing.T) {
		app := &model.Application{
			Name:    "addon-velaux",
			Project: "default",
			Labels: map[string]string{
				types.LabelSourceOfTruth: types.FromInner,
				model.LabelSyncNamespace: "vela-system",
			},
		}
		rec, reached := runFilter(app)
		assert.False(t, reached)
		assert.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("allows writable Dev application", func(t *testing.T) {
		app := &model.Application{
			Name:    "robopolice",
			Project: "develop",
			Labels: map[string]string{
				types.LabelSourceOfTruth: types.FromCR,
				model.LabelSyncNamespace: "dev-robopolice",
			},
		}
		rec, reached := runFilter(app)
		assert.True(t, reached)
		assert.Equal(t, http.StatusOK, rec.Code)
	})
}

func TestCreateApplication_RejectsProductionProject(t *testing.T) {
	handler := &application{}
	body := `{"name":"robopolice","project":"production","component":{"name":"web","componentType":"webservice","properties":"{\"image\":\"nginx\"}"}}`
	r := httptest.NewRequest(http.MethodPost, "/api/v1/applications", strings.NewReader(body))
	r.Header.Set("Content-Type", restful.MIME_JSON)
	req := restful.NewRequest(r)
	rec := httptest.NewRecorder()
	res := restful.NewResponse(rec)
	res.SetRequestAccepts(restful.MIME_JSON)

	handler.createApplication(req, res)
	assert.Equal(t, http.StatusForbidden, rec.Code)

	var got bcode.Bcode
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &got))
	assert.Equal(t, bcode.ErrApplicationReadOnly.BusinessCode, got.BusinessCode)
}
