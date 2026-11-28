import { connect } from 'dva';
import React from 'react';

import type { ApplicationDetail, LoginUserInfo } from '@velaux/data';
import EnvSecretsPanel from '../../components/EnvSecretsPanel';
import { checkPermission } from '../../utils/permission';

type Props = {
  match: { params: { appName: string; envName: string } };
  applicationDetail?: ApplicationDetail;
  userInfo?: LoginUserInfo;
};

const ApplicationSecrets: React.FC<Props> = ({ match, applicationDetail, userInfo }) => {
  const { envName } = match.params;
  const projectName = applicationDetail?.project?.name || '';
  const canUpdate = checkPermission(
    { resource: `project:${projectName}/environment:${envName}`, action: 'update' },
    projectName,
    userInfo
  );
  const readOnly = Boolean(applicationDetail?.readOnly) || !canUpdate;
  return (
    <div style={{ padding: '16px 20px' }}>
      <EnvSecretsPanel envName={envName} readOnly={readOnly} />
    </div>
  );
};

export default connect((store: any) => ({
  applicationDetail: store.application?.applicationDetail,
  userInfo: store.user?.userInfo,
}))(ApplicationSecrets);
