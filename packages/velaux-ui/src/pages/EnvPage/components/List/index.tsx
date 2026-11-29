import { ColumnProps } from '@alifd/next/types/table';
import { Table, Message, Dialog, Checkbox } from '@alifd/next';
import { Link } from 'dva/router';
import React, { Component } from 'react';
import { RowAction } from '../../../../components/RowAction';
import { AiOutlineDelete, AiOutlineEdit, AiOutlineLock } from 'react-icons/ai';

import {
  deleteApplication,
  deleteApplicationEnvbinding,
  getApplicationEnvbinding,
  getApplicationList,
  recycleApplicationEnvbinding,
} from '../../../../api/application';
import { deleteEnv } from '../../../../api/env';
import { AliasName } from '../../../../components/AliasName';
import EnvSecretsPanel from '../../../../components/EnvSecretsPanel';
import { Chip } from '../../../../components/ResourceCard';
import Permission from '../../../../components/Permission';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import './index.less';
import type { ApplicationBase, Env, EnvBinding, NameAlias, Project, LoginUserInfo } from '@velaux/data';
import type { APIError } from '../../../../utils/errors';
import { handleError } from '../../../../utils/errors';
import { locale } from '../../../../utils/locale';
import { checkPermission } from '../../../../utils/permission';

const ERR_ENV_HAS_APPS = 11005;
const ERR_APP_NOT_DEPLOYED = 10031;

type Props = {
  list?: Env[];
  updateEnvList: () => void;
  userInfo?: LoginUserInfo;
  changeISEdit: (param: boolean, record: Env) => void;
};

type State = {
  showEnvAppList?: boolean;
  envName?: string;
  secretsEnv?: Env;
};

class TableList extends Component<Props, State> {
  state: State = {};

  cascadeDeleteEnvApps = async (record: Env, apps: ApplicationBase[], deleteNamespace?: boolean) => {
    const envName = record.name || '';
    for (const app of apps) {
      const ebRes: { envBindings?: EnvBinding[] } | undefined = await getApplicationEnvbinding({ appName: app.name });
      const bindings = ebRes?.envBindings || [];
      if (bindings.length <= 1) {
        const deleted = await deleteApplication({ name: app.name, force: true });
        if (!deleted) {
          return;
        }
      } else {
        try {
          await recycleApplicationEnvbinding({ appName: app.name, envName }, true);
        } catch (recycleErr: any) {
          const apiErr = recycleErr as APIError;
          if (!apiErr || apiErr.BusinessCode !== ERR_APP_NOT_DEPLOYED) {
            handleError(apiErr);
            return;
          }
        }
        const unbound = await deleteApplicationEnvbinding({ appName: app.name, envName });
        if (!unbound) {
          return;
        }
      }
    }
    const re = await deleteEnv({ name: envName, deleteNamespace });
    if (re) {
      Message.success(i18n.t('Environment deleted successfully').toString());
      this.props.updateEnvList();
    }
  };

  canDeleteDevNamespace = (nsName: string) => {
    if (!nsName.startsWith('dev-')) {
      return false;
    }
    const { userInfo } = this.props;
    return (
      checkPermission({ resource: 'target:*', action: 'delete' }, '', userInfo) &&
      checkPermission({ resource: 'cluster:local/namespace:*', action: 'delete' }, '', userInfo)
    );
  };

  canCleanupEnvApps = (projectName?: string) => {
    if (!projectName) {
      return false;
    }
    const { userInfo } = this.props;
    return (
      checkPermission({ resource: `project:${projectName}/application:*`, action: 'delete' }, projectName, userInfo) &&
      checkPermission(
        { resource: `project:${projectName}/application:*/envBinding:*`, action: 'recycle' },
        projectName,
        userInfo
      ) &&
      checkPermission(
        { resource: `project:${projectName}/application:*/envBinding:*`, action: 'delete' },
        projectName,
        userInfo
      )
    );
  };

