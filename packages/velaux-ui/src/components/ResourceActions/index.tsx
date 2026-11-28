import { Dialog, Message, NumberPicker } from '@alifd/next';
import React, { useEffect, useState } from 'react';

import { performEnvResourceAction } from '../../api/env';
import type { EnvResourceActionResponse, EnvResourceActionType } from '../../api/env';
import i18n from '../../i18n';
import { locale } from '../../utils/locale';
import { Translation } from '../Translation';

export { getResourceActionsForKind } from './descriptors';
export type { ResourceActionDescriptor } from './descriptors';

export function getActionConfirmMessage(action: EnvResourceActionType, kind: string, name: string): string {
  switch (action) {
    case 'restart-pod':
      return i18n
        .t('Restart Pod {{name}}? The Pod will be terminated and recreated by its controller.', { name })
        .toString();
    case 'rollout-restart':
      return i18n.t('Trigger a rolling restart of {{kind}} {{name}}?', { kind, name }).toString();
    case 'trigger-cronjob':
      return i18n.t('Create and run a manual Job from CronJob {{name}} now?', { name }).toString();
    case 'suspend':
      return i18n.t('Suspend scheduled runs for CronJob {{name}}?', { name }).toString();
    case 'resume':
      return i18n.t('Resume scheduled runs for CronJob {{name}}?', { name }).toString();
    case 'rerun-job':
      return i18n.t('Clone and rerun Job {{name}}?', { name }).toString();
    case 'delete-job':
      return i18n.t('Delete Job {{name}} and its Pods?', { name }).toString();
    default:
      return '';
  }
}

export function getActionSuccessToast(res: EnvResourceActionResponse): string {
  switch (res.action) {
    case 'restart-pod':
      return i18n.t('Pod restart requested ({{name}})', { name: res.name }).toString();
    case 'rollout-restart':
      return i18n.t('Rollout restart triggered ({{name}})', { name: res.name }).toString();
    case 'scale':
      return i18n.t('Updated replica count ({{name}})', { name: res.name }).toString();
    case 'trigger-cronjob':
      return i18n
        .t('Triggered Job {{job}} from CronJob {{name}}', {
          job: res.createdResource || '',
          name: res.name,
        })
        .toString();
    case 'suspend':
      return i18n.t('Suspended CronJob ({{name}})', { name: res.name }).toString();
    case 'resume':
      return i18n.t('Resumed CronJob ({{name}})', { name: res.name }).toString();
    case 'rerun-job':
      return i18n
        .t('Created rerun Job {{job}}', {
          job: res.createdResource || res.name,
        })
        .toString();
    case 'delete-job':
      return i18n.t('Deleted Job ({{name}})', { name: res.name }).toString();
    default:
      return res.message;
  }
}

export function confirmAndRunResourceAction(params: {
  envName: string;
  kind: string;
  name: string;
  action: EnvResourceActionType;
  onSuccess?: (res: EnvResourceActionResponse) => void;
}) {
  const { envName, kind, name, action, onSuccess } = params;
  Dialog.confirm({
    type: 'confirm',
    title: i18n.t('Resource Action').toString(),
    content: getActionConfirmMessage(action, kind, name),
    onOk: () => {
      return performEnvResourceAction(envName, { kind, name, action }).then((res) => {
        if (res) {
          Message.success(getActionSuccessToast(res));
          if (onSuccess) {
            onSuccess(res);
          }
        }
      });
    },
    locale: locale().Dialog,
  });
}

export type ScaleTarget = {
  kind: string;
  name: string;
  initialReplicas?: number;
};

type ScaleReplicasDialogProps = {
  visible: boolean;
  envName: string;
  target?: ScaleTarget;
  onClose: () => void;
  onSuccess?: (res: EnvResourceActionResponse) => void;
};

export const ScaleReplicasDialog: React.FC<ScaleReplicasDialogProps> = ({
  visible,
  envName,
  target,
  onClose,
  onSuccess,
}) => {
  const [replicas, setReplicas] = useState<number>(1);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (visible && target) {
      const initial = typeof target.initialReplicas === 'number' ? target.initialReplicas : 1;
      setReplicas(Math.min(20, Math.max(0, initial)));
    }
  }, [visible, target]);

  const handleSave = () => {
    if (!target || !envName) {
      return;
    }
    setSaving(true);
    performEnvResourceAction(envName, {
      kind: target.kind,
      name: target.name,
      action: 'scale',
      replicas,
    })
      .then((res) => {
        if (res) {
          Message.success(getActionSuccessToast(res));
          onClose();
          if (onSuccess) {
            onSuccess(res);
          }
        }
      })
      .finally(() => setSaving(false));
  };

  return (
    <Dialog
      visible={visible}
      title={i18n.t('Scale Replicas').toString()}
      onOk={handleSave}
      onCancel={onClose}
      onClose={onClose}
      okProps={{ loading: saving }}
      locale={locale().Dialog}
      style={{ width: 440 }}
    >
      {target && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 13, color: '#334155' }}>
            <strong>{target.kind}</strong>: <code>{target.name}</code>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span>
              <Translation>Replicas</Translation> (0–20):
            </span>
            <NumberPicker
              min={0}
              max={20}
              step={1}
              value={replicas}
              onChange={(val: number) => {
                if (typeof val === 'number' && Number.isFinite(val)) {
                  setReplicas(val);
                }
              }}
            />
          </div>
          <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
            <Translation>
              Setting 0 temporarily stops Pods while keeping PVCs and Services intact. Note: re-deploying the application will reconcile replicas back to component/trait settings.
            </Translation>
          </div>
        </div>
      )}
    </Dialog>
  );
};
