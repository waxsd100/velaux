import { Button, Checkbox, Dialog, Loading, Message } from '@alifd/next';
import type { ApplicationComponent, ApplicationComponentBase, EnvBinding } from '@velaux/data';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AiOutlineCheckCircle,
  AiOutlineCloseCircle,
  AiOutlineCopy,
  AiOutlineRocket,
  AiOutlineWarning,
} from 'react-icons/ai';

import { getApplicationComponent } from '../../../../api/application';
import type { EnvSecretItem } from '../../../../api/env';
import { listEnvSecrets } from '../../../../api/env';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { locale } from '../../../../utils/locale';
import { auditApplicationPromoteReadiness, buildPromoteCommands } from '../../../../utils/platformHelpers';

import './index.less';

type Props = {
  visible: boolean;
  appName: string;
  components: ApplicationComponentBase[];
  envbinding?: EnvBinding[];
  onClose: () => void;
};

const PromoteReadinessDialog: React.FC<Props> = ({ visible, appName, components, envbinding, onClose }) => {
  const [loading, setLoading] = useState<boolean>(false);
  const [detailedComponents, setDetailedComponents] = useState<ApplicationComponent[]>([]);
  const [envSecrets, setEnvSecrets] = useState<EnvSecretItem[]>([]);
  const [publicInProd, setPublicInProd] = useState<boolean>(false);
  const [singleReplica, setSingleReplica] = useState<boolean>(false);

  const devEnvName = useMemo(
    () => (envbinding || []).find((e) => e.name.startsWith('dev-'))?.name || envbinding?.[0]?.name || '',
    [envbinding]
  );

  useEffect(() => {
    if (!visible || !appName) {
      return;
    }
    setLoading(true);
    setPublicInProd(false);
    setSingleReplica(false);

    const compPromise = Promise.all(
      (components || []).map((c) => getApplicationComponent(appName, c.name).catch(() => undefined))
    ).then((list) => list.filter(Boolean) as ApplicationComponent[]);

    const secPromise = devEnvName
      ? listEnvSecrets(devEnvName)
          .then((res) => res?.secrets || [])
          .catch(() => [])
      : Promise.resolve([] as EnvSecretItem[]);

    Promise.all([compPromise, secPromise])
      .then(([loadedComps, loadedSecs]) => {
        setDetailedComponents(loadedComps);
        setEnvSecrets(loadedSecs);
      })
      .finally(() => setLoading(false));
  }, [visible, appName, components, devEnvName]);

  const report = useMemo(
    () =>
      auditApplicationPromoteReadiness({
        appName,
        devEnvName,
        components: detailedComponents.map((c) => ({
          name: c.name,
          componentType: c.type,
          properties: c.properties,
          traits: c.traits,
        })),
        envSecrets,
      }),
    [appName, devEnvName, detailedComponents, envSecrets]
  );

  const promoteScript = useMemo(
    () => buildPromoteCommands(devEnvName || `dev-${appName}`, { publicInProd, singleReplica }),
    [devEnvName, appName, publicInProd, singleReplica]
  );

  const copyText = (text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        Message.success(i18n.t('Copied snippet').toString());
      });
    }
  };

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Production Promotion Check & Dev Helper').toString()}
      onCancel={onClose}
      onClose={onClose}
      footer={
        <Button type="primary" onClick={onClose}>
          <Translation>Close</Translation>
        </Button>
      }
      locale={locale().Dialog}
      style={{ width: 780 }}
      className="promote-readiness-dialog"
    >
      <Loading visible={loading} style={{ width: '100%' }}>
        <div className="prd-body">
          {/* 1. Readiness Checklist */}
          <div className="prd-section">
            <div className="prd-section-title">
              <AiOutlineRocket className="prd-title-icon" />
              <Translation>vela-promote Pre-Flight Checklist</Translation>
            </div>
            <div className="prd-checks">
              {report.checks.map((item) => (
                <div key={item.id} className={`prd-check-row is-${item.status}`}>
                  <span className="prd-check-icon">
                    {item.status === 'ok' && <AiOutlineCheckCircle />}
                    {item.status === 'warn' && <AiOutlineWarning />}
                    {item.status === 'error' && <AiOutlineCloseCircle />}
                  </span>
                  <div className="prd-check-text">
                    <div className="prd-check-title">{item.title}</div>
                    <div className="prd-check-detail">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Local gVisor Port-Forward Commands */}
          {report.portForwardCommands.length > 0 && (
            <div className="prd-section">
              <div className="prd-section-title">
                <Translation>Local Port-Forward in gVisor Sandbox (dev-port-forward.sh)</Translation>
              </div>
              <div className="prd-cmd-list">
                {report.portForwardCommands.map((pf) => (
                  <div key={`${pf.componentName}-${pf.port}`} className="prd-cmd-row">
                    <code>{pf.command}</code>
                    <Button size="small" text onClick={() => copyText(pf.command)}>
                      <AiOutlineCopy style={{ marginRight: 3 }} />
                      <Translation>Copy</Translation>
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. GCP Secret Manager Commands */}
          {report.secretManagerCommands.length > 0 && (
            <div className="prd-section">
              <div className="prd-section-head">
                <span className="prd-section-title">
                  <Translation>Production GCP Secret Manager Registration</Translation> (
                  {report.secretManagerCommands.length})
                </span>
                <Button
                  size="small"
                  text
                  onClick={() => copyText(report.secretManagerCommands.map((s) => s.command).join('\n'))}
                >
                  <AiOutlineCopy style={{ marginRight: 3 }} />
                  <Translation>Copy All</Translation>
                </Button>
              </div>
              <div className="prd-cmd-list">
                {report.secretManagerCommands.map((sm) => (
                  <div key={sm.gsmName} className="prd-cmd-row">
                    <code>{sm.command}</code>
                    <Button size="small" text onClick={() => copyText(sm.command)}>
                      <AiOutlineCopy />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Promotion Label & Trigger Commands */}
          <div className="prd-section">
            <div className="prd-section-head">
              <span className="prd-section-title">
                <Translation>Promote to Production Commands (vela-promote)</Translation>
              </span>
              <Button size="small" type="secondary" onClick={() => copyText(promoteScript)}>
                <AiOutlineCopy style={{ marginRight: 4 }} />
                <Translation>Copy Commands</Translation>
              </Button>
            </div>
            <div className="prd-promote-opts">
              <Checkbox checked={publicInProd} onChange={(v) => setPublicInProd(Boolean(v))}>
                <Translation>Expose https://&lt;app&gt;.wax100.io in Production even without Dev gateway</Translation> (
                <code>wax100.io/public=true</code>)
              </Checkbox>
              <Checkbox checked={singleReplica} onChange={(v) => setSingleReplica(Boolean(v))}>
                <Translation>Pin single replica + Recreate strategy (for Discord Bots / stateful workers)</Translation>{' '}
                (<code>wax100.io/single-replica=true</code>)
              </Checkbox>
            </div>
            <pre className="prd-code-block">{promoteScript}</pre>
          </div>
        </div>
      </Loading>
    </Dialog>
  );
};

export default PromoteReadinessDialog;
