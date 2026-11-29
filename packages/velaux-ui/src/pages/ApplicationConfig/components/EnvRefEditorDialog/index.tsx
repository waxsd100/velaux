import { Button, Dialog, Input, Switch } from '@alifd/next';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AiOutlineInfoCircle, AiOutlineLock, AiOutlinePlus, AiOutlineWarning } from 'react-icons/ai';

import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { resolveDotEnvWithRefs } from '../../../../utils/envRefs';
import type { EnvRefCatalog, EnvRefGroup, EnvRefVariable } from '../../../../utils/envRefs';
import { locale } from '../../../../utils/locale';
import type { EnvVarEntry } from '../../../../utils/serviceAutofill';

import './index.less';

type Props = {
  visible: boolean;
  catalog: EnvRefCatalog;
  onClose: () => void;
  onApply: (result: {
    env: EnvVarEntry[];
    overwrite: boolean;
    referencedComponents: string[];
    addDependsOn: boolean;
  }) => void;
};

const PLACEHOLDER_ENV = [
  '# Railway-style ${{Service.VAR}} and ${{Secret.name.KEY}} references:',
  'REDIS_HOST="${{Redis.REDIS_HOST}}"',
  'REDIS_PORT="${{Redis.REDIS_PORT}}"',
  'REDIS_PASSWORD="${{Redis.REDIS_PASSWORD}}"',
  'PGPASSWORD="${{Postgres.POSTGRES_PASSWORD}}"',
  'BOT_TOKEN="${{Secret.app-secret.BOT_TOKEN}}"',
].join('\n');

