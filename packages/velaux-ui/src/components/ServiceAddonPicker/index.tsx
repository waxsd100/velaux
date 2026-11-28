import React from 'react';
import { AiOutlineCheck } from 'react-icons/ai';

import { Translation } from '../Translation';
import { SERVICE_ADDONS } from '../../utils/serviceAutofill';
import type { ServiceKind } from '../../utils/serviceAutofill';

import './index.less';

type Props = {
  kind: ServiceKind;
  selectedAddons: string[];
  onChangeAddons: (next: string[]) => void;
  maxGridHeight?: number;
};

const SERVICE_ADDON_TITLES: Partial<Record<ServiceKind, string>> = {
  mysql: 'MySQL 8.0 Plugins & Extensions',
  mariadb: 'MariaDB 11 Plugins & Engines',
  redis: 'Redis Modules & Extensions',
  valkey: 'Valkey Modules & Extensions',
  mongodb: 'MongoDB 8 Features & Options',
  rabbitmq: 'RabbitMQ 4 Built-in Plugins',
  meilisearch: 'Meilisearch Feature Flags',
  nats: 'NATS 2 Features & Options',
};

const SERVICE_ADDON_NOTES: Partial<Record<ServiceKind, string>> = {
  mariadb: 'MariaDB 11.8 includes native VECTOR type & HNSW vector index out of the box without extra plugins.',
  rabbitmq: 'rabbitmq_management (:15672) and rabbitmq_prometheus (:15692) are enabled by default.',
  mysql: 'Official InnoDB full-text ngram, JSON, Spatial GIS, and CTEs are included in mysql:8.0.',
};

const ServiceAddonPicker: React.FC<Props> = ({
  kind,
  selectedAddons,
  onChangeAddons,
  maxGridHeight = 230,
}) => {
  const addons = SERVICE_ADDONS[kind] || [];
  if (addons.length === 0) {
    return null;
  }

  const toggleAddon = (id: string) => {
    if (selectedAddons.includes(id)) {
      onChangeAddons(selectedAddons.filter((item) => item !== id));
    } else {
      onChangeAddons([...selectedAddons, id]);
    }
  };

  const titleKey = SERVICE_ADDON_TITLES[kind] || 'Extensions & Plugins';
  const noteKey = SERVICE_ADDON_NOTES[kind];

  return (
    <div className="svc-addon-picker">
      <div className="svc-addon-header">
        <div className="svc-addon-title-row">
          <span className="svc-addon-title">
            <Translation>{titleKey}</Translation>
          </span>
          {selectedAddons.length > 0 && (
            <span className="svc-addon-count">
              {selectedAddons.length} <Translation>selected</Translation>
            </span>
          )}
        </div>
        {selectedAddons.length > 0 && (
          <button type="button" className="svc-addon-clear" onClick={() => onChangeAddons([])}>
            <Translation>Clear</Translation>
          </button>
        )}
      </div>

      <div className="svc-addon-grid" style={{ maxHeight: maxGridHeight }}>
        {addons.map((addon) => {
          const checked = selectedAddons.includes(addon.id);
          return (
            <button
              key={addon.id}
              type="button"
              className={`svc-addon-chip ${checked ? 'selected' : ''}`}
              onClick={() => toggleAddon(addon.id)}
            >
              <span className={`svc-addon-checkbox ${checked ? 'checked' : ''}`}>
                {checked && <AiOutlineCheck />}
              </span>
              <div className="svc-addon-info">
                <div className="svc-addon-name-row">
                  <code className="svc-addon-name">{addon.name}</code>
                  <span className="svc-addon-badge">{addon.badge}</span>
                </div>
                <div className="svc-addon-desc">
                  <Translation>{addon.summaryKey}</Translation>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {noteKey && (
        <div className="svc-addon-note">
          <Translation>{noteKey}</Translation>
        </div>
      )}
    </div>
  );
};

export default ServiceAddonPicker;
