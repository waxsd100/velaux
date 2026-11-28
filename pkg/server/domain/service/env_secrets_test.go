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
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	k8stypes "k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	"github.com/oam-dev/kubevela/pkg/oam"
	common2 "github.com/oam-dev/kubevela/pkg/utils/common"

	"github.com/kubevela/velaux/pkg/server/domain/model"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore"
	"github.com/kubevela/velaux/pkg/server/infrastructure/datastore/kubeapi"
	apisv1 "github.com/kubevela/velaux/pkg/server/interfaces/api/dto/v1"
	"github.com/kubevela/velaux/pkg/server/utils/bcode"
)

func TestEnvSecretsLifecycleAndSecurity(t *testing.T) {
	ctx := context.Background()
	cli := fake.NewClientBuilder().WithScheme(common2.Scheme).WithObjects(
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "dev-robopolice",
				Labels: map[string]string{oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name: "prod-robopolice",
				Labels: map[string]string{
					oam.LabelRuntimeNamespaceUsage: oam.VelaNamespaceUsageTarget,
					labelManagedBy:                 "configmanagement.gke.io",
				},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{
				Name:   "unlabeled-ns",
				Labels: map[string]string{},
			},
		},
		&corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{Name: "tls-cert", Namespace: "dev-robopolice"},
			Type:       corev1.SecretTypeTLS,
			Data:       map[string][]byte{"tls.crt": []byte("cert")},
		},
		&corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{
				Name:        "sa-bound",
				Namespace:   "dev-robopolice",
				Annotations: map[string]string{annotationServiceAccount: "default"},
			},
			Type: corev1.SecretTypeOpaque,
			Data: map[string][]byte{"token": []byte("tok")},
		},
	).Build()

	store, err := kubeapi.New(ctx, datastore.Config{Database: "kubevela"}, cli)
	require.NoError(t, err)
	for _, e := range []datastore.Entity{
		&model.Env{Name: "dev-robopolice", Project: "develop", Namespace: "dev-robopolice"},
		&model.Env{Name: "prod-robopolice", Project: "production", Namespace: "prod-robopolice"},
		&model.Env{Name: "unlabeled", Project: "develop", Namespace: "unlabeled-ns"},
	} {
		require.NoError(t, store.Add(ctx, e))
	}
	svc := &envServiceImpl{Store: store, KubeClient: cli}

	t.Run("create, list (keys only, skips non-opaque and SA-bound), update with keepKeys, and delete in Dev", func(t *testing.T) {
		created, err := svc.UpsertEnvSecret(ctx, "dev-robopolice", "robopolice-bot-secret", apisv1.UpsertEnvSecretRequest{
			Data: map[string]string{
				"BOT_TOKEN": "tok-1",
				"AES_KEY":   "aes-1",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, "robopolice-bot-secret", created.Name)
		assert.Equal(t, []string{"AES_KEY", "BOT_TOKEN"}, created.Keys)

		listed, err := svc.ListEnvSecrets(ctx, "dev-robopolice")
		require.NoError(t, err)
		assert.True(t, listed.Writable)
		assert.Equal(t, "dev-robopolice", listed.Namespace)
		require.Len(t, listed.Secrets, 1, "TLS and SA-bound secrets must be excluded")
		assert.Equal(t, "robopolice-bot-secret", listed.Secrets[0].Name)
		assert.Equal(t, []string{"AES_KEY", "BOT_TOKEN"}, listed.Secrets[0].Keys)

		// Update: preserve AES_KEY via KeepKeys, rotate BOT_TOKEN, add GEMINI_API_KEY
		updated, err := svc.UpsertEnvSecret(ctx, "dev-robopolice", "robopolice-bot-secret", apisv1.UpsertEnvSecretRequest{
			KeepKeys: []string{"AES_KEY"},
			Data: map[string]string{
				"BOT_TOKEN":      "tok-2",
				"GEMINI_API_KEY": "gem-1",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, []string{"AES_KEY", "BOT_TOKEN", "GEMINI_API_KEY"}, updated.Keys)

		stored := &corev1.Secret{}
		require.NoError(t, cli.Get(ctx, k8stypes.NamespacedName{Namespace: "dev-robopolice", Name: "robopolice-bot-secret"}, stored))
		assert.Equal(t, "robopolice-bot-secret", stored.Labels[labelSyncAlias])
		assert.Equal(t, "aes-1", string(stored.Data["AES_KEY"]))
		assert.Equal(t, "tok-2", string(stored.Data["BOT_TOKEN"]))
		assert.Equal(t, "gem-1", string(stored.Data["GEMINI_API_KEY"]))

		require.NoError(t, svc.DeleteEnvSecret(ctx, "dev-robopolice", "robopolice-bot-secret"))
		listed, err = svc.ListEnvSecrets(ctx, "dev-robopolice")
		require.NoError(t, err)
		assert.Empty(t, listed.Secrets)
	})

	t.Run("prod and unlabeled namespaces are read-only and reject writes/deletes", func(t *testing.T) {
		for _, envName := range []string{"prod-robopolice", "unlabeled"} {
			listed, err := svc.ListEnvSecrets(ctx, envName)
			require.NoError(t, err)
			assert.False(t, listed.Writable)
			assert.Empty(t, listed.Secrets)

			_, err = svc.UpsertEnvSecret(ctx, envName, "app-secret", apisv1.UpsertEnvSecretRequest{
				Data: map[string]string{"K": "V"},
			})
			assert.ErrorIs(t, err, bcode.ErrEnvSecretReadOnly)

			err = svc.DeleteEnvSecret(ctx, envName, "app-secret")
			assert.ErrorIs(t, err, bcode.ErrEnvSecretReadOnly)
		}
	})

	t.Run("refuses to overwrite or delete TLS and SA-bound secrets", func(t *testing.T) {
		for _, name := range []string{"tls-cert", "sa-bound"} {
			_, err := svc.UpsertEnvSecret(ctx, "dev-robopolice", name, apisv1.UpsertEnvSecretRequest{
				Data: map[string]string{"K": "V"},
			})
			assert.ErrorIs(t, err, bcode.ErrEnvSecretReadOnly)

			err = svc.DeleteEnvSecret(ctx, "dev-robopolice", name)
			assert.ErrorIs(t, err, bcode.ErrEnvSecretReadOnly)
		}
	})

	t.Run("rejects invalid secret names and empty/invalid keys", func(t *testing.T) {
		_, err := svc.UpsertEnvSecret(ctx, "dev-robopolice", "INVALID_NAME", apisv1.UpsertEnvSecretRequest{
			Data: map[string]string{"K": "V"},
		})
		assert.ErrorIs(t, err, bcode.ErrEnvSecretInvalidName)

		_, err = svc.UpsertEnvSecret(ctx, "dev-robopolice", "valid-name", apisv1.UpsertEnvSecretRequest{})
		assert.ErrorIs(t, err, bcode.ErrEnvSecretInvalidData)

		_, err = svc.UpsertEnvSecret(ctx, "dev-robopolice", "valid-name", apisv1.UpsertEnvSecretRequest{
			Data: map[string]string{"bad key!": "V"},
		})
		assert.ErrorIs(t, err, bcode.ErrEnvSecretInvalidData)
	})
}
