import { Button, Dialog, Input, Message, Table, Tag } from '@alifd/next';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiOutlineDelete,
  AiOutlineEdit,
  AiOutlineEye,
  AiOutlineEyeInvisible,
  AiOutlinePlus,
} from 'react-icons/ai';
import { HiOutlineRefresh } from 'react-icons/hi';

import { deleteEnvSecret, listEnvSecrets, upsertEnvSecret } from '../../api/env';
import type { EnvSecretItem } from '../../api/env';
import i18n from '../../i18n';
import { momentDate } from '../../utils/common';
import { parseDotEnv } from '../../utils/dotenv';
import { locale } from '../../utils/locale';
import { RowAction } from '../RowAction';
import { Translation } from '../Translation';

import './index.less';

type Props = {
  envName: string;
  readOnly?: boolean;
};

type SecretRow = {
  id: number;
  key: string;
  value: string;
  existing: boolean;
  revealed: boolean;
};

const SECRET_NAME_RE = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;
const SECRET_KEY_RE = /^[-._a-zA-Z0-9]+$/;

const EnvSecretsPanel: React.FC<Props> = ({ envName, readOnly }) => {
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

  const openCreate = () => {
    setIsEdit(false);
    setSecretName('');
    nextRowIdRef.current = 2;
    setRows([{ id: 1, key: '', value: '', existing: false, revealed: false }]);
    setShowDotEnv(false);
    setDotEnvText('');
    setDialogVisible(true);
  };

  const openEdit = (item: EnvSecretItem) => {
    setIsEdit(true);
    setSecretName(item.name);
    const initialRows: SecretRow[] = (item.keys || []).map((k, idx) => ({
      id: idx + 1,
      key: k,
      value: '',
      existing: true,
      revealed: false,
    }));
    if (initialRows.length === 0) {
      initialRows.push({ id: 1, key: '', value: '', existing: false, revealed: false });
    }
    nextRowIdRef.current = initialRows.length + 1;
    setRows(initialRows);
    setShowDotEnv(false);
    setDotEnvText('');
    setDialogVisible(true);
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

  return (
    <div className="env-secrets-panel">
      <div className="env-secrets-toolbar">
        <div className="env-secrets-meta">
          <span>
            <Translation>Namespace</Translation>:
          </span>
          <span className="env-secrets-ns-badge">{namespace || envName}</span>
          <span>
            <Translation>Secret values are write-only and hidden after saving. Click a key to copy secretKeyRef YAML.</Translation>
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button onClick={load} loading={loading}>
            <HiOutlineRefresh />
          </Button>
          {canModify && (
            <Button type="primary" onClick={openCreate}>
              <Translation>New Secret</Translation>
            </Button>
          )}
        </div>
      </div>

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
          dataSource={secrets}
          loading={loading}
          primaryKey="name"
        >
          <Table.Column
            title={<Translation>Name</Translation>}
            dataIndex="name"
            width="240px"
            cell={(v: string) => <code>{v}</code>}
          />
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
        style={{ width: 680 }}
        className="env-secret-dialog"
      >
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
            placeholder="robopolice-bot-secret"
            style={{ width: '100%' }}
          />
        </div>

        <div className="env-secret-section">
          <div className="env-secret-label">
            <span>
              <Translation>Key-Value Pairs</Translation>
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button size="small" onClick={() => setShowDotEnv((s) => !s)}>
                <Translation>Import from .env</Translation>
              </Button>
              <Button size="small" type="secondary" onClick={addRow}>
                <AiOutlinePlus style={{ marginRight: 4 }} />
                <Translation>Add Key</Translation>
              </Button>
            </div>
          </div>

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
