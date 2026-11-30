import { Select } from '@alifd/next';
import { connect } from 'dva';
import i18n from 'i18next';
import React from 'react';

import { listEnvSecrets } from '../../api/env';
import type { EnvSecretItem } from '../../api/env';
import { listCloudResourceSecrets } from '../../api/observation';
import type { Secret } from '@velaux/data';
import { locale } from '../../utils/locale';

type Props = {
  onChange: (value: any) => void;
  setKeys: (keys: string[], userTriggered?: boolean) => void;
  value?: any;
  id: string;
  appNamespace?: string;
  appName?: string;
  project?: string;
  envName?: string;
  envSecrets?: EnvSecretItem[];
  disabled: boolean;
};

type State = {
  cloudSecrets?: Secret[];
  fetchedEnvSecrets?: EnvSecretItem[];
};

@connect((store: any) => {
  return { ...store.uischema };
})
class SecretSelect extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {};
  }

  componentDidMount = async () => {
    this.loadSecrets();
    this.syncKeysForValue(this.props.value, false);
  };

  componentDidUpdate(prevProps: Props) {
    if (prevProps.envName !== this.props.envName || prevProps.appNamespace !== this.props.appNamespace) {
      this.loadSecrets();
    }
    if (prevProps.envSecrets !== this.props.envSecrets || prevProps.value !== this.props.value) {
      this.syncKeysForValue(this.props.value, false);
    }
  }

  mergedSecrets = (): EnvSecretItem[] => {
    const byName = new Map<string, Set<string>>();
    const addSecret = (name?: string, keys?: string[]) => {
      const trimmed = (name || '').trim();
      if (!trimmed) {
        return;
      }
      const existing = byName.get(trimmed) || new Set<string>();
      for (const k of keys || []) {
        if (k) {
          existing.add(k);
        }
      }
      byName.set(trimmed, existing);
    };

    for (const s of this.props.envSecrets || []) {
      addSecret(s.name, s.keys);
    }
    for (const s of this.state.fetchedEnvSecrets || []) {
      addSecret(s.name, s.keys);
    }
    for (const secret of this.state.cloudSecrets || []) {
      const syncAlias = secret?.metadata?.labels?.['app.oam.dev/sync-alias'];
      if (syncAlias) {
        addSecret(syncAlias, 'data' in secret && secret.data ? Object.keys(secret.data) : []);
      }
    }

    return Array.from(byName.entries()).map(([name, keys]) => ({
      name,
      keys: Array.from(keys).sort(),
    }));
  };

  getSecretKeys = (name?: string): string[] => {
    if (!name) {
      return [];
    }
    const found = this.mergedSecrets().find((s) => s.name === name);
    return found ? found.keys : [];
  };

  syncKeysForValue = (val: any, userTriggered: boolean) => {
    const strVal = typeof val === 'string' ? val : '';
    const keys = this.getSecretKeys(strVal);
    this.props.setKeys(keys, userTriggered);
  };

  onChange = (value: any) => {
    const nextVal = value === undefined || value === null ? '' : String(value);
    this.props.onChange(nextVal);
    this.syncKeysForValue(nextVal, true);
  };

  loadSecrets = () => {
    const { envName, envSecrets, appNamespace, project } = this.props;
    if (envName && (!envSecrets || envSecrets.length === 0)) {
      listEnvSecrets(envName)
        .then((res) => {
          if (res && Array.isArray(res.secrets)) {
            this.setState({ fetchedEnvSecrets: res.secrets }, () => {
              this.syncKeysForValue(this.props.value, false);
            });
          }
        })
        .catch(() => {});
    }
    if (appNamespace) {
      listCloudResourceSecrets({ appNs: appNamespace, project: project || '' })
        .then((res) => {
          if (res && Array.isArray(res.secrets) && res.secrets.length > 0) {
            this.setState({ cloudSecrets: res.secrets }, () => {
              this.syncKeysForValue(this.props.value, false);
            });
          }
        })
        .catch(() => {});
    }
  };

  render() {
    const { value, id, disabled, appName } = this.props;
    const secrets = this.mergedSecrets();
    const dataSource: Array<{ label: string; value: string }> = secrets.map((s) => ({
      label: s.keys.length > 0 ? `${s.name} (${s.keys.length})` : s.name,
      value: s.name,
    }));

    if (appName) {
      const defaultSecretName = `${appName}-secret`;
      if (!secrets.some((s) => s.name === defaultSecretName)) {
        dataSource.push({
          label: `${defaultSecretName} (${i18n.t('New Secret').toString()})`,
          value: defaultSecretName,
        });
      }
    }

    return (
      <Select.AutoComplete
        locale={locale().Select}
        onChange={this.onChange}
        value={value || ''}
        id={id}
        disabled={disabled}
        hasClear
        filterLocal
        fillProps="value"
        style={{ width: '100%' }}
        placeholder={i18n.t('Please select or input a secret name').toString()}
        dataSource={dataSource}
      />
    );
  }
}

export default SecretSelect;
