import { expect } from 'chai';

import { getResourceActionsForKind } from '../../components/ResourceActions/descriptors';

describe('getResourceActionsForKind', () => {
  it('returns Pod restart action for Pod', () => {
    expect(getResourceActionsForKind('Pod')).to.deep.equal([{ action: 'restart-pod', label: 'Restart Pod' }]);
  });

  it('returns rollout-restart and scale for Deployment and StatefulSet', () => {
    for (const kind of ['Deployment', 'StatefulSet']) {
      expect(getResourceActionsForKind(kind).map((a) => a.action)).to.deep.equal(['rollout-restart', 'scale']);
    }
  });

  it('returns rollout-restart only for DaemonSet', () => {
    expect(getResourceActionsForKind('DaemonSet').map((a) => a.action)).to.deep.equal(['rollout-restart']);
  });

  it('adapts CronJob actions to suspend state when known', () => {
    expect(getResourceActionsForKind('CronJob').map((a) => a.action)).to.deep.equal([
      'trigger-cronjob',
      'suspend',
      'resume',
    ]);
    expect(getResourceActionsForKind('CronJob', { cronJobSuspended: false }).map((a) => a.action)).to.deep.equal([
      'trigger-cronjob',
      'suspend',
    ]);
    expect(getResourceActionsForKind('CronJob', { cronJobSuspended: true }).map((a) => a.action)).to.deep.equal([
      'trigger-cronjob',
      'resume',
    ]);
  });

  it('returns rerun-job and danger delete-job for Job', () => {
    expect(getResourceActionsForKind('Job')).to.deep.equal([
      { action: 'rerun-job', label: 'Rerun Job' },
      { action: 'delete-job', label: 'Delete Job', danger: true },
    ]);
  });

  it('returns empty actions for non-workload kinds', () => {
    for (const kind of ['Service', 'Ingress', 'PersistentVolumeClaim', 'Secret', 'ConfigMap', undefined]) {
      expect(getResourceActionsForKind(kind)).to.deep.equal([]);
    }
  });
});