  onDelete = (record: Env, deleteNamespace?: boolean) => {
    const envName = record.name || '';
    deleteEnv({ name: envName, deleteNamespace }, true)
      .then((re) => {
        if (re) {
          Message.success(i18n.t('Environment deleted successfully').toString());
          this.props.updateEnvList();
        }
      })
      .catch(async (err: APIError) => {
        if (err && err.BusinessCode === ERR_ENV_HAS_APPS && this.canCleanupEnvApps(record.project?.name)) {
          const appRes: { applications?: ApplicationBase[] } | undefined = await getApplicationList({
            env: envName,
            project: record.project?.name,
          });
          const apps = appRes?.applications || [];
          if (apps.length > 0) {
            const appNames = apps.map((a) => (a.alias ? `${a.alias} (${a.name})` : a.name)).join(', ');
            const nsName = record.namespace || '';
            const canDeleteNs = this.canDeleteDevNamespace(nsName);
            let cascadeNs = canDeleteNs && (deleteNamespace !== undefined ? deleteNamespace : true);
            Dialog.confirm({
              type: 'confirm',
              title: i18n.t('Clean Up Applications & Delete Environment').toString(),
              content: (
                <div>
                  <div>
                    {i18n
                      .t(
                        'Environment "{{env}}" still contains applications ({{apps}}). Recycle their deployed resources in this Dev environment, remove them, and delete the environment?',
                        { env: record.alias || envName, apps: appNames }
                      )
                      .toString()}
                  </div>
                  {canDeleteNs && (
                    <div style={{ marginTop: 10 }}>
                      <Checkbox
                        defaultChecked={cascadeNs}
                        onChange={(checked) => {
                          cascadeNs = Boolean(checked);
                        }}
                      >
                        {i18n
                          .t('Also delete exclusive Delivery Target and Kubernetes Namespace ({{ns}})', { ns: nsName })
                          .toString()}
                      </Checkbox>
                    </div>
                  )}
                </div>
              ),
              locale: locale().Dialog,
              onOk: () => this.cascadeDeleteEnvApps(record, apps, cascadeNs),
            });
            return;
          }
        }
        if (err) {
          handleError(err);
        }
      });
  };
  onEdit = (record: Env) => {
    this.props.changeISEdit(true, record);
  };

  showEnvAppList = (envName: string) => {
    this.setState({ showEnvAppList: true, envName: envName });
  };

  openSecrets = (record: Env) => {
    this.setState({ secretsEnv: record });
  };

