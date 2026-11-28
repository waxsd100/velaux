import { connect } from 'dva';
import React, { useEffect, useState } from 'react';

import type { ApplicationComponentBase, ApplicationDetail, LoginUserInfo } from '@velaux/data';
import { getApplicationComponent } from '../../api/application';
import EnvSecretsPanel from '../../components/EnvSecretsPanel';
import { checkPermission } from '../../utils/permission';
import { extractSecretRefs } from '../../utils/serviceAutofill';
import type { ExpectedSecretRef } from '../../utils/serviceAutofill';

type Props = {
  match: { params: { appName: string; envName: string } };
  applicationDetail?: ApplicationDetail;
  components?: ApplicationComponentBase[];
  userInfo?: LoginUserInfo;
};

const ApplicationSecrets: React.FC<Props> = ({ match, applicationDetail, components, userInfo }) => {
  const { appName, envName } = match.params;
  const [expectedSecrets, setExpectedSecrets] = useState<ExpectedSecretRef[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (!appName || !components || components.length === 0) {
      setExpectedSecrets([]);
      return;
    }
    Promise.all(
      components.map((c) =>
        getApplicationComponent(appName, c.name).catch(() => undefined)
      )
    ).then((details) => {
      if (cancelled) {
        return;
      }
      const valid = details.filter(Boolean).map((d: any) => ({
        name: d.name,
        properties: d.properties,
      }));
      setExpectedSecrets(extractSecretRefs(valid));
    });
    return () => {
      cancelled = true;
    };
  }, [appName, components]);

  const projectName = applicationDetail?.project?.name || '';
  const canUpdate = checkPermission(
    { resource: `project:${projectName}/environment:${envName}`, action: 'update' },
    projectName,
    userInfo
  );
  const readOnly = Boolean(applicationDetail?.readOnly) || !canUpdate;
  return (
    <div style={{ padding: '16px 20px' }}>
      <EnvSecretsPanel envName={envName} readOnly={readOnly} expectedSecrets={expectedSecrets} />
    </div>
  );
};

export default connect((store: any) => ({
  applicationDetail: store.application?.applicationDetail,
  components: store.application?.components,
  userInfo: store.user?.userInfo,
}))(ApplicationSecrets);
