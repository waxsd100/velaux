import { Button, Dialog, Field, Form, Input, Message, Radio, Select, Switch } from '@alifd/next';
import React, { useEffect, useRef, useState } from 'react';

import type { Env, UserProject } from '@velaux/data';
import { createApplication } from '../../../../api/application';
import { createEnv, getEnvs } from '../../../../api/env';
import { createTarget, getTarget } from '../../../../api/target';
import { Translation } from '../../../../components/Translation';
import KV from '../../../../extends/KV';
import i18n from '../../../../i18n';
import { checkName } from '../../../../utils/common';
import { validatePlatformAppName } from '../../../../utils/platformHelpers';
import { useCapabilities } from '../../../../utils/useCapabilities';
import type { NewServiceValues } from './request';
import { newServiceRequest } from './request';
import './index.less';

type Props = {
  projects?: UserProject[];
  // project fixes the tenant, as on a tenant's own page.
  project?: string;
  onClose: () => void;
  onCreated: (name: string) => void;
};

// NewServiceDialog creates an application with no component: who and where it
// is, and how it is kept. Its components, sources and policies are added on its
// own page, which opens once it is created.
export const NewServiceDialog = (props: Props) => {
  const caps = useCapabilities();
  const writableProjects = (props.projects || []).filter((p) => p.name !== 'production');
  const selectableProjects = writableProjects.length > 0 ? writableProjects : props.projects || [];
  const field = Field.useField({
    values: {
      project: props.project || selectableProjects[0]?.name,
      envs: [],
      expressions: false,
      labels: {},
      annotations: {},
      paused: false,
      resyncInterval: '',
      workflowMode: 'StepByStep',
    },
  });
  const [envs, setEnvs] = useState<Env[]>([]);
  const [autoCreateDevEnv, setAutoCreateDevEnv] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const lastAutoSelectedEnvRef = useRef<string>('');

  const project = field.getValue('project') as string;
  const rawAppName = ((field.getValue('name') as string) || '').trim();
  const nameProblem = validatePlatformAppName(rawAppName);
  const isValidAppSlug = Boolean(rawAppName) && checkName.test(rawAppName) && !nameProblem;
  const candidateDevEnv = isValidAppSlug ? `dev-${rawAppName}` : '';
  const matchingExistingDevEnv = candidateDevEnv ? envs.find((e) => e.name === candidateDevEnv) : undefined;
  const chosenEnvs = (field.getValue('envs') as string[]) || [];

  useEffect(() => {
    if (!project) {
      setEnvs([]);
      return;
    }
    getEnvs({ project }).then((res: any) => {
      const loaded: Env[] = res?.envs || [];
      setEnvs(loaded);
    });
  }, [project]);

  // If `dev-<app>` already exists when typing `name` and no env is manually picked, pre-select it once.
  useEffect(() => {
    if (!matchingExistingDevEnv) {
      lastAutoSelectedEnvRef.current = '';
      return;
    }
    if (chosenEnvs.length === 0 && lastAutoSelectedEnvRef.current !== matchingExistingDevEnv.name) {
      lastAutoSelectedEnvRef.current = matchingExistingDevEnv.name;
      field.setValue('envs', [matchingExistingDevEnv.name]);
    }
  }, [matchingExistingDevEnv, chosenEnvs.length, field]);

  const ensureDedicatedDevEnv = async (appName: string, alias?: string, targetProject?: string): Promise<string> => {
    const devName = `dev-${appName}`;
    const proj = targetProject || 'develop';
    const displayAlias = `${alias || appName} Dev`;

    // 1. Reuse existing Delivery Target `dev-<app>` if present, otherwise create it (+ Dev Namespace).
    const existingTargetsRes: any = await getTarget({ project: proj }).catch(() => undefined);
    const existingTargets: any[] = existingTargetsRes?.targets || [];
    const hasTarget = existingTargets.some((t) => t && t.name === devName);
    if (!hasTarget) {
      await createTarget({
        name: devName,
        alias: displayAlias,
        description: `Dedicated Dev target for ${appName}`,
        project: proj,
        cluster: {
          clusterName: 'local',
          namespace: devName,
        },
      } as any);
    }

    // 2. Reuse existing Environment `dev-<app>` if present, otherwise create it.
    const hasEnv = envs.some((e) => e.name === devName);
    if (!hasEnv) {
      await createEnv({
        name: devName,
        alias: displayAlias,
        description: `Dedicated Dev environment for ${appName}`,
        project: proj,
        namespace: devName,
        targets: [devName],
      });
    }

    return devName;
  };

  const submit = () => {
    field.validate(async (errors: any, values: any) => {
      if (errors) {
        return;
      }
      setSaving(true);
      try {
        const finalValues: NewServiceValues = { ...(values as NewServiceValues) };
        const selectedEnvs = Array.isArray(finalValues.envs) ? finalValues.envs : [];
        if (selectedEnvs.length === 0 && autoCreateDevEnv && finalValues.project !== 'production') {
          const createdEnvName = await ensureDedicatedDevEnv(
            finalValues.name.trim(),
            finalValues.alias?.trim(),
            finalValues.project
          );
          finalValues.envs = [createdEnvName];
        }
        const res = await createApplication(newServiceRequest(finalValues));
        if (res) {
          Message.success(i18n.t('Application created').toString());
          props.onCreated(finalValues.name);
        }
      } finally {
        setSaving(false);
      }
    });
  };

  const { init } = field;
  const showAutoEnvBanner = project !== 'production' && chosenEnvs.length === 0;

  return (
    <Dialog
      v2
      visible
      width={760}
      title={<Translation>New Application</Translation>}
      onClose={props.onClose}
      footer={
        <div className="new-service-footer">
          <Button onClick={props.onClose}>
            <Translation>Cancel</Translation>
          </Button>
          <Button type="primary" loading={saving} onClick={submit}>
            <Translation>Create</Translation>
          </Button>
        </div>
      }
    >
      <Form field={field} labelAlign="top" fullWidth className="new-service">
        <div className="new-service-grid">
          <Form.Item label={<Translation>Name</Translation>} required>
            <Input
              {...init('name', {
                rules: [
                  { required: true, message: i18n.t('Give the application a name').toString() },
                  { pattern: checkName, message: i18n.t('Lower case letters, digits and hyphens').toString() },
                  {
                    validator: (_rule: any, val: string, cb: (err?: string) => void) => {
                      const err = validatePlatformAppName(val);
                      cb(err);
                    },
                  },
                ],
              })}
              placeholder="e.g. robopolis"
              maxLength={49}
            />
          </Form.Item>
          <Form.Item label={<Translation>Alias</Translation>}>
            <Input {...init('alias')} maxLength={64} />
          </Form.Item>
        </div>
        <Form.Item label={<Translation>Description</Translation>}>
          <Input.TextArea {...init('description')} maxLength={256} rows={2} />
        </Form.Item>
        <div className="new-service-grid">
          <Form.Item label={<Translation>Project</Translation>} required>
            <Select
              {...init('project', { rules: [{ required: true, message: i18n.t('Choose a project').toString() }] })}
              disabled={!!props.project}
              dataSource={selectableProjects.map((p) => ({ value: p.name, label: p.alias || p.name }))}
              onChange={(v: string) => {
                lastAutoSelectedEnvRef.current = '';
                field.setValue('project', v);
                field.setValue('envs', []);
              }}
            />
          </Form.Item>
          <Form.Item
            label={<Translation>Environment</Translation>}
            help={<Translation>Leave empty to auto-create dedicated dev-&lt;app&gt; environment below</Translation>}
          >
            <Select
              {...init('envs')}
              mode="multiple"
              hasClear
              dataSource={envs.map((e) => ({ value: e.name, label: e.alias ? `${e.alias} (${e.name})` : e.name }))}
              placeholder={
                candidateDevEnv && autoCreateDevEnv
                  ? `${candidateDevEnv} (${i18n.t('Auto-create').toString()})`
                  : i18n.t('Choose').toString()
              }
            />
          </Form.Item>
        </div>

        {showAutoEnvBanner && (
          <div className="new-service-auto-env">
            <div className="new-service-auto-env-main">
              <Switch size="small" checked={autoCreateDevEnv} onChange={(v) => setAutoCreateDevEnv(Boolean(v))} />
              <span className="new-service-auto-env-label">
                <Translation>Auto-create dedicated Dev Target, Environment & Namespace</Translation>
                {candidateDevEnv && <code>{candidateDevEnv}</code>}
              </span>
            </div>
            {autoCreateDevEnv && isValidAppSlug && (
              <div className="new-service-auto-env-meta">
                <span>
                  Namespace: <code>{candidateDevEnv}</code>
                </span>
                <span>
                  Dev URL: <code>https://{candidateDevEnv}.wax100.io</code>
                </span>
                <span>
                  Prod URL: <code>https://{rawAppName}.wax100.io</code>
                </span>
              </div>
            )}
          </div>
        )}

        <div className="new-service-section">
          <Translation>Settings</Translation>
        </div>
        <div className="new-service-grid">
          <Form.Item
            label={<Translation>Expressions</Translation>}
            help={<Translation>Let properties read sources, context and other components with $( )</Translation>}
          >
            <Switch {...init('expressions', { valueName: 'checked' })} />
          </Form.Item>
          <Form.Item label={<Translation>Workflow mode</Translation>}>
            <Radio.Group
              {...init('workflowMode')}
              dataSource={[
                { value: 'StepByStep', label: i18n.t('Step by step').toString() },
                { value: 'DAG', label: 'DAG' },
              ]}
            />
          </Form.Item>
          <Form.Item
            label={<Translation>Start paused</Translation>}
            help={<Translation>Deploy it, but leave the controller from reconciling it until resumed</Translation>}
          >
            <Switch {...init('paused', { valueName: 'checked' })} />
          </Form.Item>
          {/* A controller before KubeVela 1.11 ignores a resync interval. */}
          {caps.reconcileInterval && (
            <Form.Item
              label={<Translation>Resync interval</Translation>}
              help={
                <Translation>How often the controller reconciles it, such as 5m; the default when empty</Translation>
              }
            >
              <Input
                {...init('resyncInterval', {
                  rules: [
                    {
                      pattern: /^\s*(([0-9]+(\.[0-9]+)?(h|m|s))+)?\s*$/,
                      message: i18n.t('A duration such as 10m or 1h').toString(),
                    },
                  ],
                })}
                placeholder="5m"
              />
            </Form.Item>
          )}
        </div>
        <Form.Item label={<Translation>Labels</Translation>}>
          <KV {...init('labels')} id="new-service-labels" disabled={false} />
        </Form.Item>
        <Form.Item label={<Translation>Annotations</Translation>}>
          <KV {...init('annotations')} id="new-service-annotations" disabled={false} />
        </Form.Item>
      </Form>
    </Dialog>
  );
};
