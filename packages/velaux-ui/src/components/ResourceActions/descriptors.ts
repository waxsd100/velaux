import type { EnvResourceActionType } from '../../api/env';

export interface ResourceActionDescriptor {
  action: EnvResourceActionType;
  label: string;
  danger?: boolean;
}

export function getResourceActionsForKind(
  kind?: string,
  options?: { cronJobSuspended?: boolean }
): ResourceActionDescriptor[] {
  switch (kind) {
    case 'Pod':
      return [{ action: 'restart-pod', label: 'Restart Pod' }];
    case 'Deployment':
    case 'StatefulSet':
      return [
        { action: 'rollout-restart', label: 'Rollout Restart' },
        { action: 'scale', label: 'Scale Replicas' },
      ];
    case 'DaemonSet':
      return [{ action: 'rollout-restart', label: 'Rollout Restart' }];
    case 'CronJob': {
      const items: ResourceActionDescriptor[] = [{ action: 'trigger-cronjob', label: 'Trigger Job Now' }];
      if (options?.cronJobSuspended === true) {
        items.push({ action: 'resume', label: 'Resume CronJob' });
      } else if (options?.cronJobSuspended === false) {
        items.push({ action: 'suspend', label: 'Suspend CronJob' });
      } else {
        items.push({ action: 'suspend', label: 'Suspend CronJob' });
        items.push({ action: 'resume', label: 'Resume CronJob' });
      }
      return items;
    }
    case 'Job':
      return [
        { action: 'rerun-job', label: 'Rerun Job' },
        { action: 'delete-job', label: 'Delete Job', danger: true },
      ];
    default:
      return [];
  }
}
