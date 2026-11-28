import { Input, Switch } from '@alifd/next';
import React, { useMemo, useState } from 'react';
import { AiOutlineCheck, AiOutlineSearch } from 'react-icons/ai';

import i18n from '../../i18n';
import { Translation } from '../Translation';
import { POSTGRES_EXTENSIONS, normalizePostgresExtensions } from '../../utils/serviceAutofill';
import type { PostgresExtensionCategory } from '../../utils/serviceAutofill';

import './index.less';

type ExtCategoryFilter = 'all' | 'ai_search' | 'geo' | 'queue_api' | 'ops' | 'types';

const PG_EXT_CATEGORIES: Array<{ id: ExtCategoryFilter; labelKey: string; matches: PostgresExtensionCategory[] }> = [
  { id: 'all', labelKey: 'All', matches: ['ai', 'search', 'geo', 'queue_api', 'ops', 'types'] },
  { id: 'ai_search', labelKey: 'AI & Search', matches: ['ai', 'search'] },
  { id: 'geo', labelKey: 'Geospatial', matches: ['geo'] },
  { id: 'queue_api', labelKey: 'Queue & API', matches: ['queue_api'] },
  { id: 'ops', labelKey: 'Ops & Analytics', matches: ['ops'] },
  { id: 'types', labelKey: 'Types & IDs', matches: ['types'] },
];

type Props = {
  selectedExtensions: string[];
  onChangeExtensions: (next: string[]) => void;
  enablePgStatStatements: boolean;
  onChangePgStatStatements: (enabled: boolean) => void;
  maxGridHeight?: number;
};

const PostgresExtensionPicker: React.FC<Props> = ({
  selectedExtensions,
  onChangeExtensions,
  enablePgStatStatements,
  onChangePgStatStatements,
  maxGridHeight = 220,
}) => {
  const [pgExtFilter, setPgExtFilter] = useState<ExtCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredPgExtensions = useMemo(() => {
    const activeCat = PG_EXT_CATEGORIES.find((c) => c.id === pgExtFilter) || PG_EXT_CATEGORIES[0];
    const q = searchQuery.trim().toLowerCase();
    return POSTGRES_EXTENSIONS.filter((ext) => {
      if (!activeCat.matches.includes(ext.category)) {
        return false;
      }
      if (!q) {
        return true;
      }
      const desc = i18n.t(ext.summaryKey).toString().toLowerCase();
      return (
        ext.name.includes(q) ||
        (ext.badge || '').toLowerCase().includes(q) ||
        ext.summaryKey.toLowerCase().includes(q) ||
        desc.includes(q)
      );
    });
  }, [pgExtFilter, searchQuery]);

  const toggleExtension = (extName: string) => {
    if (selectedExtensions.includes(extName)) {
      const dependents = new Set(
        POSTGRES_EXTENSIONS.filter((e) => e.requires?.includes(extName)).map((e) => e.name)
      );
      onChangeExtensions(selectedExtensions.filter((name) => name !== extName && !dependents.has(name)));
      return;
    }
    onChangeExtensions(normalizePostgresExtensions([...selectedExtensions, extName]));
  };

  return (
    <div className="pg-ext-picker">
      <div className="pg-ext-picker-header">
        <div className="pg-ext-picker-title-row">
          <span className="pg-ext-picker-title">
            <Translation>PostgreSQL 18 Extensions</Translation>
          </span>
          <code className="pg-ext-picker-ann">wax100.io/postgres-extensions</code>
          {selectedExtensions.length > 0 && (
            <span className="pg-ext-picker-count">
              {selectedExtensions.length} <Translation>selected</Translation>
            </span>
          )}
        </div>
        {selectedExtensions.length > 0 && (
          <button
            type="button"
            className="pg-ext-clear-btn"
            onClick={() => onChangeExtensions([])}
          >
            <Translation>Clear</Translation>
          </button>
        )}
      </div>

      <div className="pg-ext-picker-toolbar">
        <div className="pg-ext-picker-tabs">
          {PG_EXT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`pg-ext-tab ${pgExtFilter === cat.id ? 'active' : ''}`}
              onClick={() => setPgExtFilter(cat.id)}
            >
              <Translation>{cat.labelKey}</Translation>
            </button>
          ))}
        </div>
        <Input
          size="small"
          hasClear
          innerBefore={<AiOutlineSearch className="pg-ext-search-icon" />}
          placeholder={i18n.t('Filter extensions...').toString()}
          value={searchQuery}
          onChange={(v) => setSearchQuery(v)}
          className="pg-ext-search"
        />
      </div>

      {filteredPgExtensions.length === 0 ? (
        <div className="pg-ext-empty">
          <Translation>No matching extensions found</Translation>
        </div>
      ) : (
        <div className="pg-ext-picker-grid" style={{ maxHeight: maxGridHeight }}>
          {filteredPgExtensions.map((ext) => {
            const checked = selectedExtensions.includes(ext.name);
            return (
              <button
                key={ext.name}
                type="button"
                className={`pg-ext-chip ${checked ? 'selected' : ''}`}
                onClick={() => toggleExtension(ext.name)}
              >
                <span className={`pg-ext-checkbox ${checked ? 'checked' : ''}`}>
                  {checked && <AiOutlineCheck />}
                </span>
                <div className="pg-ext-info">
                  <div className="pg-ext-name-row">
                    <code className="pg-ext-name">{ext.name}</code>
                    {ext.badge && <span className="pg-ext-badge">{ext.badge}</span>}
                  </div>
                  <div className="pg-ext-desc">
                    <Translation>{ext.summaryKey}</Translation>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="pg-ext-picker-footer">
        <label className="pg-ext-toggle-chip">
          <Switch
            size="small"
            checked={enablePgStatStatements}
            onChange={(v) => onChangePgStatStatements(v)}
          />
          <span>
            <Translation>Enable pg_stat_statements (query performance monitoring)</Translation>
          </span>
        </label>
        <div className="pg-ext-contrib-note">
          <Translation>Built-in contrib extensions ready without annotations:</Translation>{' '}
          <code>pg_trgm</code>, <code>pgcrypto</code>, <code>citext</code>, <code>hstore</code>,{' '}
          <code>uuid-ossp</code>, <code>ltree</code>
        </div>
      </div>
    </div>
  );
};

export default PostgresExtensionPicker;
