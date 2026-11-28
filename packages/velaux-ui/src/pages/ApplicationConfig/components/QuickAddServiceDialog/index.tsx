import { Dialog, Input, Message, Select, Switch } from '@alifd/next';
import type { EnvBinding } from '@velaux/data';
import React, { useEffect, useMemo, useState } from 'react';

import { createApplicationComponent } from '../../../../api/application';
import { listEnvSecrets, upsertEnvSecret } from '../../../../api/env';
import i18n from '../../../../i18n';
import { Translation } from '../../../../components/Translation';
import { generateSecretValue } from '../../../../utils/dotenv';
import { locale } from '../../../../utils/locale';
import {
  buildMysqlPreset,
  buildPostgresPreset,
  buildRedisPreset,
} from '../../../../utils/serviceAutofill';

import './index.less';

type ServiceKind = 'postgres' | 'redis' | 'mysql';

type Props = {
  visible: boolean;
  appName: string;
  envbinding?: EnvBinding[];
  onClose: () => void;
  onOK: () => void;
};

function sanitizeIdentifier(name: string): string {
  return (name || 'app').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '') || 'app';
}

const QuickAddServiceDialog: React.FC<Props> = ({ visible, appName, envbinding, onClose, onOK }) => {
  const [kind, setKind] = useState<ServiceKind>('postgres');
  const [envName, setEnvName] = useState<string>('');
  const [shortName, setShortName] = useState<string>('postgres');
  const [dbName, setDbName] = useState<string>(sanitizeIdentifier(appName));
  const [dbUser, setDbUser] = useState<string>(sanitizeIdentifier(appName));
  const [storageSize, setStorageSize] = useState<string>('10Gi');
  const [secretName, setSecretName] = useState<string>(`${appName}-db-secret`);
  const [enablePgVector, setEnablePgVector] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const envOptions = useMemo(
    () => (envbinding || []).map((e) => ({ label: e.alias ? `${e.alias} (${e.name})` : e.name, value: e.name })),
    [envbinding]
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    const defaultEnv = (envbinding || []).find((e) => e.name.startsWith('dev-'))?.name || envbinding?.[0]?.name || '';
    setEnvName(defaultEnv);
    setDbName(sanitizeIdentifier(appName));
    setDbUser(sanitizeIdentifier(appName));
    if (kind === 'postgres') {
      setShortName('postgres');
      setSecretName(`${appName}-db-secret`);
    } else if (kind === 'mysql') {
      setShortName('mysql');
      setSecretName(`${appName}-mysql-secret`);
    } else {
      setShortName('redis');
    }
  }, [visible, appName, envbinding]);

  const selectKind = (next: ServiceKind) => {
    setKind(next);
    if (next === 'postgres') {
      setShortName('postgres');
      setSecretName(`${appName}-db-secret`);
    } else if (next === 'mysql') {
      setShortName('mysql');
      setSecretName(`${appName}-mysql-secret`);
    } else {
      setShortName('redis');
    }
  };

  const handleSubmit = async () => {
    const cleanShort = shortName.trim().toLowerCase();
    if (!cleanShort || !/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(cleanShort)) {
      Message.error(i18n.t('Component name must use lowercase letters, numbers, and hyphens').toString());
      return;
    }

    setSubmitting(true);
    try {
      if (kind === 'postgres' || kind === 'mysql') {
        const cleanSecret = secretName.trim().toLowerCase();
        if (!cleanSecret || !/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(cleanSecret)) {
          Message.error(i18n.t('Secret name must use lowercase letters, numbers, and hyphens').toString());
          return;
        }
        // Auto-create the DB password Secret in the selected Dev environment if it doesn't exist yet.
        if (envName) {
          const existingList = await listEnvSecrets(envName);
          if (existingList && existingList.writable) {
            const already = (existingList.secrets || []).find((s) => s.name === cleanSecret);
            const neededKeys =
              kind === 'postgres' ? ['POSTGRES_PASSWORD'] : ['MYSQL_ROOT_PASSWORD', 'MYSQL_PASSWORD'];
            const existingKeys = new Set(already?.keys || []);
            const missingKeys = neededKeys.filter((k) => !existingKeys.has(k));
            if (missingKeys.length > 0) {
              const data: Record<string, string> = {};
              for (const k of missingKeys) {
                data[k] = generateSecretValue(32);
              }
              const createdSec = await upsertEnvSecret(envName, cleanSecret, {
                data,
                keepKeys: already?.keys || [],
              });
              if (!createdSec) {
                return;
              }
            }
          }
        }

        const payload =
          kind === 'postgres'
            ? buildPostgresPreset({
                appName,
                shortName: cleanShort,
                dbName: dbName.trim() || 'app',
                dbUser: dbUser.trim() || 'app',
                secretName: cleanSecret,
                storageSize: storageSize.trim() || '10Gi',
                enablePgVector,
              })
            : buildMysqlPreset({
                appName,
                shortName: cleanShort,
                dbName: dbName.trim() || 'app',
                dbUser: dbUser.trim() || 'app',
                secretName: cleanSecret,
                storageSize: storageSize.trim() || '10Gi',
              });

        const res = await createApplicationComponent(payload, { appName });
        if (res) {
          Message.success(i18n.t('Database component and Secret created successfully').toString());
          onOK();
        }
      } else {
        const payload = buildRedisPreset({ appName, shortName: cleanShort });
        const res = await createApplicationComponent(payload, { appName });
        if (res) {
          Message.success(i18n.t('Redis component created successfully').toString());
          onOK();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Quick Add DB / Redis').toString()}
      onOk={handleSubmit}
      onCancel={onClose}
      onClose={onClose}
      okProps={{ loading: submitting }}
      locale={locale().Dialog}
      style={{ width: 640 }}
      className="quick-add-service-dialog"
    >
      <div className="quick-service-cards">
        <button
          type="button"
          className={`quick-service-card ${kind === 'postgres' ? 'selected' : ''}`}
          onClick={() => selectKind('postgres')}
        >
          <div className="quick-service-card-title">PostgreSQL 18</div>
          <div className="quick-service-card-sub">
            <Translation>Auto PVC + Secret / pgvector ready</Translation>
          </div>
        </button>
        <button
          type="button"
          className={`quick-service-card ${kind === 'redis' ? 'selected' : ''}`}
          onClick={() => selectKind('redis')}
        >
          <div className="quick-service-card-title">Redis 7</div>
          <div className="quick-service-card-sub">
            <Translation>redis:7-alpine / port 6379</Translation>
          </div>
        </button>
        <button
          type="button"
          className={`quick-service-card ${kind === 'mysql' ? 'selected' : ''}`}
          onClick={() => selectKind('mysql')}
        >
          <div className="quick-service-card-title">MySQL 8.0</div>
          <div className="quick-service-card-sub">
            <Translation>Auto PVC + Secret / port 3306</Translation>
          </div>
        </button>
      </div>

      <div className="quick-service-grid">
        <div className="quick-service-field">
          <div className="quick-service-label">
            <Translation>Component Name</Translation> *
          </div>
          <Input
            addonTextBefore={`${appName}-`}
            value={shortName}
            onChange={(v) => setShortName(v)}
            style={{ width: '100%' }}
          />
        </div>

        {(kind === 'postgres' || kind === 'mysql') && (
          <div className="quick-service-field">
            <div className="quick-service-label">
              <Translation>Environment for Auto Secret</Translation>
            </div>
            <Select
              value={envName}
              dataSource={envOptions}
              onChange={(v) => setEnvName(v)}
              style={{ width: '100%' }}
              locale={locale().Select}
            />
          </div>
        )}
      </div>

      {(kind === 'postgres' || kind === 'mysql') && (
        <>
          <div className="quick-service-grid">
            <div className="quick-service-field">
              <div className="quick-service-label">
                <Translation>Database Name</Translation>
              </div>
              <Input value={dbName} onChange={(v) => setDbName(v)} style={{ width: '100%' }} />
            </div>
            <div className="quick-service-field">
              <div className="quick-service-label">
                <Translation>Database User</Translation>
              </div>
              <Input value={dbUser} onChange={(v) => setDbUser(v)} style={{ width: '100%' }} />
            </div>
          </div>

          <div className="quick-service-grid">
            <div className="quick-service-field">
              <div className="quick-service-label">
                <Translation>Secret Name</Translation>
              </div>
              <Input value={secretName} onChange={(v) => setSecretName(v)} style={{ width: '100%' }} />
            </div>
            <div className="quick-service-field">
              <div className="quick-service-label">
                <Translation>Storage Size (PVC)</Translation>
              </div>
              <Select
                value={storageSize}
                dataSource={['5Gi', '10Gi', '20Gi', '50Gi']}
                onChange={(v) => setStorageSize(v)}
                style={{ width: '100%' }}
                locale={locale().Select}
              />
            </div>
          </div>

          {kind === 'postgres' && (
            <div className="quick-service-field" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Switch checked={enablePgVector} onChange={(v) => setEnablePgVector(v)} />
              <span>
                <Translation>Enable pgvector extension (wax100.io/postgres-extensions: vector)</Translation>
              </span>
            </div>
          )}

          <div className="quick-service-hint">
            <Translation>
              Creates the password Secret automatically if missing, configures standard-rwo PVC storage, and exposes the internal Service so app components can auto-fill connection variables.
            </Translation>
          </div>
        </>
      )}

      {kind === 'redis' && (
        <div className="quick-service-hint">
          <Translation>Exposes internal Service on port 6379 isolated within the namespace.</Translation>{' '}
          <code>{`${appName}-${shortName || 'redis'}:6379`}</code>
        </div>
      )}
    </Dialog>
  );
};

export default QuickAddServiceDialog;
