import { Dialog, Message } from '@alifd/next';

import { deleteApplication } from '../api/application';
import i18n from '../i18n';
import type { APIError } from './errors';
import { handleError } from './errors';
import { locale } from './locale';

const ERR_APP_REFUSED_DELETE = 10019;

/**
 * Deletes an application, and if refused because it is still deployed (BusinessCode 10019),
 * offers a 1-click confirmation dialog to recycle all deployed Dev resources and delete the application.
 */
export function deleteApplicationWithConfirm(appName: string, onSuccess: () => void) {
  deleteApplication({ name: appName }, true)
    .then((re) => {
      if (re) {
        Message.success(i18n.t('Application deleted successfully').toString());
        onSuccess();
      }
    })
    .catch((err: APIError) => {
      if (err && err.BusinessCode === ERR_APP_REFUSED_DELETE) {
        Dialog.confirm({
          type: 'confirm',
          title: i18n.t('Recycle Deployed Resources & Delete Application').toString(),
          content: i18n
            .t(
              'This application is currently deployed. Recycle all deployed resources (Pods, Services, PVCs) in Dev environments and delete the application?'
            )
            .toString(),
          locale: locale().Dialog,
          onOk: () =>
            deleteApplication({ name: appName, force: true }).then((res) => {
              if (res) {
                Message.success(i18n.t('Application deleted successfully').toString());
                onSuccess();
              }
            }),
        });
        return;
      }
      if (err) {
        handleError(err);
      }
    });
}
