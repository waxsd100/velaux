import { Select } from '@alifd/next';
import i18n from 'i18next';
import React from 'react';

import { locale } from '../../utils/locale';

type Props = {
  onChange: (value: any) => void;
  secretKeys?: string[];
  suggestedKey?: string;
  value?: any;
  id: string;
  disabled: boolean;
};

class SecretKeySelect extends React.Component<Props> {
  render() {
    const { onChange, value, secretKeys = [], suggestedKey, id, disabled } = this.props;
    const seen = new Set<string>();
    const dataSource: Array<{ label: string; value: string }> = [];

    if (suggestedKey && suggestedKey.trim()) {
      const trimmed = suggestedKey.trim();
      seen.add(trimmed);
      dataSource.push({
        label: secretKeys.includes(trimmed) ? trimmed : `${trimmed} (${i18n.t('Same as env name').toString()})`,
        value: trimmed,
      });
    }

    for (const key of secretKeys) {
      if (key && !seen.has(key)) {
        seen.add(key);
        dataSource.push({ label: key, value: key });
      }
    }

    return (
      <Select.AutoComplete
        locale={locale().Select}
        onChange={(v) => onChange(v === undefined || v === null ? '' : String(v))}
        id={id}
        disabled={disabled}
        value={value || ''}
        hasClear
        filterLocal
        fillProps="value"
        style={{ width: '100%' }}
        placeholder={i18n.t('Please select or input a secret key').toString()}
        dataSource={dataSource}
      />
    );
  }
}

export default SecretKeySelect;
