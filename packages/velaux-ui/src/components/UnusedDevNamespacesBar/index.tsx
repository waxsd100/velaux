import { Button, Dialog, Message } from '@alifd/next';
import React, { useCallback, useEffect, useState } from 'react';
import { AiOutlineDelete } from 'react-icons/ai';

import type { LoginUserInfo } from '@velaux/data';
import type { UnusedDevNamespaceItem } from '../../api/cluster';
import { deleteClusterNamespace, listUnusedDevNamespaces } from '../../api/cluster';
import i18n from '../../i18n';
import { locale } from '../../utils/locale';
import { checkPermission } from '../../utils/permission';
import { Translation } from '../Translation';

interface Props {
  userInfo?: LoginUserInfo;
  refreshTrigger?: number;
}

export const UnusedDevNamespacesBar: React.FC<Props> = ({ userInfo, refreshTrigger }) => {
  const [items, setItems] = useState<UnusedDevNamespaceItem[]>([]);
  const [busy, setBusy] = useState(false);

  const canDelete = checkPermission({ resource: 'cluster:local/namespace:*', action: 'delete' }, '', userInfo);

  const load = useCallback(() => {
    if (!canDelete) {
      return;
    }
    listUnusedDevNamespaces('local').then((res) => {
      setItems(res?.namespaces || []);
    });
  }, [canDelete]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  if (!canDelete || items.length === 0) {
    return null;
  }

  const confirmDeleteOne = (nsName: string) => {
    Dialog.confirm({
      type: 'confirm',
      title: i18n.t('Delete Unused Dev Namespace').toString(),
      content: i18n
        .t(
          'Delete Kubernetes Namespace "{{ns}}"? Any remaining Secrets or resources inside this Dev namespace will also be permanently deleted.',
          { ns: nsName }
        )
        .toString(),
      locale: locale().Dialog,
      onOk: async () => {
        setBusy(true);
        try {
          const re = await deleteClusterNamespace({ cluster: 'local', namespace: nsName });
          if (re) {
            Message.success(i18n.t('Namespace "{{ns}}" deleted', { ns: nsName }).toString());
            load();
          }
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const confirmDeleteAll = () => {
    const names = items.map((i) => i.name).join(', ');
    Dialog.confirm({
      type: 'confirm',
      title: i18n.t('Delete All Unused Dev Namespaces').toString(),
      content: i18n
        .t('Delete all unused Dev Kubernetes Namespaces ({{names}})?', { names })
        .toString(),
      locale: locale().Dialog,
      onOk: async () => {
        setBusy(true);
        try {
          for (const item of items) {
            const re = await deleteClusterNamespace({ cluster: 'local', namespace: item.name });
            if (!re) {
              break;
            }
          }
          Message.success(i18n.t('Deleted unused Dev namespaces').toString());
          load();
        } finally {
          setBusy(false);
        }
      },
    });
  };

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '10px 14px',
        marginBottom: 14,
        borderRadius: 6,
        border: '1px solid #f5d89a',
        background: '#fffbe6',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <strong style={{ color: '#874d00', fontSize: 13 }}>
          <Translation>Unused Dev Namespaces remaining in cluster:</Translation>
        </strong>
        {items.map((ns) => (
          <Button
            key={ns.name}
            size="small"
            warning
            disabled={busy}
            onClick={() => confirmDeleteOne(ns.name)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <AiOutlineDelete />
            <span>
              {ns.name} (<Translation>Delete Namespace</Translation>)
            </span>
          </Button>
        ))}
      </div>
      {items.length > 1 && (
        <Button size="small" type="primary" warning disabled={busy} onClick={confirmDeleteAll}>
          <Translation>Delete All Unused Namespaces</Translation>
        </Button>
      )}
    </div>
  );
};

export default UnusedDevNamespacesBar;
