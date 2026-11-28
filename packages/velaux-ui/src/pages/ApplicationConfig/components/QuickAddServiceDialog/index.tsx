import { Dialog, Input, Message, Select, Switch } from '@alifd/next';
import type { ApplicationComponentBase, EnvBinding } from '@velaux/data';
import React, { useEffect, useMemo, useState } from 'react';
import { AiOutlineCheck, AiOutlineSearch, AiOutlineWarning } from 'react-icons/ai';

import { createApplicationComponent } from '../../../../api/application';
import { listEnvSecrets, upsertEnvSecret } from '../../../../api/env';
import i18n from '../../../../i18n';
import { Translation } from '../../../../components/Translation';
import { generateSecretValue } from '../../../../utils/dotenv';
import { locale } from '../../../../utils/locale';
import {
  POSTGRES_EXTENSIONS,
  SERVICE_CATALOG,
  buildServicePreset,
  getRequiredSecretKeys,
  normalizePostgresExtensions,
  previewAutoFillEnvNames,
} from '../../../../utils/serviceAutofill';
import type {
  PostgresExtensionCategory,
  ServiceCatalogItem,
  ServiceCategory,
  ServiceKind,
} from '../../../../utils/serviceAutofill';

import './index.less';

type Props = {
  visible: boolean;
  appName: string;
  envbinding?: EnvBinding[];
  components?: ApplicationComponentBase[];
  onClose: () => void;
  onOK: () => void;
};

type CategoryFilter = 'all' | ServiceCategory;
type ExtCategoryFilter = 'all' | 'ai_search' | 'geo' | 'queue_api' | 'ops' | 'types';

const SERVICE_CATEGORIES: Array<{ id: CategoryFilter; labelKey: string }> = [
  { id: 'all', labelKey: 'All' },
  { id: 'database', labelKey: 'Database' },
  { id: 'cache', labelKey: 'Cache & Queue' },
  { id: 'search', labelKey: 'Search & AI' },
  { id: 'storage', labelKey: 'Storage & Dev' },
];

const PG_EXT_CATEGORIES: Array<{ id: ExtCategoryFilter; labelKey: string; matches: PostgresExtensionCategory[] }> = [
  { id: 'all', labelKey: 'All', matches: ['ai', 'search', 'geo', 'queue_api', 'ops', 'types'] },
  { id: 'ai_search', labelKey: 'AI & Search', matches: ['ai', 'search'] },
  { id: 'geo', labelKey: 'Geospatial', matches: ['geo'] },
  { id: 'queue_api', labelKey: 'Queue & API', matches: ['queue_api'] },
  { id: 'ops', labelKey: 'Ops & Analytics', matches: ['ops'] },
  { id: 'types', labelKey: 'Types & IDs', matches: ['types'] },
];

function sanitizeIdentifier(name: string): string {
  return (name || 'app').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+/, '') || 'app';
}

function suggestUniqueShortName(appName: string, baseShort: string, existingNames: Set<string>): string {
  if (!existingNames.has(`${appName}-${baseShort}`)) {
    return baseShort;
  }
  for (let i = 2; i <= 20; i++) {
    const candidate = `${baseShort}-${i}`;
    if (!existingNames.has(`${appName}-${candidate}`)) {
      return candidate;
    }
  }
  return baseShort;
}

function getCatalogItem(kind: ServiceKind): ServiceCatalogItem {
  return SERVICE_CATALOG.find((item) => item.kind === kind) || SERVICE_CATALOG[0];
}

