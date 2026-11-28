import { Button, Dialog, Loading, Message } from '@alifd/next';
import type { ApplicationComponent } from '@velaux/data';
import React, { useEffect, useMemo, useState } from 'react';
import { AiOutlineCopy, AiOutlineWarning } from 'react-icons/ai';

import {
  createTrait,
  deleteTrait,
  getApplicationComponent,
  updateComponentProperties,
  updateTrait,
} from '../../../../api/application';
import PostgresExtensionPicker from '../../../../components/PostgresExtensionPicker';
import ServiceAddonPicker from '../../../../components/ServiceAddonPicker';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { locale } from '../../../../utils/locale';
import {
  SERVICE_ADDONS,
  SERVICE_CATALOG,
  applyPgStatStatementsArg,
  applyServiceAddonsToProperties,
  buildCreateExtensionSql,
  buildServiceAddonUsageHint,
  buildUpdatedAnnotationsProperties,
  detectServiceKindForComponent,
  findAnnotationsTrait,
  hasPgStatStatementsArg,
  isPostgres18Image,
  normalizePostgresExtensions,
  parsePostgresExtensionsFromTraits,
  parseServiceAddonsFromProperties,
  parseTraitPropertiesObject,
} from '../../../../utils/serviceAutofill';
import type { ServiceKind } from '../../../../utils/serviceAutofill';

import './index.less';

type Props = {
  visible: boolean;
  appName: string;
  componentName: string;
  onClose: () => void;
  onOK: () => void;
};

