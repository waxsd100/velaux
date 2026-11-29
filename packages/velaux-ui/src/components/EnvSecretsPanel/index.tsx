import { Button, Checkbox, Dialog, Input, Message, Table, Tag } from '@alifd/next';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AiOutlineDelete,
  AiOutlineEdit,
  AiOutlineEye,
  AiOutlineEyeInvisible,
  AiOutlineGithub,
  AiOutlinePlus,
  AiOutlineReload,
} from 'react-icons/ai';
import { HiOutlineRefresh } from 'react-icons/hi';

import { deleteEnvSecret, listEnvSecrets, upsertEnvSecret } from '../../api/env';
import type { EnvSecretItem } from '../../api/env';
import i18n from '../../i18n';
import { momentDate } from '../../utils/common';
import {
  generateSecretValue,
  parseDotEnv,
  parseDotEnvWithMeta,
  resolveGitHubEnvExampleUrls,
} from '../../utils/dotenv';
import type { DotEnvEntry } from '../../utils/dotenv';
import type { ExpectedSecretRef } from '../../utils/serviceAutofill';
import { locale } from '../../utils/locale';
import { RowAction } from '../RowAction';
import { Translation } from '../Translation';

import './index.less';

type Props = {
  envName: string;
  readOnly?: boolean;
  expectedSecrets?: ExpectedSecretRef[];
  selectedComponent?: string;
  componentLabels?: Record<string, string>;
};

type SecretRow = {
  id: number;
  key: string;
  value: string;
  existing: boolean;
  revealed: boolean;
};

type SecretPreset = {
  id: string;
  label: string;
  suffix: string;
  keys: string[];
};

const SECRET_PRESETS: SecretPreset[] = [
  { id: 'postgres', label: 'PostgreSQL', suffix: 'db-secret', keys: ['POSTGRES_PASSWORD'] },
  { id: 'mysql', label: 'MySQL / MariaDB', suffix: 'mysql-secret', keys: ['MYSQL_ROOT_PASSWORD', 'MYSQL_PASSWORD'] },
  { id: 'mongodb', label: 'MongoDB', suffix: 'mongo-secret', keys: ['MONGO_INITDB_ROOT_PASSWORD'] },
  { id: 'redis', label: 'Redis / Valkey', suffix: 'redis-secret', keys: ['REDIS_PASSWORD'] },
  { id: 'rabbitmq', label: 'RabbitMQ', suffix: 'rabbitmq-secret', keys: ['RABBITMQ_DEFAULT_PASS'] },
  { id: 'meilisearch', label: 'Meilisearch', suffix: 'meili-secret', keys: ['MEILI_MASTER_KEY'] },
  { id: 'qdrant', label: 'Qdrant', suffix: 'qdrant-secret', keys: ['QDRANT__SERVICE__API_KEY'] },
  { id: 'rustfs', label: 'RustFS (S3)', suffix: 's3-secret', keys: ['RUSTFS_SECRET_KEY'] },
];

const SECRET_NAME_RE = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;
const SECRET_KEY_RE = /^[-._a-zA-Z0-9]+$/;

function defaultSecretPrefix(envName: string, namespace: string): string {
  const base = (namespace || envName || 'app').replace(/^dev-/, '');
  return base.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'app';
}

