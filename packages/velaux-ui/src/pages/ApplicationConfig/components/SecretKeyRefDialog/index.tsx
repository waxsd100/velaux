import { Button, Checkbox, Dialog, Input, Message, Select, Switch } from '@alifd/next';
import React, { useEffect, useMemo, useState } from 'react';
import { AiOutlineKey, AiOutlineLock, AiOutlineWarning } from 'react-icons/ai';

import type { EnvSecretItem } from '../../../../api/env';
import { upsertEnvSecret } from '../../../../api/env';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { locale } from '../../../../utils/locale';
import type { EnvVarEntry } from '../../../../utils/serviceAutofill';

import './index.less';

type Props = {
  visible: boolean;
  appName?: string;
  devEnvName?: string;
  envSecrets: EnvSecretItem[];
  onClose: () => void;
  onSecretSaved?: () => void;
  onApply: (result: { env: EnvVarEntry[]; overwrite: boolean; secretName: string }) => void;
};

type ParsedCustomItem = {
  envName: string;
  secretKey: string;
  secretValue?: string;
};

const K8S_SECRET_NAME_RE = /^[a-z0-9](?:[-a-z0-9.]*[a-z0-9])?$/;
const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SECRET_KEY_RE = /^[A-Za-z0-9._-]+$/;

const CUSTOM_PLACEHOLDER = [
  '# キー名のみ（改行・カンマ区切り、または ENV名:Secretキー）:',
  'BOT_TOKEN',
  'PGPASSWORD:POSTGRES_PASSWORD',
  '',
  '# または KEY=VALUE（.env 形式）を貼ると Secret への値保存と secretKeyRef 設定を同時に行えます:',
  'DISCORD_CLIENT_SECRET=your-secret-value',
].join('\n');

