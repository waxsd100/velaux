import { Button, Dialog, Input, Loading, Message, NumberPicker } from '@alifd/next';
import type { ApplicationComponent, EnvBinding, Trait } from '@velaux/data';
import React, { useEffect, useMemo, useState } from 'react';
import { AiOutlineDelete, AiOutlineGlobal, AiOutlinePlus, AiOutlineWarning } from 'react-icons/ai';

import { createTrait, deleteTrait, getApplicationComponent, updateTrait } from '../../../../api/application';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { locale } from '../../../../utils/locale';
import {
  defaultDevDomainForApp,
  detectComponentPrimaryPort,
  validateDevGatewayDomain,
} from '../../../../utils/platformHelpers';
import { parseTraitPropertiesObject } from '../../../../utils/serviceAutofill';

import './index.less';

type Props = {
  visible: boolean;
  appName: string;
  componentName: string;
  envbinding?: EnvBinding[];
  onClose: () => void;
  onOK: () => void;
};

type RouteRow = {
  path: string;
  port: number;
};

const QuickGatewayDialog: React.FC<Props> = ({ visible, appName, componentName, envbinding, onClose, onOK }) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [existingGateway, setExistingGateway] = useState<Trait | undefined>(undefined);
  const [domain, setDomain] = useState<string>('');
  const [routes, setRoutes] = useState<RouteRow[]>([{ path: '/', port: 80 }]);

  const devNamespace = useMemo(() => {
    const devBinding = (envbinding || []).find((e) =>
      (e.appDeployNamespace || e.targets?.[0]?.cluster?.namespace || e.name || '').startsWith('dev-')
    );
    return devBinding?.appDeployNamespace || devBinding?.targets?.[0]?.cluster?.namespace || devBinding?.name || '';
  }, [envbinding]);
  const defaultDomain = useMemo(() => defaultDevDomainForApp(appName, devNamespace), [appName, devNamespace]);

  useEffect(() => {
    if (!visible || !appName || !componentName) {
      return;
    }
    setLoading(true);
    getApplicationComponent(appName, componentName)
      .then((comp: ApplicationComponent) => {
        const primaryPort = detectComponentPrimaryPort(comp?.properties);
        const gwTrait = (comp?.traits || []).find((t) => t && (t.type === 'gateway' || t.type?.startsWith('gateway@')));
        setExistingGateway(gwTrait);
        if (gwTrait) {
          const props = parseTraitPropertiesObject(gwTrait.properties);
          setDomain(typeof props.domain === 'string' && props.domain ? props.domain : defaultDomain);
          const httpObj = props.http && typeof props.http === 'object' ? props.http : {};
          const parsedRoutes: RouteRow[] = Object.entries(httpObj).map(([p, prt]) => ({
            path: p || '/',
            port: Number(prt) || primaryPort,
          }));
          setRoutes(parsedRoutes.length > 0 ? parsedRoutes : [{ path: '/', port: primaryPort }]);
        } else {
          setDomain(defaultDomain);
          setRoutes([{ path: '/', port: primaryPort }]);
        }
      })
      .finally(() => setLoading(false));
  }, [visible, appName, componentName, defaultDomain]);

  const domainError = useMemo(() => validateDevGatewayDomain(domain), [domain]);

  const routeError = useMemo(() => {
    if (routes.length === 0) {
      return i18n.t('Add at least one HTTP path route').toString();
    }
    const seen = new Set<string>();
    for (const r of routes) {
      const p = (r.path || '').trim();
      if (!p.startsWith('/')) {
        return i18n.t('HTTP path must start with "/"').toString();
      }
      if (seen.has(p)) {
        return `${i18n.t('Duplicate HTTP path').toString()}: ${p}`;
      }
      seen.add(p);
      if (!r.port || r.port < 1 || r.port > 65535) {
        return i18n.t('Port must be between 1 and 65535').toString();
      }
    }
    return undefined;
  }, [routes]);

  const handleSave = async () => {
    if (domainError || routeError) {
      return;
    }
    setSaving(true);
    try {
      const baseProps = existingGateway ? parseTraitPropertiesObject(existingGateway.properties) : {};
      const httpMap: Record<string, number> = {};
      for (const r of routes) {
        httpMap[r.path.trim()] = Number(r.port);
      }
      const nextProps = {
        ...baseProps,
        domain: domain.trim().toLowerCase(),
        class: baseProps.class || 'nginx',
        classInSpec: baseProps.classInSpec !== undefined ? baseProps.classInSpec : true,
        pathType: baseProps.pathType || 'Prefix',
        http: httpMap,
      };
      const payload: Trait = {
        type: existingGateway?.type || 'gateway',
        alias: existingGateway?.alias || 'HTTPS Public URL',
        description: existingGateway?.description || `Expose https://${domain.trim().toLowerCase()}`,
        properties: JSON.stringify(nextProps),
      };
      const res = existingGateway
        ? await updateTrait(payload, { appName, componentName, traitType: existingGateway.type })
        : await createTrait(payload, { appName, componentName });
      if (res) {
        Message.success(`${i18n.t('Configured public URL').toString()}: https://${domain.trim().toLowerCase()}`);
        onOK();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = () => {
    if (!existingGateway) {
      return;
    }
    Dialog.confirm({
      title: i18n.t('Remove Public URL').toString(),
      content: i18n.t('Remove the gateway trait and stop exposing this component publicly?').toString(),
      locale: locale().Dialog,
      onOk: async () => {
        setSaving(true);
        try {
          const res = await deleteTrait({ appName, componentName, traitType: existingGateway.type });
          if (res) {
            Message.success(i18n.t('Removed public URL trait').toString());
            onOK();
          }
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const prodDomainPreview = domain.trim().toLowerCase().replace(/^dev-/, '');

  return (
    <Dialog
      visible={visible}
      title={i18n.t('1-Click HTTPS Public URL (gateway)').toString()}
      onCancel={onClose}
      onClose={onClose}
      locale={locale().Dialog}
      style={{ width: 640 }}
      className="quick-gateway-dialog"
      footer={
        <div className="qgw-footer">
          <div>
            {existingGateway && (
              <Button warning onClick={handleRemove} disabled={saving}>
                <AiOutlineDelete style={{ marginRight: 4 }} />
                <Translation>Remove Public URL</Translation>
              </Button>
            )}
          </div>
          <div className="qgw-footer-right">
            <Button onClick={onClose} disabled={saving}>
              <Translation>Cancel</Translation>
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={Boolean(domainError || routeError || loading)}
              onClick={handleSave}
            >
              <Translation>Save Public URL</Translation>
            </Button>
          </div>
        </div>
      }
    >
      <Loading visible={loading} style={{ width: '100%' }}>
        <div className="qgw-body">
          <div className="qgw-intro">
            <AiOutlineGlobal className="qgw-intro-icon" />
            <span>
              <Translation>
                Exposes this component via Cloudflare Tunnel + ingress-nginx with automatic TLS. Re-deploy the
                application after saving to apply.
              </Translation>
            </span>
          </div>

          <div className="qgw-section">
            <div className="qgw-label">
              <Translation>Dev Public Domain</Translation>
            </div>
            <Input
              addonTextBefore="https://"
              value={domain}
              onChange={(v) => setDomain(v)}
              style={{ width: '100%' }}
              placeholder={defaultDomain}
            />
            {!domainError && (
              <div className="qgw-prod-hint">
                <Translation>Auto-rewritten on vela-promote to Production URL</Translation>:{' '}
                <code>https://{prodDomainPreview}</code>
              </div>
            )}
          </div>

          <div className="qgw-section">
            <div className="qgw-head">
              <span className="qgw-label">
                <Translation>HTTP Path → Container Port</Translation>
              </span>
              <Button
                size="small"
                text
                onClick={() => setRoutes((prev) => [...prev, { path: '/api', port: prev[0]?.port || 80 }])}
              >
                <AiOutlinePlus style={{ marginRight: 3 }} />
                <Translation>Add Route</Translation>
              </Button>
            </div>
            <div className="qgw-routes">
              {routes.map((row, idx) => (
                <div key={idx} className="qgw-route-row">
                  <Input
                    value={row.path}
                    addonTextBefore="Path"
                    onChange={(v) => setRoutes((prev) => prev.map((r, i) => (i === idx ? { ...r, path: v } : r)))}
                    style={{ flex: 1 }}
                  />
                  <span className="qgw-arrow">→</span>
                  <NumberPicker
                    min={1}
                    max={65535}
                    value={row.port}
                    onChange={(v) =>
                      setRoutes((prev) => prev.map((r, i) => (i === idx ? { ...r, port: Number(v) || 80 } : r)))
                    }
                    style={{ width: 140 }}
                  />
                  {routes.length > 1 && (
                    <Button
                      size="small"
                      text
                      warning
                      onClick={() => setRoutes((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <AiOutlineDelete />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {(domainError || routeError) && (
            <div className="qgw-error">
              <AiOutlineWarning className="qgw-error-icon" />
              <span>{domainError || routeError}</span>
            </div>
          )}
        </div>
      </Loading>
    </Dialog>
  );
};

export default QuickGatewayDialog;