const EnvSecretsPanel: React.FC<Props> = ({
  envName,
  readOnly,
  expectedSecrets,
  selectedComponent,
  componentLabels,
}) => {
  const [secrets, setSecrets] = useState<EnvSecretItem[]>([]);
  const [namespace, setNamespace] = useState<string>('');
  const [writable, setWritable] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const [dialogVisible, setDialogVisible] = useState<boolean>(false);
  const [isEdit, setIsEdit] = useState<boolean>(false);
  const [secretName, setSecretName] = useState<string>('');
  const [rows, setRows] = useState<SecretRow[]>([]);
  const [saving, setSaving] = useState<boolean>(false);

  const [showDotEnv, setShowDotEnv] = useState<boolean>(false);
  const [dotEnvText, setDotEnvText] = useState<string>('');

  const [showGitHub, setShowGitHub] = useState<boolean>(false);
  const [githubInput, setGithubInput] = useState<string>('');
  const [githubLoading, setGithubLoading] = useState<boolean>(false);
  const [githubEntries, setGithubEntries] = useState<DotEnvEntry[]>([]);
  const [githubSelected, setGithubSelected] = useState<Record<string, boolean>>({});

  const nextRowIdRef = useRef<number>(1);

  const load = useCallback(() => {
    if (!envName) {
      return;
    }
    setLoading(true);
    listEnvSecrets(envName)
      .then((res) => {
        if (res) {
          setSecrets(res.secrets || []);
          setNamespace(res.namespace || '');
          setWritable(Boolean(res.writable));
        }
      })
      .finally(() => setLoading(false));
  }, [envName]);

  useEffect(() => {
    load();
  }, [load]);

  const canModify = writable && !readOnly;

  const componentsBySecret = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const ref of expectedSecrets || []) {
      map.set(ref.secretName, ref.components);
    }
    return map;
  }, [expectedSecrets]);

  const filteredSecrets = useMemo(() => {
    if (!selectedComponent) {
      return secrets;
    }
    if (selectedComponent === '__unused__') {
      return secrets.filter((s) => (componentsBySecret.get(s.name)?.length || 0) === 0);
    }
    return secrets.filter((s) => componentsBySecret.get(s.name)?.includes(selectedComponent));
  }, [secrets, selectedComponent, componentsBySecret]);

  const missingRefs = useMemo(() => {
    if (!expectedSecrets || expectedSecrets.length === 0) {
      return [];
    }
    const existingByName = new Map(secrets.map((s) => [s.name, new Set(s.keys || [])]));
    const out: Array<{
      secretName: string;
      missingKeys: string[];
      existingItem?: EnvSecretItem;
      components: string[];
    }> = [];
    for (const ref of expectedSecrets) {
      if (selectedComponent) {
        if (selectedComponent === '__unused__' || !ref.components.includes(selectedComponent)) {
          continue;
        }
      }
      const existingKeys = existingByName.get(ref.secretName);
      if (!existingKeys) {
        out.push({
          secretName: ref.secretName,
          missingKeys: ref.keys,
          components: ref.components,
        });
      } else {
        const missingKeys = ref.keys.filter((k) => !existingKeys.has(k));
        if (missingKeys.length > 0) {
          out.push({
            secretName: ref.secretName,
            missingKeys,
            existingItem: secrets.find((s) => s.name === ref.secretName),
            components: ref.components,
          });
        }
      }
    }
    return out;
  }, [expectedSecrets, secrets, selectedComponent]);

  const resetImportPanels = () => {
    setShowDotEnv(false);
    setDotEnvText('');
    setShowGitHub(false);
    setGithubEntries([]);
    setGithubSelected({});
  };

  const openCreate = (prefillName = '', prefillKeys?: Array<{ key: string; value?: string }>) => {
    setIsEdit(false);
    setSecretName(prefillName);
    if (prefillKeys && prefillKeys.length > 0) {
      const initial: SecretRow[] = prefillKeys.map((entry, idx) => ({
        id: idx + 1,
        key: entry.key,
        value: entry.value || '',
        existing: false,
        revealed: false,
      }));
      nextRowIdRef.current = initial.length + 1;
      setRows(initial);
    } else {
      nextRowIdRef.current = 2;
      setRows([{ id: 1, key: '', value: '', existing: false, revealed: false }]);
    }
    resetImportPanels();
    setDialogVisible(true);
  };

  const openEdit = (item: EnvSecretItem, extraKeys: string[] = []) => {
    setIsEdit(true);
    setSecretName(item.name);
    const existingSet = new Set(item.keys || []);
    const initialRows: SecretRow[] = (item.keys || []).map((k, idx) => ({
      id: idx + 1,
      key: k,
      value: '',
      existing: true,
      revealed: false,
    }));
    let counter = initialRows.length + 1;
    for (const k of extraKeys) {
      if (!existingSet.has(k)) {
        initialRows.push({ id: counter++, key: k, value: '', existing: false, revealed: false });
      }
    }
    if (initialRows.length === 0) {
      initialRows.push({ id: counter++, key: '', value: '', existing: false, revealed: false });
    }
    nextRowIdRef.current = counter;
    setRows(initialRows);
    resetImportPanels();
    setDialogVisible(true);
  };

  const applyPreset = (preset: SecretPreset) => {
    const prefix = defaultSecretPrefix(envName, namespace);
    if (!isEdit) {
      setSecretName(`${prefix}-${preset.suffix}`);
    }
    const generatedRows: SecretRow[] = preset.keys.map((key) => ({
      id: nextRowIdRef.current++,
      key,
      value: generateSecretValue(32),
      existing: false,
      revealed: false,
    }));
    setRows(generatedRows);
    Message.success(i18n.t('Applied preset with generated random passwords').toString());
  };

  const addRow = () => {
    const id = nextRowIdRef.current++;
    setRows((prev) => [...prev, { id, key: '', value: '', existing: false, revealed: false }]);
  };

  const updateRow = (id: number, patch: Partial<SecretRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: number) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const applyDotEnv = () => {
    const parsed = parseDotEnv(dotEnvText);
    if (parsed.length === 0) {
      Message.warning(i18n.t('No KEY=VALUE entries found').toString());
      return;
    }
    setRows((prev) => {
      const next = prev.filter((r) => r.key.trim() !== '' || r.value !== '');
      for (const entry of parsed) {
        const idx = next.findIndex((r) => r.key === entry.key);
        if (idx >= 0) {
          next[idx] = { ...next[idx], value: entry.value };
        } else {
          next.push({
            id: nextRowIdRef.current++,
            key: entry.key,
            value: entry.value,
            existing: false,
            revealed: false,
          });
        }
      }
      return next;
    });
    setDotEnvText('');
    setShowDotEnv(false);
    Message.success(i18n.t('Imported entries from .env').toString());
  };

  const fetchGitHubEnvExample = async () => {
    const urls = resolveGitHubEnvExampleUrls(githubInput);
    if (urls.length === 0) {
      Message.warning(i18n.t('Enter a GitHub repo (owner/repo) or .env.example URL').toString());
      return;
    }
    setGithubLoading(true);
    try {
      let text = '';
      for (const url of urls) {
        const res = await fetch(url);
        if (res.ok) {
          text = await res.text();
          break;
        }
      }
      if (!text) {
        Message.error(i18n.t('Could not find .env.example in this GitHub repository').toString());
        return;
      }
      const entries = parseDotEnvWithMeta(text);
      if (entries.length === 0) {
        Message.warning(i18n.t('No KEY=VALUE entries found').toString());
        return;
      }
      const requiredSecrets = entries.filter((e) => e.looksSecret && !e.optional);
      const selected: Record<string, boolean> = {};
      for (const e of entries) {
        selected[e.key] = requiredSecrets.length > 0 ? e.looksSecret && !e.optional : e.looksSecret;
      }
      setGithubEntries(entries);
      setGithubSelected(selected);
    } catch (_err) {
      Message.error(i18n.t('Failed to fetch .env.example from GitHub').toString());
    } finally {
      setGithubLoading(false);
    }
  };

  const selectGitHubPreset = (mode: 'secrets' | 'all' | 'none') => {
    const next: Record<string, boolean> = {};
    for (const e of githubEntries) {
      if (mode === 'all') {
        next[e.key] = true;
      } else if (mode === 'secrets') {
        next[e.key] = e.looksSecret;
      } else {
        next[e.key] = false;
      }
    }
    setGithubSelected(next);
  };

  const applyGitHubSelection = () => {
    const chosen = githubEntries.filter((e) => githubSelected[e.key]);
    if (chosen.length === 0) {
      Message.warning(i18n.t('Select at least one key').toString());
      return;
    }
    setRows((prev) => {
      const next = prev.filter((r) => r.key.trim() !== '' || r.value !== '');
      for (const entry of chosen) {
        if (!next.some((r) => r.key === entry.key)) {
          next.push({
            id: nextRowIdRef.current++,
            key: entry.key,
            value: '',
            existing: false,
            revealed: false,
          });
        }
      }
      return next;
    });
    setShowGitHub(false);
    Message.success(i18n.t('Imported keys from .env.example').toString());
  };

  const handleSave = () => {
    const trimmedName = secretName.trim();
    if (!trimmedName || !SECRET_NAME_RE.test(trimmedName) || trimmedName.length > 253) {
      Message.error(i18n.t('Secret name must use lowercase letters, numbers, and hyphens').toString());
      return;
    }

    const data: Record<string, string> = {};
    const keepKeys: string[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      const k = row.key.trim();
      if (!k && !row.value) {
        continue;
      }
      if (!k || !SECRET_KEY_RE.test(k)) {
        Message.error(`${i18n.t('Invalid secret key').toString()}: ${k || '(empty)'}`);
        return;
      }
      if (seen.has(k)) {
        Message.error(`${i18n.t('Duplicate secret key').toString()}: ${k}`);
        return;
      }
      seen.add(k);
      if (row.existing && row.value === '') {
        keepKeys.push(k);
      } else {
        data[k] = row.value;
      }
    }

    if (Object.keys(data).length === 0 && keepKeys.length === 0) {
      Message.error(i18n.t('Add at least one key-value entry').toString());
      return;
    }

    setSaving(true);
    upsertEnvSecret(envName, trimmedName, { data, keepKeys })
      .then((res) => {
        if (res) {
          Message.success(
            i18n.t(isEdit ? 'Secret updated successfully' : 'Secret created successfully').toString()
          );
          setDialogVisible(false);
          load();
        }
      })
      .finally(() => setSaving(false));
  };

  const handleDelete = (name: string) => {
    Dialog.confirm({
      type: 'confirm',
      content: i18n.t('Are you sure you want to delete this secret?').toString(),
      onOk: () => {
        deleteEnvSecret(envName, name).then((res) => {
          if (res !== undefined) {
            Message.success(i18n.t('Secret deleted successfully').toString());
            load();
          }
        });
      },
      locale: locale().Dialog,
    });
  };

  const copySecretKeyRef = (secName: string, keyName: string) => {
    const snippet = `- name: ${keyName}\n  valueFrom:\n    secretKeyRef:\n      name: ${secName}\n      key: ${keyName}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(snippet)
        .then(() => Message.success(i18n.t('Copied secretKeyRef YAML snippet').toString()))
        .catch(() => {});
    }
  };

  const showAppScopeColumn = expectedSecrets !== undefined;

  return (
    <div className="env-secrets-panel">
      <div className="env-secrets-toolbar">
        <div className="env-secrets-meta">
          <span>
            <Translation>Namespace</Translation>:
          </span>
          <span className="env-secrets-ns-badge">{namespace || envName}</span>
          <span>
            <Translation>
              Secrets are write-only and mounted only into Pods that explicitly reference them (secretKeyRef / volume). Click a key to copy YAML.
            </Translation>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={load} loading={loading}>
            <HiOutlineRefresh />
          </Button>
          {canModify && (
            <Button type="primary" onClick={() => openCreate()}>
              <Translation>New Secret</Translation>
            </Button>
          )}
        </div>
      </div>

      {canModify && missingRefs.length > 0 && (
        <div className="env-secrets-missing-box">
          <div className="env-secrets-missing-title">
            <Translation>Secrets referenced by components in this application</Translation>
          </div>
          {missingRefs.map((ref) => (
            <div key={ref.secretName} className="env-secrets-missing-row">
              <div className="env-secrets-missing-info">
                <code>{ref.secretName}</code>
                {ref.missingKeys.length > 0 && (
                  <span style={{ color: '#475569', fontSize: 12 }}>({ref.missingKeys.join(', ')})</span>
                )}
                {ref.components.map((comp) => (
                  <Tag key={comp} size="small" color="blue">
                    {componentLabels?.[comp] || comp}
                  </Tag>
                ))}
              </div>
              <Button
                size="small"
                type="primary"
                onClick={() => {
                  if (ref.existingItem) {
                    openEdit(ref.existingItem, ref.missingKeys);
                  } else {
                    openCreate(
                      ref.secretName,
                      ref.missingKeys.map((k) => ({ key: k }))
                    );
                  }
                }}
              >
                <Translation>{ref.existingItem ? 'Fill missing keys' : 'Create with keys'}</Translation>
              </Button>
            </div>
          ))}
        </div>
      )}

      {!loading && !writable ? (
        <div className="env-secrets-readonly-notice">
          <Translation>
            Secrets in this namespace are read-only from VelaUX (managed via GitOps / Secret Manager).
          </Translation>
        </div>
      ) : (
        <Table
          locale={locale().Table}
          className="customTable"
          dataSource={filteredSecrets}
          loading={loading}
          primaryKey="name"
        >
          <Table.Column
            title={<Translation>Name</Translation>}
            dataIndex="name"
            width="240px"
            cell={(v: string) => <code>{v}</code>}
          />
          {showAppScopeColumn && (
            <Table.Column
              title={<Translation>Injected Into (Pods)</Translation>}
              width="240px"
              cell={(_v: any, _idx: number, record: EnvSecretItem) => {
                const comps = componentsBySecret.get(record.name) || [];
                if (comps.length === 0) {
                  return (
                    <span className="env-secrets-unreferenced">
                      <Translation>Not referenced in this app</Translation>
                    </span>
                  );
                }
                return (
                  <div className="env-secrets-components">
                    {comps.map((comp) => (
                      <Tag key={comp} size="small" color="blue">
                        {componentLabels?.[comp] || comp}
                      </Tag>
                    ))}
                  </div>
                );
              }}
            />
          )}
          <Table.Column
            title={<Translation>Keys</Translation>}
            dataIndex="keys"
            cell={(keys: string[], _idx: number, record: EnvSecretItem) => (
              <div className="env-secrets-keys">
                {(keys || []).map((k) => (
                  <Tag
                    key={k}
                    size="small"
                    className="env-secrets-key-tag"
                    title={i18n.t('Click to copy secretKeyRef YAML').toString()}
                    onClick={() => copySecretKeyRef(record.name, k)}
                  >
                    {k}
                  </Tag>
                ))}
              </div>
            )}
          />
          <Table.Column
            title={<Translation>Create Time</Translation>}
            dataIndex="createTime"
            width="180px"
            cell={(v: string) => (v ? momentDate(v) : '-')}
          />
          {canModify && (
            <Table.Column
              title={<Translation>Actions</Translation>}
              width="140px"
              cell={(_v: any, _idx: number, record: EnvSecretItem) => (
                <div>
                  <RowAction icon={<AiOutlineEdit />} label="Edit" onClick={() => openEdit(record)} />
                  <RowAction
                    icon={<AiOutlineDelete />}
                    label="Remove"
                    danger
                    onClick={() => handleDelete(record.name)}
                  />
                </div>
              )}
            />
          )}
        </Table>
      )}

      <Dialog
        visible={dialogVisible}
        title={i18n.t(isEdit ? 'Edit Secret' : 'New Secret').toString()}
        onOk={handleSave}
        onCancel={() => setDialogVisible(false)}
        onClose={() => setDialogVisible(false)}
        okProps={{ loading: saving }}
        locale={locale().Dialog}
        style={{ width: 740 }}
        className="env-secret-dialog"
      >
        {!isEdit && (
          <div className="env-secret-presets">
            <span>
              <Translation>Quick Presets</Translation>:
            </span>
            {SECRET_PRESETS.map((preset) => (
              <Button key={preset.id} size="small" onClick={() => applyPreset(preset)}>
                {preset.label}
              </Button>
            ))}
          </div>
        )}

        <div className="env-secret-section">
          <div className="env-secret-label">
            <span>
              <Translation>Secret Name</Translation> *
            </span>
          </div>
          <Input
            value={secretName}
            disabled={isEdit}
            onChange={(v) => setSecretName(v)}
            placeholder={`${defaultSecretPrefix(envName, namespace)}-bot-secret`}
            style={{ width: '100%' }}
          />
        </div>

        <div className="env-secret-section">
          <div className="env-secret-label">
            <span>
              <Translation>Key-Value Pairs</Translation>
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Button
                size="small"
                onClick={() => {
                  setShowGitHub((s) => !s);
                  setShowDotEnv(false);
                }}
              >
                <AiOutlineGithub style={{ marginRight: 4 }} />
                <Translation>Fetch .env.example</Translation>
              </Button>
              <Button
                size="small"
                onClick={() => {
                  setShowDotEnv((s) => !s);
                  setShowGitHub(false);
                }}
              >
                <Translation>Import from .env</Translation>
              </Button>
              <Button size="small" type="secondary" onClick={addRow}>
                <AiOutlinePlus style={{ marginRight: 4 }} />
                <Translation>Add Key</Translation>
              </Button>
            </div>
          </div>

          {showGitHub && (
            <div className="env-secret-dotenv-box">
              <div className="env-secret-gh-row">
                <Input
                  value={githubInput}
                  onChange={(v) => setGithubInput(v)}
                  placeholder="owner/repo (e.g. waxsd100/RoboPolice)"
                  style={{ flex: 1 }}
                />
                <Button size="small" type="primary" loading={githubLoading} onClick={fetchGitHubEnvExample}>
                  <Translation>Fetch Keys</Translation>
                </Button>
              </div>
              {githubEntries.length > 0 && (
                <>
                  <div className="env-secret-dotenv-actions" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button size="small" text onClick={() => selectGitHubPreset('secrets')}>
                        <Translation>Secret keys only</Translation>
                      </Button>
                      <Button size="small" text onClick={() => selectGitHubPreset('all')}>
                        <Translation>Select all</Translation>
                      </Button>
                      <Button size="small" text onClick={() => selectGitHubPreset('none')}>
                        <Translation>Clear</Translation>
                      </Button>
                    </div>
                    <Button size="small" type="primary" onClick={applyGitHubSelection}>
                      <Translation>Add Selected Keys</Translation>
                    </Button>
                  </div>
                  <div className="env-secret-gh-list">
                    {githubEntries.map((entry) => (
                      <div key={entry.key} className="env-secret-gh-item">
                        <Checkbox
                          checked={Boolean(githubSelected[entry.key])}
                          onChange={(checked) =>
                            setGithubSelected((prev) => ({ ...prev, [entry.key]: checked }))
                          }
                        >
                          <code>{entry.key}</code>
                        </Checkbox>
                        {entry.looksSecret && (
                          <Tag size="small" color="orange">
                            <Translation>Secret</Translation>
                          </Tag>
                        )}
                        {entry.optional && (
                          <Tag size="small">
                            <Translation>Optional</Translation>
                          </Tag>
                        )}
                        {entry.comment && (
                          <span className="env-secret-gh-comment" title={entry.comment}>
                            {entry.comment}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {showDotEnv && (
            <div className="env-secret-dotenv-box">
              <Input.TextArea
                rows={4}
                value={dotEnvText}
                onChange={(v) => setDotEnvText(v)}
                placeholder={'BOT_TOKEN=...\nAES_KEY=...'}
                style={{ width: '100%' }}
              />
              <div className="env-secret-dotenv-actions">
                <Button size="small" onClick={() => setShowDotEnv(false)}>
                  <Translation>Cancel</Translation>
                </Button>
                <Button size="small" type="primary" onClick={applyDotEnv}>
                  <Translation>Apply .env</Translation>
                </Button>
              </div>
            </div>
          )}

          {rows.map((row) => (
            <div key={row.id} className="env-secret-row">
              <Input
                className="env-secret-row-key"
                value={row.key}
                disabled={row.existing}
                onChange={(v) => updateRow(row.id, { key: v })}
                placeholder="KEY_NAME"
              />
              <Input
                className="env-secret-row-val"
                htmlType={row.revealed ? 'text' : 'password'}
                value={row.value}
                onChange={(v) => updateRow(row.id, { value: v })}
                placeholder={
                  row.existing
                    ? i18n.t('Leave blank to keep existing value').toString()
                    : i18n.t('Enter secret value').toString()
                }
                innerAfter={
                  <span
                    style={{ cursor: 'pointer', paddingRight: 8, display: 'inline-flex', alignItems: 'center' }}
                    onClick={() => updateRow(row.id, { revealed: !row.revealed })}
                  >
                    {row.revealed ? <AiOutlineEyeInvisible /> : <AiOutlineEye />}
                  </span>
                }
              />
              <Button
                text
                title={i18n.t('Generate random value').toString()}
                aria-label={i18n.t('Generate random value').toString()}
                onClick={() => updateRow(row.id, { value: generateSecretValue(32), revealed: true })}
              >
                <AiOutlineReload />
              </Button>
              <Button text warning onClick={() => removeRow(row.id)} aria-label="Remove key">
                <AiOutlineDelete />
              </Button>
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
};

export default EnvSecretsPanel;