const EnvRefEditorDialog: React.FC<Props> = ({ visible, catalog, onClose, onApply }) => {
  const [dotEnvText, setDotEnvText] = useState<string>('');
  const [overwrite, setOverwrite] = useState<boolean>(true);
  const [addDependsOn, setAddDependsOn] = useState<boolean>(true);
  const textareaHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setDotEnvText('');
    setOverwrite(true);
    setAddDependsOn(true);
  }, [visible]);

  const resolved = useMemo(() => resolveDotEnvWithRefs(dotEnvText, catalog), [dotEnvText, catalog]);

  const hasUrlWarning = useMemo(
    () => resolved.items.some((item) => item.hasUrlCredentialWarning),
    [resolved.items]
  );

  const insertVariableChip = (variable: EnvRefVariable) => {
    const textarea = textareaHostRef.current?.querySelector('textarea') as HTMLTextAreaElement | null;
    if (textarea) {
      const start = textarea.selectionStart ?? dotEnvText.length;
      const end = textarea.selectionEnd ?? dotEnvText.length;
      const lineStart = dotEnvText.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const beforeCursorOnLine = dotEnvText.slice(lineStart, start);

      // If cursor is already inside a KEY=... value expression, insert just the `${{...}}` token at cursor.
      if (beforeCursorOnLine.includes('=')) {
        const next = `${dotEnvText.slice(0, start)}${variable.token}${dotEnvText.slice(end)}`;
        setDotEnvText(next);
        window.requestAnimationFrame(() => {
          textarea.focus();
          const pos = start + variable.token.length;
          textarea.setSelectionRange(pos, pos);
        });
        return;
      }
    }

    // Otherwise append a clean `KEY="${{...}}"` line.
    const assignment = `${variable.key}="${variable.token}"`;
    setDotEnvText((prev) => {
      const trimmedEnd = prev.replace(/\s+$/, '');
      return trimmedEnd ? `${trimmedEnd}\n${assignment}\n` : `${assignment}\n`;
    });
  };

  const insertWholeGroup = (group: EnvRefGroup) => {
    const lines = group.variables.map((v) => `${v.key}="${v.token}"`).join('\n');
    setDotEnvText((prev) => {
      const trimmedEnd = prev.replace(/\s+$/, '');
      return trimmedEnd ? `${trimmedEnd}\n${lines}\n` : `${lines}\n`;
    });
  };

  const handleSubmit = () => {
    if (resolved.env.length === 0 || resolved.unresolved.length > 0) {
      return;
    }
    onApply({
      env: resolved.env,
      overwrite,
      referencedComponents: resolved.referencedComponents,
      addDependsOn,
    });
  };

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Reference Variables (${{Service.VAR}}) & .env Import').toString()}
      onOk={handleSubmit}
      onCancel={onClose}
      onClose={onClose}
      okProps={{
        disabled: resolved.env.length === 0 || resolved.unresolved.length > 0,
        children:
          resolved.env.length > 0
            ? `${i18n.t('Apply Env Vars').toString()} (${resolved.env.length})`
            : i18n.t('Apply Env Vars').toString(),
      }}
      locale={locale().Dialog}
      style={{ width: 840 }}
      className="env-ref-editor-dialog"
    >
      <div className="env-ref-body">
        <div className="env-ref-intro">
          <Translation>
            {'Write Railway-style references like REDIS_PASSWORD="${{Redis.REDIS_PASSWORD}}" to bind connected services and Secrets safely as Kubernetes secretKeyRef without exposing plaintext values.'}
          </Translation>
        </div>

        {/* Clickable reference catalog */}
        <div className="env-ref-catalog">
          <div className="env-ref-section-head">
            <span className="env-ref-section-title">
              <Translation>Available Reference Variables</Translation>
            </span>
            <span className="env-ref-section-hint">
              <Translation>Click a chip to insert into the editor</Translation>
            </span>
          </div>

          {catalog.groups.length === 0 ? (
            <div className="env-ref-empty">
              <Translation>
                No connected services or Secrets found yet. You can still paste standard KEY=VALUE lines below.
              </Translation>
            </div>
          ) : (
            <div className="env-ref-groups">
              {catalog.groups.map((group) => (
                <div key={group.id} className="env-ref-group">
                  <div className="env-ref-group-head">
                    <div className="env-ref-group-title-wrap">
                      <span
                        className="env-ref-group-monogram"
                        style={{ backgroundColor: group.accentColor }}
                      >
                        {group.monogram}
                      </span>
                      <span className="env-ref-group-title">{group.title}</span>
                      <code className="env-ref-group-ref">{group.canonicalRef}</code>
                      {group.kind !== 'secret' && group.subtitle !== group.canonicalRef && (
                        <span className="env-ref-group-sub">({group.subtitle})</span>
                      )}
                    </div>
                    <Button size="small" text onClick={() => insertWholeGroup(group)}>
                      <AiOutlinePlus style={{ marginRight: 3 }} />
                      <Translation>Insert All</Translation>
                    </Button>
                  </div>
                  <div className="env-ref-chips">
                    {group.variables.map((v) => (
                      <button
                        key={v.token}
                        type="button"
                        className={`env-ref-chip ${v.isSecret ? 'is-secret' : ''}`}
                        title={v.preview}
                        onClick={() => insertVariableChip(v)}
                      >
                        {v.isSecret && <AiOutlineLock className="env-ref-chip-lock" />}
                        <code>{v.token}</code>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* .env / Reference editor */}
        <div className="env-ref-input-section" ref={textareaHostRef}>
          <div className="env-ref-section-head">
            <span className="env-ref-section-title">
              <Translation>.env / Reference Input</Translation>
            </span>
            {dotEnvText.trim() && (
              <Button size="small" text onClick={() => setDotEnvText('')}>
                <Translation>Clear</Translation>
              </Button>
            )}
          </div>
          <Input.TextArea
            value={dotEnvText}
            onChange={(v) => setDotEnvText(v)}
            placeholder={PLACEHOLDER_ENV}
            rows={7}
            className="env-ref-textarea"
            style={{ width: '100%' }}
          />
        </div>

        {/* Unresolved errors */}
        {resolved.unresolved.length > 0 && (
          <div className="env-ref-error-box">
            <AiOutlineWarning className="env-ref-error-icon" />
            <div className="env-ref-error-list">
              <div className="env-ref-error-title">
                <Translation>Unresolved references found</Translation> ({resolved.unresolved.length})
              </div>
              {resolved.unresolved.map((u, idx) => (
                <div key={`${u.envName}-${idx}`} className="env-ref-error-item">
                  <code>{u.envName}</code>: <code>{u.raw}</code> — {u.reason}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Live resolution preview */}
        {resolved.env.length > 0 && (
          <div className="env-ref-preview">
            <div className="env-ref-section-head">
              <span className="env-ref-section-title">
                <Translation>Resolution Preview</Translation> ({resolved.env.length})
              </span>
            </div>
            <div className="env-ref-preview-list">
              {resolved.env.map((entry) => {
                const sec = entry.valueFrom?.secretKeyRef;
                const cm = entry.valueFrom?.configMapKeyRef;
                return (
                  <div key={entry.name} className="env-ref-preview-row">
                    <code className="env-ref-preview-key">{entry.name}</code>
                    <span className="env-ref-preview-arrow">→</span>
                    {sec ? (
                      <span className="env-ref-preview-badge secret">
                        <AiOutlineLock />
                        <span>
                          Secret: <code>{sec.name}</code> / <code>{sec.key}</code>
                        </span>
                      </span>
                    ) : cm ? (
                      <span className="env-ref-preview-badge">
                        ConfigMap: <code>{cm.name}</code> / <code>{cm.key}</code>
                      </span>
                    ) : (
                      <code className="env-ref-preview-val">{entry.value}</code>
                    )}
                  </div>
                );
              })}
            </div>
            {hasUrlWarning && (
              <div className="env-ref-info-note">
                <AiOutlineInfoCircle />
                <span>
                  <Translation>
                    Secret references inside a URL use Kubernetes $(VAR) expansion from a preceding secretKeyRef. For production promotion via vela-promote, separate HOST / USER / PASSWORD variables are recommended.
                  </Translation>
                </span>
              </div>
            )}
          </div>
        )}

        {/* Options */}
        <div className="env-ref-options">
          <label className="env-ref-option-chip">
            <Switch size="small" checked={overwrite} onChange={setOverwrite} />
            <span>
              <Translation>Overwrite existing env vars with the same name</Translation>
            </span>
          </label>
          {resolved.referencedComponents.length > 0 && (
            <label className="env-ref-option-chip">
              <Switch size="small" checked={addDependsOn} onChange={setAddDependsOn} />
              <span>
                <Translation>Add referenced services to Depends On</Translation> (
                {resolved.referencedComponents.join(', ')})
              </span>
            </label>
          )}
        </div>
      </div>
    </Dialog>
  );
};

export default EnvRefEditorDialog;