const QuickAddServiceDialog: React.FC<Props> = ({
  visible,
  appName,
  envbinding,
  components,
  onClose,
  onOK,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [kind, setKind] = useState<ServiceKind>('postgres');

  const [envName, setEnvName] = useState<string>('');
  const [shortName, setShortName] = useState<string>('postgres');
  const [dbName, setDbName] = useState<string>(sanitizeIdentifier(appName));
  const [user, setUser] = useState<string>(sanitizeIdentifier(appName));
  const [storageSize, setStorageSize] = useState<string>('10Gi');
  const [secretName, setSecretName] = useState<string>(`${appName}-db-secret`);
  const [enablePersistence, setEnablePersistence] = useState<boolean>(false);
  const [enableAuth, setEnableAuth] = useState<boolean>(false);

  const [pgExtensions, setPgExtensions] = useState<string[]>([]);
  const [pgExtFilter, setPgExtFilter] = useState<ExtCategoryFilter>('all');
  const [enablePgStatStatements, setEnablePgStatStatements] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState<boolean>(false);

  const existingNameSet = useMemo(
    () => new Set((components || []).map((c) => c.name)),
    [components]
  );

  const envOptions = useMemo(
    () =>
      (envbinding || []).map((e) => ({
        label: e.alias ? `${e.alias} (${e.name})` : e.name,
        value: e.name,
      })),
    [envbinding]
  );

  const selectedItem = useMemo(() => getCatalogItem(kind), [kind]);

  const applyServiceDefaults = (nextKind: ServiceKind) => {
    const item = getCatalogItem(nextKind);
    setKind(nextKind);
    setShortName(suggestUniqueShortName(appName, item.defaultShortName, existingNameSet));
    setStorageSize(item.defaultStorageSize);
    setSecretName(item.secretSuffix ? `${appName}-${item.secretSuffix}` : '');
    setEnablePersistence(Boolean(item.alwaysPvc));
    setEnableAuth(Boolean(item.alwaysSecret || item.defaultSecretEnabled));
    setDbName(sanitizeIdentifier(appName));
    setUser(item.defaultUser || sanitizeIdentifier(appName));
  };

  useEffect(() => {
    if (!visible) {
      return;
    }
    const defaultEnv =
      (envbinding || []).find((e) => e.name.startsWith('dev-'))?.name || envbinding?.[0]?.name || '';
    setEnvName(defaultEnv);
    setCategoryFilter('all');
    setSearchQuery('');
    setPgExtFilter('all');
    setPgExtensions([]);
    setEnablePgStatStatements(false);
    applyServiceDefaults('postgres');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, appName, envbinding]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: SERVICE_CATALOG.length,
      database: 0,
      cache: 0,
      search: 0,
      storage: 0,
    };
    for (const item of SERVICE_CATALOG) {
      counts[item.category]++;
    }
    return counts;
  }, []);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SERVICE_CATALOG.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const translatedSummary = i18n.t(item.summaryKey).toString().toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.kind.includes(q) ||
        item.image.toLowerCase().includes(q) ||
        String(item.primaryPort).includes(q) ||
        translatedSummary.includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const filteredPgExtensions = useMemo(() => {
    const activeCat = PG_EXT_CATEGORIES.find((c) => c.id === pgExtFilter) || PG_EXT_CATEGORIES[0];
    return POSTGRES_EXTENSIONS.filter((ext) => activeCat.matches.includes(ext.category));
  }, [pgExtFilter]);

  const togglePgExtension = (extName: string) => {
    setPgExtensions((prev) => {
      if (prev.includes(extName)) {
        // Also remove any extensions that depend on extName (e.g. unchecking vector removes vectorscale).
        const dependents = new Set(
          POSTGRES_EXTENSIONS.filter((e) => e.requires?.includes(extName)).map((e) => e.name)
        );
        return prev.filter((name) => name !== extName && !dependents.has(name));
      }
      return normalizePostgresExtensions([...prev, extName]);
    });
  };

  const effectiveAuthEnabled = Boolean(selectedItem.alwaysSecret || (selectedItem.optionalSecret && enableAuth));
  const effectivePvcEnabled = Boolean(selectedItem.alwaysPvc || (selectedItem.optionalPvc && enablePersistence));
  const requiredSecretKeys = useMemo(
    () => getRequiredSecretKeys(kind, effectiveAuthEnabled),
    [kind, effectiveAuthEnabled]
  );
  const autoFillEnvNames = useMemo(
    () => previewAutoFillEnvNames(kind, effectiveAuthEnabled),
    [kind, effectiveAuthEnabled]
  );

  const fullComponentName = `${appName}-${(shortName || selectedItem.defaultShortName).trim().toLowerCase()}`;
  const isDuplicateName = existingNameSet.has(fullComponentName);

  const handleSubmit = async () => {
    const cleanShort = shortName.trim().toLowerCase();
    if (!cleanShort || !/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(cleanShort)) {
      Message.error(i18n.t('Component name must use lowercase letters, numbers, and hyphens').toString());
      return;
    }
    if (existingNameSet.has(`${appName}-${cleanShort}`)) {
      Message.error(i18n.t('A component with this name already exists in the application').toString());
      return;
    }

    const cleanSecret = secretName.trim().toLowerCase();
    if (requiredSecretKeys.length > 0) {
      if (!cleanSecret || !/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(cleanSecret)) {
        Message.error(i18n.t('Secret name must use lowercase letters, numbers, and hyphens').toString());
        return;
      }
    }

    setSubmitting(true);
    try {
      // Auto-create required password / API key Secret in the selected Dev environment if missing.
      if (requiredSecretKeys.length > 0 && envName) {
        const existingList = await listEnvSecrets(envName);
        if (existingList && existingList.writable) {
          const already = (existingList.secrets || []).find((s) => s.name === cleanSecret);
          const existingKeys = new Set(already?.keys || []);
          const missingKeys = requiredSecretKeys.filter((k) => !existingKeys.has(k));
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

      const payload = buildServicePreset({
        kind,
        appName,
        shortName: cleanShort,
        dbName: dbName.trim() || 'app',
        user: user.trim() || 'app',
        secretName: cleanSecret,
        storageSize: storageSize.trim() || selectedItem.defaultStorageSize,
        enablePersistence: effectivePvcEnabled,
        enableAuth: effectiveAuthEnabled,
        pgExtensions: kind === 'postgres' ? pgExtensions : [],
        enablePgStatStatements: kind === 'postgres' ? enablePgStatStatements : false,
      });

      const res = await createApplicationComponent(payload, { appName });
      if (res) {
        const successMsg =
          requiredSecretKeys.length > 0
            ? i18n.t('Service component and Secret created successfully').toString()
            : i18n.t('Service component created successfully').toString();
        Message.success(`${selectedItem.title}: ${successMsg}`);
        onOK();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Quick Add Service').toString()}
      onOk={handleSubmit}
      onCancel={onClose}
      onClose={onClose}
      okProps={{
        loading: submitting,
        disabled: isDuplicateName,
        children: i18n.t('Create Service').toString(),
      }}
      locale={locale().Dialog}
      style={{ width: 880 }}
      className="quick-add-service-dialog"
    >
      <div className="quick-service-body">
        {/* Category tabs + search */}
        <div className="quick-service-toolbar">
          <div className="quick-service-categories" role="tablist">
            {SERVICE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === cat.id}
                className={`quick-cat-pill ${categoryFilter === cat.id ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                <Translation>{cat.labelKey}</Translation>
                <span className="quick-cat-count">{categoryCounts[cat.id]}</span>
              </button>
            ))}
          </div>
          <Input
            size="small"
            hasClear
            innerBefore={<AiOutlineSearch className="quick-search-icon" />}
            placeholder={i18n.t('Search services...').toString()}
            value={searchQuery}
            onChange={(v) => setSearchQuery(v)}
            className="quick-service-search"
          />
        </div>

        {/* Service catalog grid */}
        {filteredServices.length === 0 ? (
          <div className="quick-service-empty">
            <Translation>No matching services found</Translation>
          </div>
        ) : (
          <div className="quick-service-cards">
            {filteredServices.map((item) => {
              const selected = item.kind === kind;
              return (
                <button
                  key={item.kind}
                  type="button"
                  className={`quick-service-card ${selected ? 'selected' : ''}`}
                  onClick={() => applyServiceDefaults(item.kind)}
                >
                  {selected && (
                    <span className="quick-card-check" aria-hidden="true">
                      <AiOutlineCheck />
                    </span>
                  )}
                  <div className="quick-card-top">
                    <span
                      className="quick-card-icon"
                      style={{ backgroundColor: item.accentColor }}
                    >
                      {item.monogram}
                    </span>
                    <div className="quick-card-heading">
                      <div className="quick-service-card-title">
                        <span>{item.title}</span>
                        <span className="quick-card-version">{item.version}</span>
                      </div>
                      <div className="quick-service-card-sub">
                        <Translation>{item.summaryKey}</Translation>
                      </div>
                    </div>
                  </div>
                  <div className="quick-card-badges">
                    {item.autoBackup && (
                      <span className="quick-badge quick-badge-green">
                        <Translation>Auto Backup</Translation>
                      </span>
                    )}
                    {item.supportsPgExtensions && (
                      <span className="quick-badge quick-badge-indigo">
                        <Translation>19 Extensions</Translation>
                      </span>
                    )}
                    {item.alwaysPvc && <span className="quick-badge">PVC</span>}
                    {item.alwaysSecret && (
                      <span className="quick-badge quick-badge-amber">
                        <Translation>Auto Secret</Translation>
                      </span>
                    )}
                    {item.hasWebUi && <span className="quick-badge quick-badge-sky">Web UI</span>}
                    <span className="quick-badge quick-badge-mono">:{item.primaryPort}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Selected service configuration panel */}
        <div className="quick-config-panel">
          <div className="quick-config-header">
            <div className="quick-config-title-group">
              <span
                className="quick-card-icon quick-card-icon-sm"
                style={{ backgroundColor: selectedItem.accentColor }}
              >
                {selectedItem.monogram}
              </span>
              <div>
                <div className="quick-config-title">
                  {selectedItem.title} {selectedItem.version}
                </div>
                <div className="quick-config-meta">
                  <code>{selectedItem.image}</code>
                  <span>·</span>
                  <span>
                    Port <code>{selectedItem.primaryPort}</code>
                    {selectedItem.secondaryPort && (
                      <>
                        {' / '}
                        <code>{selectedItem.secondaryPort.port}</code> ({selectedItem.secondaryPort.label})
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>
            {selectedItem.autoBackup && (
              <span className="quick-badge quick-badge-green">
                <Translation>Auto Backup</Translation>
              </span>
            )}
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
              {isDuplicateName && (
                <div className="quick-field-warn">
                  <AiOutlineWarning />
                  <span>
                    <Translation>A component with this name already exists in the application</Translation>
                  </span>
                </div>
              )}
            </div>

            {requiredSecretKeys.length > 0 && (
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

          {/* Optional toggles for Redis / Valkey / NATS / Qdrant */}
          {(selectedItem.optionalPvc || selectedItem.optionalSecret) && (
            <div className="quick-toggles-row">
              {selectedItem.optionalPvc && (
                <label className="quick-toggle-chip">
                  <Switch
                    size="small"
                    checked={enablePersistence}
                    onChange={(v) => setEnablePersistence(v)}
                  />
                  <span>
                    <Translation>{selectedItem.pvcToggleLabelKey || 'Enable persistence (PVC)'}</Translation>
                  </span>
                </label>
              )}
              {selectedItem.optionalSecret && (
                <label className="quick-toggle-chip">
                  <Switch
                    size="small"
                    checked={enableAuth}
                    onChange={(v) => setEnableAuth(v)}
                  />
                  <span>
                    <Translation>{selectedItem.secretToggleLabelKey || 'Enable authentication (Auto Secret)'}</Translation>
                  </span>
                </label>
              )}
            </div>
          )}

          {(selectedItem.hasDbName || selectedItem.hasUser) && (
            <div className="quick-service-grid">
              {selectedItem.hasDbName && (
                <div className="quick-service-field">
                  <div className="quick-service-label">
                    <Translation>Database Name</Translation>
                  </div>
                  <Input value={dbName} onChange={(v) => setDbName(v)} style={{ width: '100%' }} />
                </div>
              )}
              {selectedItem.hasUser && (
                <div className="quick-service-field">
                  <div className="quick-service-label">
                    <Translation>{selectedItem.userLabelKey || 'Database User'}</Translation>
                  </div>
                  <Input value={user} onChange={(v) => setUser(v)} style={{ width: '100%' }} />
                </div>
              )}
            </div>
          )}

          {(requiredSecretKeys.length > 0 || effectivePvcEnabled) && (
            <div className="quick-service-grid">
              {requiredSecretKeys.length > 0 && (
                <div className="quick-service-field">
                  <div className="quick-service-label">
                    <Translation>Secret Name</Translation>
                  </div>
                  <Input value={secretName} onChange={(v) => setSecretName(v)} style={{ width: '100%' }} />
                </div>
              )}
              {effectivePvcEnabled && (
                <div className="quick-service-field">
                  <div className="quick-service-label">
                    <Translation>Storage Size (PVC)</Translation>
                  </div>
                  <Select
                    value={storageSize}
                    dataSource={['5Gi', '10Gi', '20Gi', '50Gi', '100Gi']}
                    onChange={(v) => setStorageSize(v)}
                    style={{ width: '100%' }}
                    locale={locale().Select}
                  />
                </div>
              )}
            </div>
          )}

          {/* PostgreSQL 18 multi-extension selector */}
          {selectedItem.supportsPgExtensions && (
            <div className="quick-pg-ext-section">
              <div className="quick-pg-ext-header">
                <div className="quick-pg-ext-title-row">
                  <span className="quick-pg-ext-title">
                    <Translation>PostgreSQL 18 Extensions</Translation>
                  </span>
                  <code className="quick-pg-ext-ann">wax100.io/postgres-extensions</code>
                  {pgExtensions.length > 0 && (
                    <span className="quick-pg-ext-count">
                      {pgExtensions.length} <Translation>selected</Translation>
                    </span>
                  )}
                </div>
                {pgExtensions.length > 0 && (
                  <button
                    type="button"
                    className="quick-link-btn"
                    onClick={() => setPgExtensions([])}
                  >
                    <Translation>Clear</Translation>
                  </button>
                )}
              </div>

              <div className="quick-pg-ext-tabs">
                {PG_EXT_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`quick-ext-tab ${pgExtFilter === cat.id ? 'active' : ''}`}
                    onClick={() => setPgExtFilter(cat.id)}
                  >
                    <Translation>{cat.labelKey}</Translation>
                  </button>
                ))}
              </div>

              <div className="quick-pg-ext-grid">
                {filteredPgExtensions.map((ext) => {
                  const checked = pgExtensions.includes(ext.name);
                  return (
                    <button
                      key={ext.name}
                      type="button"
                      className={`quick-pg-ext-chip ${checked ? 'selected' : ''}`}
                      onClick={() => togglePgExtension(ext.name)}
                    >
                      <span className={`quick-ext-checkbox ${checked ? 'checked' : ''}`}>
                        {checked && <AiOutlineCheck />}
                      </span>
                      <div className="quick-ext-info">
                        <div className="quick-ext-name-row">
                          <code className="quick-ext-name">{ext.name}</code>
                          {ext.badge && <span className="quick-ext-badge">{ext.badge}</span>}
                        </div>
                        <div className="quick-ext-desc">
                          <Translation>{ext.summaryKey}</Translation>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="quick-pg-ext-footer">
                <label className="quick-toggle-chip">
                  <Switch
                    size="small"
                    checked={enablePgStatStatements}
                    onChange={(v) => setEnablePgStatStatements(v)}
                  />
                  <span>
                    <Translation>Enable pg_stat_statements (query performance monitoring)</Translation>
                  </span>
                </label>
                <div className="quick-pg-contrib-note">
                  <Translation>Built-in contrib extensions ready without annotations:</Translation>{' '}
                  <code>pg_trgm</code>, <code>pgcrypto</code>, <code>citext</code>, <code>hstore</code>,{' '}
                  <code>uuid-ossp</code>, <code>ltree</code>
                </div>
              </div>
            </div>
          )}

          {/* Live connection & auto-wire preview */}
          <div className="quick-preview-box">
            <div className="quick-preview-row">
              <span className="quick-preview-label">
                <Translation>Internal Endpoint</Translation>
              </span>
              <span className="quick-preview-val">
                <code>{`${fullComponentName}:${selectedItem.primaryPort}`}</code>
                {selectedItem.secondaryPort && (
                  <code className="quick-preview-secondary">
                    {`${selectedItem.secondaryPort.label}: ${fullComponentName}:${selectedItem.secondaryPort.port}`}
                  </code>
                )}
              </span>
            </div>
            {requiredSecretKeys.length > 0 && (
              <div className="quick-preview-row">
                <span className="quick-preview-label">
                  <Translation>Auto Secret</Translation>
                </span>
                <span className="quick-preview-val">
                  <code>{secretName || `${appName}-${selectedItem.secretSuffix}`}</code>
                  <span className="quick-preview-keys">
                    ({requiredSecretKeys.join(', ')})
                  </span>
                </span>
              </div>
            )}
            <div className="quick-preview-row">
              <span className="quick-preview-label">
                <Translation>1-Click App Env Auto-Fill</Translation>
              </span>
              <div className="quick-preview-envs">
                {autoFillEnvNames.map((envKey) => (
                  <code key={envKey} className="quick-env-pill">
                    {envKey}
                  </code>
                ))}
              </div>
            </div>
            {kind === 'postgres' && pgExtensions.length > 0 && (
              <div className="quick-preview-row">
                <span className="quick-preview-label">
                  <Translation>Pod Annotation</Translation>
                </span>
                <span className="quick-preview-val">
                  <code>{`wax100.io/postgres-extensions: "${pgExtensions.join(',')}"`}</code>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
};

export default QuickAddServiceDialog;