function unquoteEnvVal(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseSecretKeyRefInput(rawText: string): {
  items: ParsedCustomItem[];
  errors: string[];
} {
  const items: ParsedCustomItem[] = [];
  const errors: string[] = [];
  const seenEnv = new Map<string, number>();

  const lines = (rawText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIdx = withoutExport.indexOf('=');

    // Case 1: KEY=VALUE (.env line)
    if (eqIdx > 0) {
      const keyPart = withoutExport.slice(0, eqIdx).trim();
      const valPart = unquoteEnvVal(withoutExport.slice(eqIdx + 1));
      if (!ENV_NAME_RE.test(keyPart) || !SECRET_KEY_RE.test(keyPart)) {
        errors.push(`${keyPart}: invalid variable/key name`);
        continue;
      }
      const item: ParsedCustomItem = {
        envName: keyPart,
        secretKey: keyPart,
        secretValue: valPart,
      };
      const prevIdx = seenEnv.get(keyPart);
      if (prevIdx !== undefined) {
        items[prevIdx] = item;
      } else {
        seenEnv.set(keyPart, items.length);
        items.push(item);
      }
      continue;
    }

    // Case 2: Comma/whitespace separated tokens (`KEY` or `ENV_NAME:SECRET_KEY`)
    const tokens = withoutExport
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    for (const token of tokens) {
      const colonIdx = token.indexOf(':');
      const envName = colonIdx > 0 ? token.slice(0, colonIdx).trim() : token;
      const secretKey = colonIdx > 0 ? token.slice(colonIdx + 1).trim() : token;
      if (!ENV_NAME_RE.test(envName)) {
        errors.push(`${token}: invalid env var name "${envName}"`);
        continue;
      }
      if (!SECRET_KEY_RE.test(secretKey)) {
        errors.push(`${token}: invalid Secret key "${secretKey}"`);
        continue;
      }
      const item: ParsedCustomItem = { envName, secretKey };
      const prevIdx = seenEnv.get(envName);
      if (prevIdx !== undefined) {
        items[prevIdx] = item;
      } else {
        seenEnv.set(envName, items.length);
        items.push(item);
      }
    }
  }

  return { items, errors };
}

const SecretKeyRefDialog: React.FC<Props> = ({
  visible,
  appName,
  devEnvName,
  envSecrets,
  onClose,
  onSecretSaved,
  onApply,
}) => {
  const defaultSecretName = useMemo(() => {
    if (envSecrets.length > 0) {
      return envSecrets[0].name;
    }
    return appName ? `${appName}-secret` : 'app-secret';
  }, [envSecrets, appName]);

  const [secretName, setSecretName] = useState<string>(defaultSecretName);
  const [mode, setMode] = useState<'existing' | 'custom'>('existing');
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [envNameOverrides, setEnvNameOverrides] = useState<Record<string, string>>({});
  const [customText, setCustomText] = useState<string>('');
  const [saveValuesToSecret, setSaveValuesToSecret] = useState<boolean>(true);
  const [overwrite, setOverwrite] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const matchedExistingSecret = useMemo(
    () => envSecrets.find((s) => s.name === secretName.trim()),
    [envSecrets, secretName]
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    const initName = envSecrets[0]?.name || (appName ? `${appName}-secret` : 'app-secret');
    setSecretName(initName);
    const firstSecret = envSecrets.find((s) => s.name === initName);
    if (firstSecret && firstSecret.keys.length > 0) {
      setMode('existing');
      const checked: Record<string, boolean> = {};
      for (const k of firstSecret.keys) {
        checked[k] = true;
      }
      setSelectedKeys(checked);
    } else {
      setMode('custom');
      setSelectedKeys({});
    }
    setEnvNameOverrides({});
    setCustomText('');
    setSaveValuesToSecret(true);
    setOverwrite(true);
    setSubmitting(false);
  }, [visible, envSecrets, appName]);

  const handleSecretNameChange = (val: any) => {
    const next = val === undefined || val === null ? '' : String(val);
    setSecretName(next);
    const found = envSecrets.find((s) => s.name === next.trim());
    if (found && found.keys.length > 0) {
      const checked: Record<string, boolean> = {};
      for (const k of found.keys) {
        checked[k] = true;
      }
      setSelectedKeys(checked);
      setMode('existing');
    } else {
      setSelectedKeys({});
      setMode('custom');
    }
  };

  const trimmedSecretName = secretName.trim();
  const isSecretNameValid = K8S_SECRET_NAME_RE.test(trimmedSecretName);

  const parsedCustom = useMemo(() => parseSecretKeyRefInput(customText), [customText]);

  const secretValuesMap = useMemo(() => {
    const data: Record<string, string> = {};
    for (const item of parsedCustom.items) {
      if (item.secretValue !== undefined) {
        data[item.secretKey] = item.secretValue;
      }
    }
    return data;
  }, [parsedCustom.items]);

  const hasSecretValues = Object.keys(secretValuesMap).length > 0;

  const previewEntries = useMemo((): { entries: EnvVarEntry[]; errors: string[] } => {
    if (!trimmedSecretName) {
      return { entries: [], errors: [] };
    }
    if (!isSecretNameValid) {
      return {
        entries: [],
        errors: [i18n.t('Secret name must use lowercase letters, numbers, and hyphens').toString()],
      };
    }

    if (mode === 'existing' && matchedExistingSecret) {
      const entries: EnvVarEntry[] = [];
      const errors: string[] = [];
      for (const key of matchedExistingSecret.keys) {
        if (!selectedKeys[key]) {
          continue;
        }
        const targetEnvName = (envNameOverrides[key] ?? key).trim();
        if (!ENV_NAME_RE.test(targetEnvName)) {
          errors.push(`${key}: invalid env var name "${targetEnvName}"`);
          continue;
        }
        entries.push({
          name: targetEnvName,
          valueFrom: {
            secretKeyRef: {
              name: trimmedSecretName,
              key,
            },
          },
        });
      }
      return { entries, errors };
    }

    const entries: EnvVarEntry[] = parsedCustom.items.map((item) => ({
      name: item.envName,
      valueFrom: {
        secretKeyRef: {
          name: trimmedSecretName,
          key: item.secretKey,
        },
      },
    }));
    return { entries, errors: parsedCustom.errors };
  }, [trimmedSecretName, isSecretNameValid, mode, matchedExistingSecret, selectedKeys, envNameOverrides, parsedCustom]);

  const secretDataSource = useMemo(() => {
    const list: Array<{ label: string; value: string }> = envSecrets.map((s) => ({
      label: `${s.name} (${s.keys.length})`,
      value: s.name,
    }));
    if (appName) {
      const candidate = `${appName}-secret`;
      if (!envSecrets.some((s) => s.name === candidate)) {
        list.push({
          label: `${candidate} (${i18n.t('New Secret').toString()})`,
          value: candidate,
        });
      }
    }
    return list;
  }, [envSecrets, appName]);

  const handleSubmit = async () => {
    if (previewEntries.entries.length === 0 || previewEntries.errors.length > 0 || !isSecretNameValid) {
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'custom' && hasSecretValues && saveValuesToSecret && devEnvName) {
        const keepKeys = (matchedExistingSecret?.keys || []).filter((k) => !(k in secretValuesMap));
        await upsertEnvSecret(devEnvName, trimmedSecretName, {
          data: secretValuesMap,
          keepKeys,
        });
        Message.success(`${i18n.t('Secret saved').toString()}: ${trimmedSecretName}`);
        onSecretSaved?.();
      }
      onApply({
        env: previewEntries.entries,
        overwrite,
        secretName: trimmedSecretName,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit =
    isSecretNameValid && previewEntries.entries.length > 0 && previewEntries.errors.length === 0 && !submitting;

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Quick Add secretKeyRef Environment Variables').toString()}
      onOk={handleSubmit}
      onCancel={onClose}
      onClose={onClose}
      okProps={{
        loading: submitting,
        disabled: !canSubmit,
        children:
          previewEntries.entries.length > 0
            ? `${i18n.t('Add secretKeyRef').toString()} (${previewEntries.entries.length})`
            : i18n.t('Add secretKeyRef').toString(),
      }}
      locale={locale().Dialog}
      style={{ width: 720 }}
      className="secret-key-ref-dialog"
    >
      <div className="skr-body">
        <div className="skr-intro">
          <AiOutlineKey className="skr-intro-icon" />
          <span>
            <Translation>
              Select an existing Secret or enter a Secret name and keys to add Kubernetes secretKeyRef environment
              variables in one step.
            </Translation>
          </span>
        </div>

        {/* Step 1: Secret Name */}
        <div className="skr-section">
          <div className="skr-label">
            <Translation>Secret Name</Translation>
          </div>
          <Select.AutoComplete
            locale={locale().Select}
            value={secretName}
            onChange={handleSecretNameChange}
            dataSource={secretDataSource}
            filterLocal
            hasClear
            fillProps="value"
            style={{ width: '100%' }}
            placeholder={i18n.t('Please select or input a secret name').toString()}
          />
        </div>

        {/* Mode Switcher */}
        <div className="skr-mode-tabs">
          {matchedExistingSecret && matchedExistingSecret.keys.length > 0 && (
            <button
              type="button"
              className={`skr-mode-tab ${mode === 'existing' ? 'active' : ''}`}
              onClick={() => setMode('existing')}
            >
              <Translation>Select from Existing Keys</Translation> ({matchedExistingSecret.keys.length})
            </button>
          )}
          <button
            type="button"
            className={`skr-mode-tab ${mode === 'custom' ? 'active' : ''}`}
            onClick={() => setMode('custom')}
          >
            <Translation>Enter Keys / Paste .env</Translation>
          </button>
        </div>

        {/* Mode A: Existing Secret Keys Checklist */}
        {mode === 'existing' && matchedExistingSecret && (
          <div className="skr-existing-box">
            <div className="skr-existing-head">
              <span className="skr-existing-hint">
                <Translation>Check keys to inject and optionally customize the container env var name</Translation>
              </span>
              <div className="skr-existing-actions">
                <Button
                  size="small"
                  text
                  onClick={() => {
                    const all: Record<string, boolean> = {};
                    for (const k of matchedExistingSecret.keys) {
                      all[k] = true;
                    }
                    setSelectedKeys(all);
                  }}
                >
                  <Translation>Select All</Translation>
                </Button>
                <Button size="small" text onClick={() => setSelectedKeys({})}>
                  <Translation>Clear</Translation>
                </Button>
              </div>
            </div>
            <div className="skr-key-list">
              {matchedExistingSecret.keys.map((key) => {
                const checked = Boolean(selectedKeys[key]);
                const envVal = envNameOverrides[key] ?? key;
                return (
                  <div key={key} className={`skr-key-row ${checked ? 'is-checked' : ''}`}>
                    <Checkbox
                      checked={checked}
                      onChange={(v) => setSelectedKeys((prev) => ({ ...prev, [key]: Boolean(v) }))}
                    >
                      <code className="skr-secret-key">{key}</code>
                    </Checkbox>
                    <span className="skr-arrow">→</span>
                    <Input
                      size="small"
                      disabled={!checked}
                      value={envVal}
                      addonTextBefore="ENV"
                      onChange={(v) => setEnvNameOverrides((prev) => ({ ...prev, [key]: v }))}
                      style={{ width: 260 }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Mode B: Custom Keys or .env */}
        {mode === 'custom' && (
          <div className="skr-custom-box">
            <Input.TextArea
              value={customText}
              onChange={(v) => setCustomText(v)}
              placeholder={CUSTOM_PLACEHOLDER}
              rows={6}
              className="skr-textarea"
              style={{ width: '100%' }}
            />
            {hasSecretValues && devEnvName && (
              <div className="skr-save-secret-bar">
                <label className="skr-switch-item">
                  <Switch size="small" checked={saveValuesToSecret} onChange={(v) => setSaveValuesToSecret(v)} />
                  <span>
                    <Translation>Also create/update Secret in Dev environment</Translation> (<code>{devEnvName}</code> /{' '}
                    <code>{trimmedSecretName}</code>)
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* Validation Errors */}
        {previewEntries.errors.length > 0 && (
          <div className="skr-error-box">
            <AiOutlineWarning className="skr-error-icon" />
            <div>
              {previewEntries.errors.map((err, idx) => (
                <div key={idx}>{err}</div>
              ))}
            </div>
          </div>
        )}

        {/* Preview */}
        {previewEntries.entries.length > 0 && (
          <div className="skr-preview">
            <div className="skr-label">
              <Translation>Preview</Translation> ({previewEntries.entries.length})
            </div>
            <div className="skr-preview-list">
              {previewEntries.entries.map((entry) => {
                const ref = entry.valueFrom?.secretKeyRef;
                return (
                  <div key={entry.name} className="skr-preview-row">
                    <code className="skr-preview-env">{entry.name}</code>
                    <span className="skr-arrow">→</span>
                    <span className="skr-preview-badge">
                      <AiOutlineLock />
                      <span>
                        secretKeyRef: <code>{ref?.name}</code> / <code>{ref?.key}</code>
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Option */}
        <div className="skr-options">
          <label className="skr-switch-item">
            <Switch size="small" checked={overwrite} onChange={(v) => setOverwrite(v)} />
            <span>
              <Translation>Overwrite existing env vars with the same name</Translation>
            </span>
          </label>
        </div>
      </div>
    </Dialog>
  );
};

export default SecretKeyRefDialog;
