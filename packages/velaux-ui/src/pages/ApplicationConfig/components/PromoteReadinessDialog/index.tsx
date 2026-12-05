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
import {
  auditApplicationPromoteReadiness,
  buildPromoteCommands,
  detectDefaultShell,
} from '../../../../utils/platformHelpers';
import type { ShellKind } from '../../../../utils/platformHelpers';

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
  const [shell, setShell] = useState<ShellKind>(() => detectDefaultShell());

  const devBinding = useMemo(
    () =>
      (envbinding || []).find((e) => (e.appDeployNamespace || e.targets?.[0]?.cluster?.namespace || e.name).startsWith('dev-')) ||
      envbinding?.[0],
    [envbinding]
  );
  const devEnvName = devBinding?.name || '';
  const devNamespace =
    devBinding?.appDeployNamespace || devBinding?.targets?.[0]?.cluster?.namespace || devEnvName || '';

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
        devNamespace,
        components: detailedComponents.map((c) => ({
          name: c.name,
          componentType: c.type,
          properties: c.properties,
          traits: c.traits,
        })),
        envSecrets,
      }),
    [appName, devEnvName, devNamespace, detailedComponents, envSecrets]
  );

  const fallbackDevNs = appName.startsWith('dev-') ? appName : `dev-${appName}`;
  const promoteScript = useMemo(
    () => buildPromoteCommands(devNamespace || fallbackDevNs, { publicInProd, singleReplica }),
    [devNamespace, fallbackDevNs, publicInProd, singleReplica]
  );

  const copyText = (text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        Message.success(i18n.t('Copied snippet').toString());
      });
    }
  };

  if (!visible) {
    return null;
  }

  return (
    <Dialog
      v2
      visible={visible}
      title={i18n.t('Production Promotion Check & Dev Helper').toString()}
      onCancel={onClose}
      onClose={onClose}
      overflowScroll={true}
      width={780}
      footer={
        <Button type="primary" onClick={onClose}>
          <Translation>Close</Translation>
        </Button>
      }
      locale={locale().Dialog}
      className="promote-readiness-dialog"
    >
      <Loading visible={loading} className="prd-loading">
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
              <div className="prd-section-head">
                <span className="prd-section-title">
                  <Translation>Local Port-Forward in gVisor Sandbox (dev-port-forward.sh)</Translation>
                </span>
                <div className="prd-shell-toggle" role="group" aria-label="Shell">
                  <button
                    type="button"
                    className={`prd-shell-btn ${shell === 'powershell' ? 'is-active' : ''}`}
                    onClick={() => setShell('powershell')}
                  >
                    PowerShell (Windows)
                  </button>
                  <button
                    type="button"
                    className={`prd-shell-btn ${shell === 'bash' ? 'is-active' : ''}`}
                    onClick={() => setShell('bash')}
                  >
                    Bash
                  </button>
                </div>
              </div>
              <div className="prd-cmd-list">
                {report.portForwardCommands.map((pf) => {
                  const cmd = shell === 'powershell' ? pf.powershellCommand : pf.command;
                  return (
                    <div key={`${pf.componentName}-${pf.port}`} className="prd-cmd-row">
                      <code>{cmd}</code>
                      <Button size="small" text className="prd-copy-btn" onClick={() => copyText(cmd)}>
                        <AiOutlineCopy />
                        <Translation>Copy</Translation>
                      </Button>
                    </div>
                  );
                })}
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
                <div className="prd-head-actions">
                  {report.portForwardCommands.length === 0 && (
                    <div className="prd-shell-toggle" role="group" aria-label="Shell">
                      <button
                        type="button"
                        className={`prd-shell-btn ${shell === 'powershell' ? 'is-active' : ''}`}
                        onClick={() => setShell('powershell')}
                      >
                        PowerShell (Windows)
                      </button>
                      <button
                        type="button"
                        className={`prd-shell-btn ${shell === 'bash' ? 'is-active' : ''}`}
                        onClick={() => setShell('bash')}
                      >
                        Bash
                      </button>
                    </div>
                  )}
                  <Button
                    size="small"
                    text
                    className="prd-copy-btn"
                    onClick={() =>
                      copyText(
                        report.secretManagerCommands
                          .map((s) => (shell === 'powershell' ? s.powershellCommand : s.command))
                          .join('\n')
                      )
                    }
                  >
                    <AiOutlineCopy />
                    <Translation>Copy All</Translation>
                  </Button>
                </div>
              </div>
              <div className="prd-cmd-list">
                {report.secretManagerCommands.map((sm) => {
                  const cmd = shell === 'powershell' ? sm.powershellCommand : sm.command;
                  return (
                    <div key={sm.gsmName} className="prd-cmd-row">
                      <code>{cmd}</code>
                      <Button size="small" text className="prd-copy-btn" onClick={() => copyText(cmd)}>
                        <AiOutlineCopy />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Promotion Label & Trigger Commands */}
          <div className="prd-section">
            <div className="prd-section-head">
              <span className="prd-section-title">
                <Translation>Promote to Production Commands (vela-promote)</Translation>
              </span>
              <Button size="small" type="secondary" className="prd-copy-btn" onClick={() => copyText(promoteScript)}>
                <AiOutlineCopy />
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
