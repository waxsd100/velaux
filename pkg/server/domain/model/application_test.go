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

package model

import (
	"testing"

	"github.com/oam-dev/kubevela/apis/types"
	"github.com/stretchr/testify/assert"
)

func TestApplication_IsReadOnly(t *testing.T) {
	tests := []struct {
		name           string
		app            *Application
		wantReadOnly   bool
		wantGitOpsOnly bool
	}{
		{
			name:           "nil application",
			app:            nil,
			wantReadOnly:   false,
			wantGitOpsOnly: false,
		},
		{
			name: "VelaUX-managed Dev application",
			app: &Application{
				Name:    "robopolice",
				Project: "develop",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromUX,
				},
			},
			wantReadOnly:   false,
			wantGitOpsOnly: false,
		},
		{
			name: "CR-synced Dev application remains writable",
			app: &Application{
				Name:    "robopolice",
				Project: "develop",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromCR,
					LabelSyncNamespace:       "dev-robopolice",
				},
			},
			wantReadOnly:   false,
			wantGitOpsOnly: false,
		},
		{
			name: "Addon (FromInner) application is read-only",
			app: &Application{
				Name:    "addon-velaux",
				Project: "default",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromInner,
					LabelSyncNamespace:       "vela-system",
				},
			},
			wantReadOnly:   true,
			wantGitOpsOnly: false,
		},
		{
			name: "Production project CR-synced application is GitOps read-only",
			app: &Application{
				Name:    "robopolice-prod-robopolice",
				Alias:   "robopolice",
				Project: "production",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromCR,
					LabelSyncNamespace:       "prod-robopolice",
				},
			},
			wantReadOnly:   true,
			wantGitOpsOnly: true,
		},
		{
			name: "CR-synced prod-* namespace in default project is GitOps read-only",
			app: &Application{
				Name:    "robopolice-prod-robopolice",
				Project: "default",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromCR,
					LabelSyncNamespace:       "prod-robopolice",
				},
			},
			wantReadOnly:   true,
			wantGitOpsOnly: true,
		},
		{
			name: "CR-synced prod namespace in default project is GitOps read-only",
			app: &Application{
				Name:    "legacy-prod",
				Project: "default",
				Labels: map[string]string{
					types.LabelSourceOfTruth: types.FromCR,
					LabelSyncNamespace:       "prod",
				},
			},
			wantReadOnly:   true,
			wantGitOpsOnly: true,
		},
		{
			name: "Unlabelled application outside production project stays writable",
			app: &Application{
				Name:    "prod-app",
				Project: "robopolice",
			},
			wantReadOnly:   false,
			wantGitOpsOnly: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.wantReadOnly, tc.app.IsReadOnly())
			assert.Equal(t, tc.wantGitOpsOnly, tc.app.IsGitOpsReadOnly())
		})
	}
}
