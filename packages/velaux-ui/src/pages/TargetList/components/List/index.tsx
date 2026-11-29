import { Table, Message, Dialog, Checkbox } from '@alifd/next';
import React, { Component } from 'react';
import { RowAction } from '../../../../components/RowAction';
import { AiOutlineDelete, AiOutlineEdit } from 'react-icons/ai';

import { deleteTarget } from '../../../../api/target';
import Permission from '../../../../components/Permission';
import { Translation } from '../../../../components/Translation';
import i18n from '../../../../i18n';
import './index.less';
import type { LoginUserInfo, Project, Target } from '@velaux/data';
import { locale } from '../../../../utils/locale';
import { checkPermission } from '../../../../utils/permission';

import { Link } from 'dva/router';

type Props = {
  list?: Target[];
  userInfo?: LoginUserInfo;
  updateTargetList: () => void;
  changeISEdit: (param: boolean, record: Target) => void;
};

class TableList extends Component<Props> {
  onDelete = (record: Target, deleteNamespace?: boolean) => {
    return deleteTarget({ name: record.name || '', deleteNamespace }).then((re) => {
      if (re) {
        Message.success(i18n.t('target delete success').toString());
        this.props.updateTargetList();
      }
    });
  };

  onEdit = (record: Target) => {
    this.props.changeISEdit(true, record);
  };

  getColumns = () => {
    return [
      {
        key: 'name',
        title: <Translation>Name</Translation>,
        dataIndex: 'name',
        cell: (v: string) => {
          return <span>{v}</span>;
        },
      },
      {
        key: 'alias',
        title: <Translation>Alias</Translation>,
        dataIndex: 'alias',
        cell: (v: string) => {
          return <span>{v}</span>;
        },
      },
      {
        key: 'project',
        title: <Translation>Project</Translation>,
        dataIndex: 'project',
        cell: (v: Project) => {
          if (v && v.name) {
            return <Link to={`/projects/${v.name}/summary`}>{v && v.name}</Link>;
          } else {
            return null;
          }
        },
      },
      {
        key: 'clusterName/namespace',
        title: <Translation>Cluster/Namespace</Translation>,
        dataIndex: 'clusterName/CloudProvider',
        cell: (v: string, i: number, record: Target) => {
          return (
            <span>
              {record?.clusterAlias ? record?.clusterAlias : record?.cluster?.clusterName}/{record?.cluster?.namespace}
            </span>
          );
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
        key: 'operation',
        title: <Translation>Actions</Translation>,
        dataIndex: 'operation',
        width: '200px',
        cell: (v: string, i: number, record: Target) => {
          return (
            <div>
              <Permission request={{ resource: `target:${record.name}`, action: 'update' }} project={''}>
                <RowAction
                  icon={<AiOutlineEdit />}
                  label="Edit"
                  onClick={() => {
                    this.onEdit(record);
                  }}
                />
              </Permission>
              <Permission request={{ resource: `target:${record.name}`, action: 'delete' }} project={''}>
                <RowAction
                  icon={<AiOutlineDelete />}
                  label="Remove"
                  danger
                  onClick={() => {
                    const nsName = record?.cluster?.namespace || '';
                    const isLocal = !record?.cluster?.clusterName || record.cluster.clusterName === 'local';
                    const hasNsDeletePerm = checkPermission(
                      { resource: 'cluster:local/namespace:*', action: 'delete' },
                      '',
                      this.props.userInfo
                    );
                    const canDeleteNs = isLocal && nsName.startsWith('dev-') && hasNsDeletePerm;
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
                                {i18n.t('Also delete Kubernetes Namespace ({{ns}})', { ns: nsName }).toString()}
                              </Checkbox>
                            </div>
                          )}
                        </div>
                      ),
                      onOk: () => this.onDelete(record, deleteNs),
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
    const { list } = this.props;
    return (
      <div className="table-delivery-list margin-top-20">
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
      </div>
    );
  }
}

export default TableList;
