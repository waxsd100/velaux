import { Button, Table, Tag } from '@alifd/next';
import { Link } from 'dva/router';
import * as yaml from 'js-yaml';
import * as React from 'react';
import { HiOutlineNewspaper, HiOutlineRefresh } from 'react-icons/hi';
import { v4 as uuid } from 'uuid';

import type { ResourceObject, ResourceTreeNode } from '@velaux/data';
import { listEnvResourceEvents } from '../../../../api/env';
import type { EnvResourceActionType, EnvResourceEventItem } from '../../../../api/env';
import { detailResource } from '../../../../api/observation';
import DefinitionCode from '../../../../components/DefinitionCode';
import DrawerWithFooter from '../../../../components/Drawer';
import Empty from '../../../../components/Empty';
import { If } from '../../../../components/If';
import {
  ScaleReplicasDialog,
  confirmAndRunResourceAction,
  getResourceActionsForKind,
} from '../../../../components/ResourceActions';
import type { ScaleTarget } from '../../../../components/ResourceActions';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import { momentDate } from '../../../../utils/common';
import { locale } from '../../../../utils/locale';

type ResourceProps = {
  resource: ResourceTreeNode;
  // project is the application's, which the resource is read as.
  project: string;
  appName?: string;
  envName?: string;
  readOnly?: boolean;
  initialTab?: 'yaml' | 'events';
  onActionSuccess?: () => void;
  onClose: () => void;
};

function loadResource(resource: ResourceTreeNode, project: string, setResource: any) {
  if (resource.name && resource.kind && resource.apiVersion) {
    detailResource({
      project,
      name: resource.name,
      namespace: resource.namespace,
      kind: resource.kind,
      apiVersion: resource.apiVersion,
      cluster: resource.cluster || 'local',
    }).then((res?: { resource: ResourceObject }) => {
      if (res && res.resource) {
        if (res.resource.metadata) {
          delete res.resource.metadata.managedFields;
        }
        setResource(res.resource);
      } else {
        setResource(null);
      }
    });
  }
}

export function nodeKey(resource: ResourceTreeNode, sep = '-') {
  return [resource.cluster || '', resource.kind || '', resource.namespace, resource.name].join(sep);
}