const ServiceExtensionsDialog: React.FC<Props> = ({
  visible,
  appName,
  componentName,
  onClose,
  onOK,
}) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [componentDetail, setComponentDetail] = useState<ApplicationComponent | undefined>(undefined);
  const [serviceKind, setServiceKind] = useState<ServiceKind>('postgres');

  // PostgreSQL state
  const [initialPgExts, setInitialPgExts] = useState<string[]>([]);
  const [pgExts, setPgExts] = useState<string[]>([]);
  const [initialPgStat, setInitialPgStat] = useState<boolean>(false);
  const [enablePgStatStatements, setEnablePgStatStatements] = useState<boolean>(false);

  // Generic service addon state (MySQL, MariaDB, Redis, Valkey, MongoDB, RabbitMQ, Meilisearch, NATS)
  const [initialAddons, setInitialAddons] = useState<string[]>([]);
  const [addons, setAddons] = useState<string[]>([]);

  useEffect(() => {
    if (!visible || !appName || !componentName) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    getApplicationComponent(appName, componentName)
      .then((res: ApplicationComponent) => {
        if (cancelled || !res) {
          return;
        }
        setComponentDetail(res);
        const kind = detectServiceKindForComponent(res) || 'postgres';
        setServiceKind(kind);

        if (kind === 'postgres') {
          const currentExts = parsePostgresExtensionsFromTraits(res.traits);
          const currentStat = hasPgStatStatementsArg(res.properties?.args);
          setInitialPgExts(currentExts);
          setPgExts(currentExts);
          setInitialPgStat(currentStat);
          setEnablePgStatStatements(currentStat);
        } else {
          const currentAddons = parseServiceAddonsFromProperties(kind, res.properties);
          setInitialAddons(currentAddons);
          setAddons(currentAddons);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visible, appName, componentName]);

  const catalogMeta = useMemo(
    () => SERVICE_CATALOG.find((item) => item.kind === serviceKind),
    [serviceKind]
  );

  const currentImage = typeof componentDetail?.properties?.image === 'string' ? componentDetail.properties.image : '';
  const isPostgres = serviceKind === 'postgres';
  const nonPg18Warning = Boolean(isPostgres && currentImage && !isPostgres18Image(currentImage) && pgExts.length > 0);

  const previewProperties = useMemo(() => {
    if (isPostgres || !componentDetail) {
      return undefined;
    }
    return applyServiceAddonsToProperties(serviceKind, componentDetail.properties || {}, addons);
  }, [isPostgres, componentDetail, serviceKind, addons]);

  const diff = useMemo(() => {
    const initialList = isPostgres ? initialPgExts : initialAddons;
    const nextList = isPostgres ? pgExts : addons;
    const initialSet = new Set(initialList);
    const nextSet = new Set(nextList);
    return {
      added: nextList.filter((e) => !initialSet.has(e)),
      removed: initialList.filter((e) => !nextSet.has(e)),
    };
  }, [isPostgres, initialPgExts, pgExts, initialAddons, addons]);

  const pgExtensionsChanged = useMemo(() => {
    return normalizePostgresExtensions(initialPgExts).join(',') !== normalizePostgresExtensions(pgExts).join(',');
  }, [initialPgExts, pgExts]);

  const pgStatChanged = isPostgres && initialPgStat !== enablePgStatStatements;

  const addonsChanged = useMemo(() => {
    if (isPostgres) {
      return false;
    }
    const a = [...initialAddons].sort().join(',');
    const b = [...addons].sort().join(',');
    return a !== b;
  }, [isPostgres, initialAddons, addons]);

  const hasChanges = isPostgres ? pgExtensionsChanged || pgStatChanged : addonsChanged;

  const usageSnippet = useMemo(() => {
    if (isPostgres) {
      return buildCreateExtensionSql(pgExts, enablePgStatStatements);
    }
    return buildServiceAddonUsageHint(serviceKind, addons);
  }, [isPostgres, pgExts, enablePgStatStatements, serviceKind, addons]);

  const addonLabel = (id: string) => {
    const meta = (SERVICE_ADDONS[serviceKind] || []).find((a) => a.id === id);
    return meta ? meta.name : id;
  };

  const handleCopySnippet = () => {
    if (!usageSnippet) {
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(usageSnippet).then(() => {
        Message.success(i18n.t('Copied snippet').toString());
      });
    }
  };

  const handleSave = async () => {
    if (!componentDetail || !appName || !componentName) {
      return;
    }
    if (!hasChanges) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      if (isPostgres) {
        const normalized = normalizePostgresExtensions(pgExts);
        if (pgExtensionsChanged) {
          const existingAnn = findAnnotationsTrait(componentDetail.traits);
          const existingProps = existingAnn ? parseTraitPropertiesObject(existingAnn.properties) : {};
          const nextProps = buildUpdatedAnnotationsProperties(existingProps, normalized);

          if (nextProps) {
            const traitPayload = {
              type: existingAnn?.type || 'annotations',
              alias: existingAnn?.alias || '',
              description: existingAnn?.description || '',
              properties: JSON.stringify(nextProps),
            };
            const traitRes = existingAnn
              ? await updateTrait(traitPayload, { appName, componentName, traitType: existingAnn.type })
              : await createTrait(traitPayload, { appName, componentName });
            if (!traitRes) {
              return;
            }
          } else if (existingAnn) {
            const delRes = await deleteTrait({ appName, componentName, traitType: existingAnn.type });
            if (!delRes) {
              return;
            }
          }
        }

        if (pgStatChanged) {
          const nextProperties: Record<string, any> = { ...(componentDetail.properties || {}) };
          const nextArgs = applyPgStatStatementsArg(nextProperties.args, enablePgStatStatements);
          if (nextArgs) {
            nextProperties.args = nextArgs;
          } else {
            delete nextProperties.args;
          }
          const propRes = await updateComponentProperties(
            {
              name: componentDetail.name,
              alias: componentDetail.alias || '',
              description: componentDetail.description || '',
              componentType: componentDetail.type,
              dependsOn: componentDetail.dependsOn,
              properties: JSON.stringify(nextProperties),
            },
            { appName, componentName }
          );
          if (!propRes) {
            return;
          }
        }
      } else {
        const nextProperties = applyServiceAddonsToProperties(
          serviceKind,
          componentDetail.properties || {},
          addons
        );
        const propRes = await updateComponentProperties(
          {
            name: componentDetail.name,
            alias: componentDetail.alias || '',
            description: componentDetail.description || '',
            componentType: componentDetail.type,
            dependsOn: componentDetail.dependsOn,
            properties: JSON.stringify(nextProperties),
          },
          { appName, componentName }
        );
        if (!propRes) {
          return;
        }
      }

      Message.success({
        duration: 5000,
        title: i18n.t('Extensions & plugins updated').toString(),
        content: isPostgres
          ? i18n
              .t(
                'Re-deploy the application for the Pod to restart with the new extensions, then run CREATE EXTENSION in your DB.'
              )
              .toString()
          : i18n.t('Re-deploy the application for the Pod to restart with the updated plugins/settings.').toString(),
      });
      onOK();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      visible={visible}
      title={`${i18n.t('Extensions & Plugins').toString()} — ${componentName}`}
      onOk={handleSave}
      onCancel={onClose}
      onClose={onClose}
      okProps={{
        loading: saving,
        disabled: loading || !hasChanges,
        children: i18n.t('Save Extensions').toString(),
      }}
      locale={locale().Dialog}
      style={{ width: 780 }}
      className="svc-ext-dialog"
    >
      <Loading visible={loading} style={{ width: '100%' }}>
        <div className="svc-ext-dialog-body">
          <div className="svc-ext-dialog-target">
            <span
              className="svc-ext-target-badge"
              style={{ backgroundColor: catalogMeta?.accentColor || '#336791' }}
            >
              {catalogMeta?.monogram || 'DB'}
            </span>
            <div className="svc-ext-target-meta">
              <div className="svc-ext-target-name">
                {componentDetail?.alias || catalogMeta?.title || componentName} <code>{componentName}</code>
              </div>
              {currentImage && (
                <div className="svc-ext-target-image">
                  <Translation>Image</Translation>: <code>{currentImage}</code>
                  {previewProperties?.image && previewProperties.image !== currentImage && (
                    <>
                      {' → '}
                      <code className="svc-ext-image-next">{previewProperties.image}</code>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {nonPg18Warning && (
            <div className="svc-ext-warn-banner">
              <AiOutlineWarning className="svc-ext-warn-icon" />
              <span>
                <Translation>
                  Kyverno extension injection requires a PostgreSQL 18 image (e.g. postgres:18). Please update the component image to :18 before deploying.
                </Translation>
              </span>
            </div>
          )}

          {isPostgres ? (
            <PostgresExtensionPicker
              selectedExtensions={pgExts}
              onChangeExtensions={setPgExts}
              enablePgStatStatements={enablePgStatStatements}
              onChangePgStatStatements={setEnablePgStatStatements}
              maxGridHeight={270}
            />
          ) : (
            <ServiceAddonPicker
              kind={serviceKind}
              selectedAddons={addons}
              onChangeAddons={setAddons}
              maxGridHeight={280}
            />
          )}

          <div className="svc-ext-summary-box">
            {isPostgres && (
              <div className="svc-ext-summary-row">
                <span className="svc-ext-summary-label">
                  <Translation>Pod Annotation</Translation>
                </span>
                <span className="svc-ext-summary-val">
                  {pgExts.length > 0 ? (
                    <code>{`wax100.io/postgres-extensions: "${pgExts.join(',')}"`}</code>
                  ) : (
                    <span className="svc-ext-muted">
                      <Translation>None (annotation will be removed)</Translation>
                    </span>
                  )}
                </span>
              </div>
            )}

            {!isPostgres && previewProperties?.args && previewProperties.args.length > 0 && (
              <div className="svc-ext-summary-row">
                <span className="svc-ext-summary-label">
                  <Translation>Container Args</Translation>
                </span>
                <span className="svc-ext-summary-val">
                  <code>{previewProperties.args.join(' ')}</code>
                </span>
              </div>
            )}

            {(diff.added.length > 0 || diff.removed.length > 0 || pgStatChanged) && (
              <div className="svc-ext-summary-row">
                <span className="svc-ext-summary-label">
                  <Translation>Changes</Translation>
                </span>
                <div className="svc-ext-diff-chips">
                  {diff.added.map((e) => (
                    <span key={`add-${e}`} className="svc-diff-chip svc-diff-add">
                      + {isPostgres ? e : addonLabel(e)}
                    </span>
                  ))}
                  {diff.removed.map((e) => (
                    <span key={`rem-${e}`} className="svc-diff-chip svc-diff-remove">
                      - {isPostgres ? e : addonLabel(e)}
                    </span>
                  ))}
                  {pgStatChanged && (
                    <span
                      className={`svc-diff-chip ${enablePgStatStatements ? 'svc-diff-add' : 'svc-diff-remove'}`}
                    >
                      {enablePgStatStatements ? '+ pg_stat_statements' : '- pg_stat_statements'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {usageSnippet && (
              <div className="svc-ext-sql-block">
                <div className="svc-ext-sql-head">
                  <span>
                    <Translation>
                      {isPostgres ? 'Run in PostgreSQL after re-deploying' : 'Usage / Verification after re-deploying'}
                    </Translation>
                  </span>
                  <Button size="small" text onClick={handleCopySnippet}>
                    <AiOutlineCopy style={{ marginRight: 4 }} />
                    <Translation>Copy</Translation>
                  </Button>
                </div>
                <pre className="svc-ext-sql-pre">{usageSnippet}</pre>
              </div>
            )}
          </div>
        </div>
      </Loading>
    </Dialog>
  );
};

export default ServiceExtensionsDialog;
