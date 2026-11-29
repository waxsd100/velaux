import { Select } from '@alifd/next';
import { connect } from 'dva';
import React, { useEffect, useMemo, useState } from 'react';

import type { ApplicationComponentBase, ApplicationDetail, LoginUserInfo } from '@velaux/data';
import { getApplicationComponent } from '../../api/application';
import { EnvironmentSlot, environmentSlots } from '../../components/EnvironmentSlot';
import EnvSecretsPanel from '../../components/EnvSecretsPanel';
import i18n from '../../i18n';
import { locale } from '../../utils/locale';
import { checkPermission } from '../../utils/permission';
import { extractSecretRefs } from '../../utils/serviceAutofill';
import type { ExpectedSecretRef } from '../../utils/serviceAutofill';

export const UNUSED_SECRET_FILTER = '__unused__';

type Props = {
  match: { params: { appName: string; envName: string } };
  applicationDetail?: ApplicationDetail;
  components?: ApplicationComponentBase[];
  userInfo?: LoginUserInfo;
};

const ApplicationSecrets: React.FC<Props> = ({ match, applicationDetail, components, userInfo }) => {
  const { appName, envName } = match.params;
  const [expectedSecrets, setExpectedSecrets] = useState<ExpectedSecretRef[]>([]);
  const [selectedComponent, setSelectedComponent] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    if (!appName || !components || components.length === 0) {
      setExpectedSecrets([]);
      return;
    }
    Promise.all(components.map((c) => getApplicationComponent(appName, c.name).catch(() => undefined))).then(
      (details) => {
        if (cancelled) {
          return;
        }
        const valid = details.filter(Boolean).map((d: any) => ({
          name: d.name,
          properties: d.properties,
          traits: d.traits,
        }));
        setExpectedSecrets(extractSecretRefs(valid));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [appName, components]);

  const componentLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const comp of components || []) {
      map[comp.name] = comp.alias || comp.name;
    }
    return map;
  }, [components]);

  const filterOptions = useMemo(() => {
    const opts = (components || []).map((comp) => ({
      label: comp.alias || comp.name,
      value: comp.name,
    }));
    if (opts.length > 0) {
      opts.push({
        label: i18n.t('Unreferenced Secrets').toString(),
        value: UNUSED_SECRET_FILTER,
      });
    }
    return opts;
  }, [components]);

  const projectName = applicationDetail?.project?.name || '';
  const canUpdate = checkPermission(
    { resource: `project:${projectName}/environment:${envName}`, action: 'update' },
    projectName,
    userInfo
  );
  const readOnly = Boolean(applicationDetail?.readOnly) || !canUpdate;
  return (
    <div style={{ padding: '16px 20px' }}>
      {filterOptions.length > 0 && (
        <EnvironmentSlot id={environmentSlots.filters}>
          <Select
            locale={locale().Select}
            mode="single"
            value={selectedComponent || undefined}
            onChange={(v: string) => setSelectedComponent(v || '')}
            dataSource={filterOptions}
            label={i18n.t('Component').toString()}
            placeholder={i18n.t('All').toString()}
            hasClear
          />
        </EnvironmentSlot>
      )}
      <EnvSecretsPanel
        envName={envName}
        readOnly={readOnly}
        expectedSecrets={expectedSecrets}
        selectedComponent={selectedComponent}
        componentLabels={componentLabels}
      />
    </div>
  );
};

export default connect((store: any) => ({
  applicationDetail: store.application?.applicationDetail,
  components: store.application?.components,
  userInfo: store.user?.userInfo,
}))(ApplicationSecrets);