  getColumns = (): Array<ColumnProps & { key: string }> => {
    return [
      {
        key: 'name',
        title: <Translation>Name</Translation>,
        dataIndex: 'name',
        width: '200px',
        cell: (v: string, i: number, env: Env) => {
          return (
            <AliasName
              name={env.name}
              alias={env.alias}
              onClick={() => {
                this.showEnvAppList(v);
              }}
            />
          );
        },
      },
      {
        key: 'project',
        title: <Translation>Project</Translation>,
        dataIndex: 'project',
        width: '100px',
        cell: (v: Project) => {
          if (v && v.name) {
            return <Link to={`/projects/${v.name}/summary`}>{v.alias || v.name}</Link>;
          } else {
            return null;
          }
        },
      },
      {
        key: 'namespace',
        title: <Translation>Namespace</Translation>,
        dataIndex: 'namespace',
        width: '120px',
        cell: (v: string) => {
          return <span>{v}</span>;
        },
      },
      {
        key: 'description',
        title: <Translation>Description</Translation>,
        dataIndex: 'description',
        cell: (v: string) => {
          return <span>{v}</span>;
        },
      },
      {
        key: 'targets',
        title: <Translation>Targets</Translation>,
        dataIndex: 'targets',
        cell: (v: NameAlias[], i: number, record: Env) => {
          return (
            <span className="env-list-targets">
              {v?.map((target: NameAlias) => {
                const label = target.alias ? target.alias : target.name;
                const canList = checkPermission(
                  { resource: `target:*`, action: 'list' },
                  record.project.name,
                  this.props.userInfo
                );
                return <Chip key={target.name + i}>{canList ? <Link to="/targets">{label}</Link> : label}</Chip>;
              })}
            </span>
          );
        },
      },
      {
        key: 'operation',
        title: <Translation>Actions</Translation>,
        dataIndex: 'operation',
        width: '220px',
        cell: (v: string, i: number, record: Env) => {
          return (
            <div>
              <Permission
                request={{
                  resource: `project:${record.project.name}/environment:${record.name}`,
                  action: 'list',
                }}
                project={record.project.name}
              >
                <RowAction
                  icon={<AiOutlineLock />}
                  label="Secrets"
                  onClick={() => {
                    this.openSecrets(record);
                  }}
                />
              </Permission>
              <Permission
                request={{
                  resource: `project:${record.project.name}/environment:${record.name}`,
                  action: 'update',
                }}
                project={record.project.name}
              >
                <RowAction
                  icon={<AiOutlineEdit />}
                  label="Edit"
                  onClick={() => {
                    this.onEdit(record);
                  }}
                />
              </Permission>
              <Permission
                request={{
                  resource: `project:${record.project.name}/environment:${record.name}`,
                  action: 'delete',
                }}
                project={record.project.name}
              >
                <RowAction
                  icon={<AiOutlineDelete />}
                  label="Remove"
                  danger
                  onClick={() => {
                    const nsName = record.namespace || '';
                    const canDeleteNs = this.canDeleteDevNamespace(nsName);
                    let deleteNs = canDeleteNs;
                    Dialog.confirm({
                      type: 'confirm',
                      content: (
                        <div>
                          <div>
                            <Translation>Unrecoverable after deletion, are you sure to delete it?</Translation>
                          </div>
                          {canDeleteNs && (
                            <div style={{ marginTop: 10 }}>
                              <Checkbox
                                defaultChecked
                                onChange={(checked) => {
                                  deleteNs = Boolean(checked);
                                }}
                              >
                                {i18n
                                  .t('Also delete exclusive Delivery Target and Kubernetes Namespace ({{ns}})', {
                                    ns: nsName,
                                  })
                                  .toString()}
                              </Checkbox>
                            </div>
                          )}
                        </div>
                      ),
                      onOk: () => {
                        this.onDelete(record, deleteNs);
                      },
                      locale: locale().Dialog,
                    });
                  }}
                />
              </Permission>
            </div>
          );
        },
      },
    ];
  };

  render() {
    const { Column } = Table;
    const columns = this.getColumns();
    const { list, userInfo } = this.props;
    const { secretsEnv } = this.state;
    const canUpdateSecrets = secretsEnv
      ? checkPermission(
          {
            resource: `project:${secretsEnv.project.name}/environment:${secretsEnv.name}`,
            action: 'update',
          },
          secretsEnv.project.name,
          userInfo
        )
      : false;
    return (
      <div className="table-env-list margin-top-20">
        <Table
          locale={locale().Table}
          className="customTable"
          size="medium"
          style={{ minWidth: '1200px' }}
          dataSource={list}
          loading={false}
        >
          {columns.map((col) => (
            <Column {...col} key={col.key} align={'left'} />
          ))}
        </Table>
        <Dialog
          visible={Boolean(secretsEnv)}
          title={
            secretsEnv
              ? `${i18n.t('Secrets').toString()} — ${secretsEnv.alias || secretsEnv.name}`
              : i18n.t('Secrets').toString()
          }
          footer={false}
          onCancel={() => this.setState({ secretsEnv: undefined })}
          onClose={() => this.setState({ secretsEnv: undefined })}
          locale={locale().Dialog}
          style={{ width: 820 }}
        >
          {secretsEnv && <EnvSecretsPanel envName={secretsEnv.name} readOnly={!canUpdateSecrets} />}
        </Dialog>
      </div>
    );
  }
}

export default TableList;