export const ShowResource = (props: ResourceProps) => {
  const [resource, setResource] = React.useState<ResourceObject | null | undefined>(undefined);
  const [activeTab, setActiveTab] = React.useState<'yaml' | 'events'>(props.initialTab || 'yaml');
  const [events, setEvents] = React.useState<EnvResourceEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = React.useState<boolean>(false);
  const [writable, setWritable] = React.useState<boolean>(false);
  const [scaleTarget, setScaleTarget] = React.useState<ScaleTarget | undefined>(undefined);
  const [containerId] = React.useState(() => uuid());

  React.useEffect(() => {
    if (props.initialTab) {
      setActiveTab(props.initialTab);
    }
  }, [props.initialTab, props.resource]);

  const reloadAll = React.useCallback(() => {
    loadResource(props.resource, props.project, setResource);
    if (props.envName && props.resource.kind && props.resource.name) {
      setEventsLoading(true);
      listEnvResourceEvents(
        props.envName,
        {
          kind: props.resource.kind,
          name: props.resource.name,
        },
        true
      )
        .then((res) => {
          if (res) {
            setEvents(res.events || []);
            setWritable(Boolean(res.writable));
          }
        })
        .finally(() => setEventsLoading(false));
    }
  }, [props.resource, props.project, props.envName]);

  React.useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const rawSpec = (resource as any)?.spec;
  const cronJobSuspended =
    props.resource.kind === 'CronJob' && typeof rawSpec?.suspend === 'boolean' ? Boolean(rawSpec.suspend) : undefined;
  const currentReplicas = typeof rawSpec?.replicas === 'number' ? rawSpec.replicas : 1;

  const canOperate = Boolean(props.envName && writable && !props.readOnly);
  const actions = canOperate ? getResourceActionsForKind(props.resource.kind, { cronJobSuspended }) : [];

  const handleAction = (action: EnvResourceActionType) => {
    if (!props.envName || !props.resource.kind || !props.resource.name) {
      return;
    }
    if (action === 'scale') {
      setScaleTarget({
        kind: props.resource.kind,
        name: props.resource.name,
        initialReplicas: currentReplicas,
      });
      return;
    }
    confirmAndRunResourceAction({
      envName: props.envName,
      kind: props.resource.kind,
      name: props.resource.name,
      action,
      onSuccess: () => {
        reloadAll();
        if (props.onActionSuccess) {
          props.onActionSuccess();
        }
      },
    });
  };

  return (
    <React.Fragment>
      <DrawerWithFooter title={nodeKey(props.resource, '/')} placement="right" width={720} onClose={props.onClose}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 12,
            paddingBottom: 10,
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <Button
              size="small"
              type={activeTab === 'yaml' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('yaml')}
            >
              YAML
            </Button>
            {props.envName && (
              <Button
                size="small"
                type={activeTab === 'events' ? 'primary' : 'secondary'}
                onClick={() => setActiveTab('events')}
              >
                <Translation>Events</Translation>
                {events.length > 0 ? ` (${events.length})` : ''}
              </Button>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {props.resource.kind === 'Pod' && props.appName && props.envName && (
              <Link to={`/applications/${props.appName}/envbinding/${props.envName}/logs?pod=${props.resource.name}`}>
                <Button size="small" type="secondary">
                  <HiOutlineNewspaper style={{ marginRight: 4 }} />
                  <Translation>View Logs</Translation>
                </Button>
              </Link>
            )}
            {actions.map((act) => (
              <Button
                key={act.action}
                size="small"
                type={act.danger ? 'normal' : 'secondary'}
                warning={Boolean(act.danger)}
                onClick={() => handleAction(act.action)}
              >
                <Translation>{act.label}</Translation>
              </Button>
            ))}
            <Button size="small" onClick={reloadAll} loading={eventsLoading} title={i18n.t('Refresh').toString()}>
              <HiOutlineRefresh />
            </Button>
          </div>
        </div>

        {activeTab === 'yaml' && (
          <>
            <If condition={resource}>
              <div id={containerId} style={{ height: 'calc(100vh - 165px)' }}>
                <DefinitionCode
                  id={containerId + 'content'}
                  containerId={containerId}
                  language={'yaml'}
                  readOnly={true}
                  value={resource ? yaml.dump(resource) : ''}
                />
              </div>
            </If>
            <If condition={resource === undefined}>
              <Empty message={i18n.t('Loading the resource').toString()} />
            </If>
            <If condition={resource === null}>
              <Empty message={i18n.t('Resource not found').toString()} />
            </If>
          </>
        )}

        {activeTab === 'events' && (
          <div>
            {!eventsLoading && events.length === 0 ? (
              <Empty message={i18n.t('No recent Kubernetes events for this resource').toString()} />
            ) : (
              <Table
                locale={locale().Table}
                size="small"
                dataSource={events.map((ev, idx) => ({ ...ev, _idx: idx }))}
                loading={eventsLoading}
                primaryKey="_idx"
              >
                <Table.Column
                  title={<Translation>Event Type</Translation>}
                  width="150px"
                  cell={(_v: any, _i: number, record: EnvResourceEventItem) => (
                    <div>
                      <Tag size="small" color={record.type === 'Warning' ? 'orange' : 'blue'}>
                        {record.type || 'Normal'}
                      </Tag>
                      <div style={{ marginTop: 4, fontWeight: 500, fontSize: 12 }}>{record.reason}</div>
                    </div>
                  )}
                />
                <Table.Column
                  title={<Translation>Last Seen</Translation>}
                  width="155px"
                  cell={(_v: any, _i: number, record: EnvResourceEventItem) => (
                    <div style={{ fontSize: 12 }}>
                      <div>{record.lastTimestamp ? momentDate(record.lastTimestamp) : '-'}</div>
                      {record.count > 1 && <div style={{ color: '#64748b' }}>x{record.count}</div>}
                    </div>
                  )}
                />
                <Table.Column
                  title={<Translation>Message</Translation>}
                  dataIndex="message"
                  cell={(v: string) => <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{v}</div>}
                />
              </Table>
            )}
          </div>
        )}
      </DrawerWithFooter>

      {props.envName && (
        <ScaleReplicasDialog
          visible={Boolean(scaleTarget)}
          envName={props.envName}
          target={scaleTarget}
          onClose={() => setScaleTarget(undefined)}
          onSuccess={() => {
            reloadAll();
            if (props.onActionSuccess) {
              props.onActionSuccess();
            }
          }}
        />
      )}
    </React.Fragment>
  );
};
