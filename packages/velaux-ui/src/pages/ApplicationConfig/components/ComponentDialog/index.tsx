import { Grid, Field, Form, Message, Button, Input, Select, Card, Loading } from '@alifd/next';
import { connect } from 'dva';
import { Link } from 'dva/router';
import _ from 'lodash';
import React from 'react';

import {
  createApplicationComponent,
  updateComponentProperties,
  getApplicationComponent,
  getExpressionEnv,
  setExpressionOptIn,
} from '../../../../api/application';
import { listEnvSecrets, upsertEnvSecret } from '../../../../api/env';
import type { EnvSecretItem } from '../../../../api/env';
import type { ExpressionContext } from '../../../../components/UISchema';
import type { ExpressionEnv } from '../../../../extends/ExpressionEditor';
import { detailComponentDefinition } from '../../../../api/definitions';
import { VersionSelect } from '../../../../components/VersionSelect';
import { joinType, splitType } from '../../../../utils/definitionVersion';
import { AwaitingType } from '../../../../components/AwaitingType';
import ModalWithFooter from '../../../../components/ModalWithFooter';
import { Translation } from '../../../../components/Translation';
import DefinitionPropertiesForm from '../../../../components/DefinitionPropertiesForm';
import { propertiesRule } from '../../../../utils/definitionPlugin';
import i18n from '../../../../i18n';
import type {
  DefinitionDetail,
  Trait,
  ApplicationComponent,
  ApplicationComponentConfig,
  ApplicationComponentBase,
  EnvBinding,
} from '@velaux/data';
import { checkName } from '../../../../utils/common';
import { locale } from '../../../../utils/locale';
import { transComponentDefinitions } from '../../../../utils/utils';
import {
  buildEnvRefCatalog,
  countEnvReferencesInList,
  mergeResolvedEnvVars,
  resolveEnvList,
} from '../../../../utils/envRefs';
import type { EnvRefCatalog, EnvRefComponentInput } from '../../../../utils/envRefs';
import { detectPlaintextSecretEnvVars } from '../../../../utils/platformHelpers';
import {
  SERVICE_ADDONS,
  SERVICE_CATALOG,
  detectDatabaseServices,
  detectServiceKindForComponent,
  extractSecretRefs,
  hasConfigurableExtensions,
  hasPgStatStatementsArg,
  mergeEnvVars,
  parsePostgresExtensionsFromTraits,
  parseServiceAddonsFromProperties,
} from '../../../../utils/serviceAutofill';
import type { DetectedService, EnvVarEntry } from '../../../../utils/serviceAutofill';
import EnvRefEditorDialog from '../EnvRefEditorDialog';
import SecretKeyRefDialog from '../SecretKeyRefDialog';
import ServiceExtensionsDialog from '../ServiceExtensionsDialog';

import './index.less';
import '../ComponentList/index.less';
import {
  AiOutlineAppstoreAdd,
  AiOutlineKey,
  AiOutlineLink,
  AiOutlineLock,
  AiOutlinePlus,
  AiOutlineSwap,
  AiOutlineWarning,
} from 'react-icons/ai';
import type { ComponentDependency } from '@velaux/data';
import type { DependencyItem } from '../../../../utils/dependencies';

import { dependsOnOptions } from '../ComponentList/model';

import Permission from '../../../../components/Permission';
import { If } from '../../../../components/If';
import { BiCodeBlock, BiLaptop } from 'react-icons/bi';

type Props = {
  appName?: string;
  project: string;
  componentName?: string;
  isEditComponent: boolean;
  temporaryTraitList: Trait[];
  componentDefinitions: [];
  components: ApplicationComponentBase[];
  envbinding?: EnvBinding[];
  onComponentOK: () => void;
  onComponentClose: () => void;
  dispatch?: any;
  // deployed says the application has been deployed, which is when its
  // immutable parameters lock.
  deployed?: boolean;
  // dependencies are the component's, both ways, as the deployed Application
  // reports them.
  dependencies?: DependencyItem[];
  // dependencyEdges are every component's dependencies the Application reports.
  dependencyEdges?: ComponentDependency[];
};

type State = {
  // propertiesValid is whether the properties form can be saved as it stands.
  propertiesValid?: boolean;
  expressionEnv?: ExpressionEnv;
  definitionDetail?: DefinitionDetail;
  isCreateComponentLoading: boolean;
  isUpdateComponentLoading: boolean;
  editComponent?: ApplicationComponent;
  loading: boolean;
  propertiesMode: string;
  propertiesVersion: number;
  siblingComponents: EnvRefComponentInput[];
  detectedServices: DetectedService[];
  envSecrets: EnvSecretItem[];
  devEnvName: string;
  selectedSecretName: string;
  visibleServiceExtensions: boolean;
  visibleEnvRefEditor: boolean;
  visibleSecretKeyRefDialog: boolean;
  migratingPlaintextSecrets: boolean;
};

@connect()
class ComponentDialog extends React.Component<Props, State> {
  field: Field;
  uiSchemaRef: React.RefObject<DefinitionPropertiesForm>;
  constructor(props: Props) {
    super(props);
    this.field = new Field(this);
    this.state = {
      isCreateComponentLoading: false,
      isUpdateComponentLoading: false,
      loading: true,
      propertiesMode: 'native',
      propertiesVersion: 0,
      siblingComponents: [],
      detectedServices: [],
      envSecrets: [],
      devEnvName: '',
      selectedSecretName: '',
      visibleServiceExtensions: false,
      visibleEnvRefEditor: false,
      visibleSecretKeyRefDialog: false,
      migratingPlaintextSecrets: false,
    };
    this.uiSchemaRef = React.createRef();
  }

  mergeSecretsForUISchema = (liveSecrets: EnvSecretItem[], siblings: EnvRefComponentInput[]): EnvSecretItem[] => {
    const byName = new Map<string, Set<string>>();
    for (const s of liveSecrets) {
      if (!s || !s.name) {
        continue;
      }
      byName.set(s.name, new Set(s.keys || []));
    }
    const currentProps = this.field.getValue('properties') || this.state.editComponent?.properties;
    const scanTargets: any[] = [...siblings];
    if (currentProps) {
      scanTargets.push({ name: this.props.componentName || 'current', properties: currentProps });
    }
    for (const ref of extractSecretRefs(scanTargets)) {
      const existing = byName.get(ref.secretName) || new Set<string>();
      for (const k of ref.keys) {
        existing.add(k);
      }
      byName.set(ref.secretName, existing);
    }
    return Array.from(byName.entries()).map(([name, keys]) => ({
      name,
      keys: Array.from(keys).sort(),
    }));
  };

  syncSecretsToUISchemaStore = (liveSecrets: EnvSecretItem[], siblings: EnvRefComponentInput[], devEnv: string) => {
    const { dispatch } = this.props;
    if (!dispatch) {
      return;
    }
    dispatch({ type: 'uischema/setEnvName', payload: devEnv });
    dispatch({
      type: 'uischema/setEnvSecrets',
      payload: this.mergeSecretsForUISchema(liveSecrets, siblings),
    });
  };

  loadAutofillSources = async () => {
    const { appName, components, componentName, envbinding } = this.props;
    const devEnv = (envbinding || []).find((e) => e.name.startsWith('dev-'))?.name || envbinding?.[0]?.name || '';
    this.setState({ devEnvName: devEnv });
    this.syncSecretsToUISchemaStore(this.state.envSecrets, this.state.siblingComponents, devEnv);

    if (appName && Array.isArray(components) && components.length > 0) {
      const siblings = components.filter((c) => c.name !== componentName);
      Promise.all(siblings.map((c) => getApplicationComponent(appName, c.name).catch(() => undefined))).then(
        (details) => {
          const valid: EnvRefComponentInput[] = details.filter(Boolean).map((d: any) => ({
            name: d.name,
            alias: d.alias,
            description: d.description,
            properties: d.properties,
          }));
          this.setState(
            {
              siblingComponents: valid,
              detectedServices: detectDatabaseServices(valid),
            },
            () => {
              this.syncSecretsToUISchemaStore(this.state.envSecrets, valid, devEnv);
            }
          );
        }
      );
    }
    if (devEnv) {
      listEnvSecrets(devEnv)
        .then((res) => {
          if (res && Array.isArray(res.secrets)) {
            const nonEmpty = res.secrets.filter((s) => s.keys && s.keys.length > 0);
            this.setState(
              {
                envSecrets: nonEmpty,
                selectedSecretName: nonEmpty[0]?.name || '',
              },
              () => {
                this.syncSecretsToUISchemaStore(nonEmpty, this.state.siblingComponents, devEnv);
              }
            );
          }
        })
        .catch(() => {});
    }
  };

  getEnvRefCatalog = (): EnvRefCatalog => {
    return buildEnvRefCatalog(
      this.state.siblingComponents,
      this.mergeSecretsForUISchema(this.state.envSecrets, this.state.siblingComponents),
      this.props.appName
    );
  };

  applyAutoFillEnvVars = (additions: EnvVarEntry[], sourceLabel: string) => {
    const current = this.field.getValue('properties');
    const baseProps: Record<string, any> = current && typeof current === 'object' ? _.cloneDeep(current) : {};
    const { merged, addedCount } = mergeEnvVars(baseProps.env, additions);
    if (addedCount === 0) {
      Message.notice(i18n.t('All environment variables from this source are already set').toString());
      return;
    }
    baseProps.env = merged;
    this.field.setValue('properties', baseProps);
    this.setState((prev) => ({ propertiesVersion: prev.propertiesVersion + 1 }));
    Message.success(`${i18n.t('Auto-filled environment variables').toString()}: ${sourceLabel} (+${addedCount})`);
  };

  handleApplySecretKeyRefs = (result: { env: EnvVarEntry[]; overwrite: boolean; secretName: string }) => {
    const current = this.field.getValue('properties');
    const baseProps: Record<string, any> = current && typeof current === 'object' ? _.cloneDeep(current) : {};
    const { merged, addedCount, updatedCount } = mergeResolvedEnvVars(baseProps.env, result.env, result.overwrite);
    baseProps.env = merged;
    this.field.setValue('properties', baseProps);
    this.setState(
      (prev) => ({
        visibleSecretKeyRefDialog: false,
        propertiesVersion: prev.propertiesVersion + 1,
      }),
      () => {
        this.syncSecretsToUISchemaStore(this.state.envSecrets, this.state.siblingComponents, this.state.devEnvName);
      }
    );
    const parts: string[] = [];
    if (addedCount > 0) {
      parts.push(`+${addedCount}`);
    }
    if (updatedCount > 0) {
      parts.push(`↻${updatedCount}`);
    }
    Message.success(
      `${i18n.t('Added secretKeyRef environment variables').toString()}: ${result.secretName}${
        parts.length > 0 ? ` (${parts.join(', ')})` : ''
      }`
    );
  };

  handleApplyEnvRefEditor = (result: {
    env: EnvVarEntry[];
    overwrite: boolean;
    referencedComponents: string[];
    addDependsOn: boolean;
  }) => {
    const current = this.field.getValue('properties');
    const baseProps: Record<string, any> = current && typeof current === 'object' ? _.cloneDeep(current) : {};
    const { merged, addedCount, updatedCount } = mergeResolvedEnvVars(baseProps.env, result.env, result.overwrite);
    baseProps.env = merged;
    this.field.setValue('properties', baseProps);

    if (result.addDependsOn && result.referencedComponents.length > 0) {
      const existingDeps: string[] = Array.isArray(this.field.getValue('dependsOn'))
        ? this.field.getValue('dependsOn')
        : [];
      const nextDeps = Array.from(new Set([...existingDeps, ...result.referencedComponents]));
      this.field.setValue('dependsOn', nextDeps);
    }

    this.setState((prev) => ({
      visibleEnvRefEditor: false,
      propertiesVersion: prev.propertiesVersion + 1,
    }));

    const parts: string[] = [];
    if (addedCount > 0) {
      parts.push(`+${addedCount}`);
    }
    if (updatedCount > 0) {
      parts.push(`↻${updatedCount}`);
    }
    Message.success(
      `${i18n.t('Applied resolved environment variables').toString()}${
        parts.length > 0 ? ` (${parts.join(', ')})` : ''
      }`
    );
  };

  resolvePropertiesEnvRefs = (rawProperties: any): { ok: boolean; properties: any; resolvedCount: number } => {
    if (!rawProperties || typeof rawProperties !== 'object' || !Array.isArray(rawProperties.env)) {
      return { ok: true, properties: rawProperties, resolvedCount: 0 };
    }
    if (countEnvReferencesInList(rawProperties.env) === 0) {
      return { ok: true, properties: rawProperties, resolvedCount: 0 };
    }
    const res = resolveEnvList(rawProperties.env, this.getEnvRefCatalog());
    if (res.unresolved.length > 0) {
      const details = res.unresolved
        .slice(0, 3)
        .map((u) => `${u.envName}: ${u.raw} (${u.reason})`)
        .join('; ');
      Message.error({
        duration: 6000,
        title: i18n.t('Unresolved reference variables').toString(),
        content: details,
      });
      return { ok: false, properties: rawProperties, resolvedCount: 0 };
    }
    const nextProps = _.cloneDeep(rawProperties);
    nextProps.env = res.env;
    return { ok: true, properties: nextProps, resolvedCount: res.resolvedCount };
  };

  handleResolveInlineRefs = () => {
    const current = this.field.getValue('properties');
    const outcome = this.resolvePropertiesEnvRefs(current);
    if (!outcome.ok) {
      return;
    }
    if (outcome.resolvedCount > 0) {
      this.field.setValue('properties', outcome.properties);
      this.setState((prev) => ({ propertiesVersion: prev.propertiesVersion + 1 }));
      Message.success(`${i18n.t('Resolved reference variables').toString()} (${outcome.resolvedCount})`);
    }
  };

  handleMigratePlaintextSecrets = async () => {
    const current = this.field.getValue('properties') || this.state.editComponent?.properties;
    const baseProps: Record<string, any> = current && typeof current === 'object' ? _.cloneDeep(current) : {};
    const findings = detectPlaintextSecretEnvVars(baseProps.env);
    if (findings.length === 0) {
      return;
    }
    const secretName =
      this.state.selectedSecretName || (this.props.appName ? `${this.props.appName}-secret` : 'app-secret');
    const data: Record<string, string> = {};
    const migrateNames = new Set<string>();
    for (const f of findings) {
      data[f.name] = f.value;
      migrateNames.add(f.name);
    }

    this.setState({ migratingPlaintextSecrets: true });
    try {
      if (this.state.devEnvName) {
        const existingKeys = this.state.envSecrets.find((s) => s.name === secretName)?.keys || [];
        const keepKeys = existingKeys.filter((k) => !(k in data));
        const saved = await upsertEnvSecret(this.state.devEnvName, secretName, { data, keepKeys });
        if (!saved) {
          return;
        }
      }
      baseProps.env = (Array.isArray(baseProps.env) ? baseProps.env : []).map((item: any) => {
        const itemName = typeof item?.name === 'string' ? item.name.trim() : '';
        if (item && !item.valueFrom && migrateNames.has(itemName)) {
          return {
            name: itemName,
            valueFrom: {
              secretKeyRef: {
                name: secretName,
                key: itemName,
              },
            },
          };
        }
        return item;
      });
      this.field.setValue('properties', baseProps);
      this.setState((prev) => ({
        propertiesVersion: prev.propertiesVersion + 1,
        selectedSecretName: prev.selectedSecretName || secretName,
      }));
      if (this.state.devEnvName) {
        listEnvSecrets(this.state.devEnvName)
          .then((res) => {
            if (res && Array.isArray(res.secrets)) {
              const nonEmpty = res.secrets.filter((s) => s.keys && s.keys.length > 0);
              this.setState({ envSecrets: nonEmpty }, () => {
                this.syncSecretsToUISchemaStore(nonEmpty, this.state.siblingComponents, this.state.devEnvName);
              });
            }
          })
          .catch(() => {});
      } else {
        this.syncSecretsToUISchemaStore(this.state.envSecrets, this.state.siblingComponents, this.state.devEnvName);
      }
      Message.success(
        `${i18n.t('Saved to Secret and converted to secretKeyRef').toString()}: ${secretName} (${findings.length})`
      );
    } finally {
      this.setState({ migratingPlaintextSecrets: false });
    }
  };

  loadExpressionEnv = async () => {
    const { appName } = this.props;
    if (!appName) {
      return;
    }
    try {
      const env: ExpressionEnv = await getExpressionEnv(appName, 'component', undefined, this.props.componentName);
      this.setState({ expressionEnv: env });
    } catch (e) {
      this.setState({ expressionEnv: undefined });
    }
  };

  setExpressionOptIn = async (on: boolean): Promise<boolean> => {
    const { appName } = this.props;
    if (!appName) {
      return false;
    }
    try {
      await setExpressionOptIn(appName, on);
    } catch (e) {
      return false;
    }
    await this.loadExpressionEnv();
    return true;
  };

  expressionContext = (): ExpressionContext | undefined => {
    const { appName } = this.props;
    if (!appName) {
      return undefined;
    }
    return {
      appName,
      surface: 'component',
      component: this.props.componentName,
      env: this.state.expressionEnv,
      onOptIn: this.setExpressionOptIn,
    };
  };

  componentDidMount() {
    this.loadExpressionEnv();
    this.loadAutofillSources();
    const { isEditComponent, dispatch, appName, project } = this.props;
    if (isEditComponent) {
      this.onGetEditComponentInfo(() => {
        if (this.state.editComponent) {
          const { name, alias, type, description, properties, dependsOn } = this.state.editComponent;
          const pinned = splitType(type);
          this.field.setValues({
            name,
            alias,
            componentType: pinned.name,
            componentVersion: pinned.version,
            description,
            properties,
            dependsOn,
          });
          if (pinned.name) {
            this.onDetailsComponentDefinition(pinned.name, pinned.version);
          }
        }
      });
    } else {
      const getInitComponentType: string = this.field.getValue('componentType') || '';
      if (getInitComponentType) {
        this.onDetailsComponentDefinition(getInitComponentType);
      } else {
        this.setState({ loading: false });
      }
    }
    dispatch({
      type: 'uischema/setAppName',
      payload: appName,
    });
    dispatch({
      type: 'uischema/setProject',
      payload: project,
    });
  }

  onGetEditComponentInfo(callback?: () => void) {
    const { appName, componentName } = this.props;
    this.setState({ loading: true });
    if (appName && componentName) {
      getApplicationComponent(appName, componentName).then((res: ApplicationComponent) => {
        if (res) {
          this.setState(
            {
              editComponent: res,
              loading: false,
            },
            callback
          );
        }
      });
    }
  }

  onClose = () => {
    this.props.onComponentClose();
  };

  onSubmitCreate = () => {
    this.field.validate((error: any, values: any) => {
      if (error) {
        return;
      }
      const { appName = '', temporaryTraitList = [] } = this.props;
      const { name, alias = '', description = '', properties, dependsOn = [] } = values;
      const resolved = this.resolvePropertiesEnvRefs(properties);
      if (!resolved.ok) {
        return;
      }
      const componentType = joinType(values.componentType || '', this.field.getValue('componentVersion'));
      const params: ApplicationComponentConfig = {
        name,
        alias,
        description,
        componentType,
        properties: JSON.stringify(resolved.properties),
      };

      const traitLists = _.cloneDeep(temporaryTraitList);
      traitLists.forEach((item) => {
        if (item.properties) {
          item.properties = JSON.stringify(item.properties);
        }
      });
      params.name = `${appName}-${name}`;
      params.componentType = componentType;
      params.traits = traitLists;
      params.dependsOn = dependsOn;
      this.setState({ isCreateComponentLoading: true });
      createApplicationComponent(params, { appName }).then((res) => {
        if (res) {
          Message.success({
            duration: 4000,
            content: i18n.t('Component created successfully').toString(),
          });
          this.props.onComponentOK();
        }
        this.setState({ isCreateComponentLoading: false });
      });
    });
  };

  // onDetailsComponentDefinition loads a component type's form, at the version
  // it is pinned to or the latest.
  onDetailsComponentDefinition = (value: string, version?: string) => {
    detailComponentDefinition({ project: this.props.project, name: value, revision: version })
      .then((re) => {
        if (re) {
          this.setState({ definitionDetail: re, loading: false });
        }
      })
      .catch();
  };

  extButtonList = () => {
    const { onComponentClose, isEditComponent, project, componentName, appName } = this.props;
    const { isCreateComponentLoading, isUpdateComponentLoading } = this.state;
    return (
      <div className="footer-actions">
        <Button type="secondary" onClick={onComponentClose} className="margin-right-10">
          {i18n.t('Cancel').toString()}
        </Button>
        <If condition={!isEditComponent}>
          <Permission
            request={{
              resource: `project:${project}/application:${appName}/component:*`,
              action: 'create',
            }}
            project={project}
          >
            <Button
              type="primary"
              onClick={this.onSubmitCreate}
              disabled={this.state.propertiesValid === false}
              title={
                this.state.propertiesValid === false
                  ? i18n.t('Fix the highlighted properties first').toString()
                  : undefined
              }
              loading={isCreateComponentLoading}
            >
              {i18n.t('Create').toString()}
            </Button>
          </Permission>
        </If>
        <If condition={isEditComponent}>
          <Permission
            request={{
              resource: `project:${project}/application:${appName}/component:${componentName || '*'}`,
              action: 'update',
            }}
            project={project}
          >
            <Button
              type="primary"
              onClick={this.onSubmitEditComponent}
              disabled={this.state.propertiesValid === false}
              title={
                this.state.propertiesValid === false
                  ? i18n.t('Fix the highlighted properties first').toString()
                  : undefined
              }
              loading={isUpdateComponentLoading}
            >
              {i18n.t('Update').toString()}
            </Button>
          </Permission>
        </If>
      </div>
    );
  };

  showComponentTitle = () => {
    const { isEditComponent } = this.props;
    const { editComponent } = this.state;
    if (isEditComponent && editComponent) {
      const { name = '', alias = '' } = editComponent;
      return (
        <div>
          <span>{alias ? `${alias}(${name})` : name}</span>
        </div>
      );
    } else {
      return (
        <div>
          <span>{i18n.t('New Component')} </span>
        </div>
      );
    }
  };

  getInitName = () => {
    const { isEditComponent, appName } = this.props;
    if (isEditComponent && appName) {
      return '';
    } else {
      return `${appName}-`;
    }
  };

  getTraitList = () => {
    const { editComponent } = this.state;
    const { isEditComponent, temporaryTraitList } = this.props;
    if (isEditComponent && editComponent) {
      return [...(editComponent.traits || [])];
    } else {
      return [...temporaryTraitList];
    }
  };

  onSubmitEditComponent = () => {
    this.field.validate((error: any, values: any) => {
      if (error) {
        return;
      }
      const { appName = '', componentName = '' } = this.props;
      const { name, alias = '', description = '', properties, dependsOn = [] } = values;
      const resolved = this.resolvePropertiesEnvRefs(properties);
      if (!resolved.ok) {
        return;
      }
      const componentType = joinType(values.componentType || '', this.field.getValue('componentVersion'));
      const params: ApplicationComponentConfig = {
        name,
        alias,
        description,
        componentType,
        properties: JSON.stringify(resolved.properties),
        dependsOn,
      };
      this.setState({ isUpdateComponentLoading: true });
      updateComponentProperties(params, { appName, componentName }).then((res) => {
        if (res) {
          Message.success({
            duration: 4000,
            content: i18n.t('Component updated successfully').toString(),
          });
          this.props.onComponentOK();
        }
        this.setState({ isUpdateComponentLoading: false });
      });
    });
  };

  removeProperties = () => {
    this.field.remove('properties');
    this.setState({ definitionDetail: undefined });
  };

  getDependsOptions = () => {
    const { components, componentName, dependencies = [], dependencyEdges = [] } = this.props;
    return dependsOnOptions(components || [], componentName, dependencies, dependencyEdges);
  };

  render() {
    const inferredDeps = (this.props.dependencies || []).filter((d) => d.direction === 'outbound' && d.inferred);
    const init = this.field.init;
    const FormItem = Form.Item;
    const { Row, Col } = Grid;
    const { isEditComponent, componentDefinitions, onComponentClose } = this.props;
    const { definitionDetail, loading, propertiesMode } = this.state;
    // A new component's type comes first; the rest waits for it.
    const ready = !!isEditComponent || !!this.field.getValue('componentType');

    return (
      <ModalWithFooter title={this.showComponentTitle()} onClose={onComponentClose} extButtons={this.extButtonList()}>
        <Form field={this.field} className="basic-config-wrapper">
          <Loading visible={loading} inline={false} style={{ width: '100%' }}>
            <Card contentHeight={'auto'} title="Basic Configuration">
              <Row>
                <Col span={12} style={{ paddingRight: '8px' }}>
                  <FormItem
                    label={<Translation className="font-size-14 font-weight-bold color333">Type</Translation>}
                    required={true}
                    help={
                      <span>
                        <Translation>Get more component type?</Translation>
                        <Link to="/addons">
                          <Translation>Go to enable addon</Translation>
                        </Link>
                      </span>
                    }
                  >
                    <Select
                      locale={locale().Select}
                      showSearch
                      disabled={isEditComponent ? true : false}
                      className="select"
                      {...init(`componentType`, {
                        rules: [
                          {
                            required: true,
                            message: i18n.t('Please select'),
                          },
                        ],
                      })}
                      dataSource={transComponentDefinitions(componentDefinitions)}
                      onChange={(item: string) => {
                        this.removeProperties();
                        this.field.setValue('componentType', item);
                        this.field.setValue('componentVersion', undefined);
                        this.onDetailsComponentDefinition(item);
                      }}
                    />
                  </FormItem>
                </Col>
                <Col span={12} style={{ paddingLeft: '8px' }}>
                  <FormItem
                    label={<Translation className="font-size-14 font-weight-bold color333">Version</Translation>}
                  >
                    <VersionSelect
                      definitionType="component"
                      project={this.props.project}
                      name={this.field.getValue('componentType')}
                      value={this.field.getValue('componentVersion')}
                      onChange={(version?: string) => {
                        this.field.setValue('componentVersion', version);
                        this.onDetailsComponentDefinition(this.field.getValue('componentType'), version);
                      }}
                    />
                  </FormItem>
                </Col>
              </Row>
              <AwaitingType ready={ready}>
                <Row>
                  <Col span={12} style={{ paddingRight: '8px' }}>
                    <FormItem
                      label={<Translation className="font-size-14 font-weight-bold color333">Name</Translation>}
                      labelTextAlign="left"
                      required={true}
                    >
                      <Input
                        name="name"
                        maxLength={32}
                        disabled={isEditComponent ? true : false}
                        addonTextBefore={this.getInitName()}
                        {...init('name', {
                          rules: [
                            {
                              required: true,
                              pattern: checkName,
                              message: 'Please enter a valid application name',
                            },
                          ],
                        })}
                      />
                    </FormItem>
                  </Col>

                  <Col span={12} style={{ paddingLeft: '8px' }}>
                    <FormItem label={<Translation>Alias</Translation>}>
                      <Input
                        name="alias"
                        placeholder={i18n.t('Please enter').toString()}
                        {...init('alias', {
                          rules: [
                            {
                              minLength: 2,
                              maxLength: 64,
                              message: 'Enter a string of 2 to 64 characters.',
                            },
                          ],
                        })}
                      />
                    </FormItem>
                  </Col>
                </Row>
                <Row>
                  <Col span={24}>
                    <FormItem label={<Translation>Description</Translation>}>
                      <Input
                        name="description"
                        placeholder={i18n.t('Please enter').toString()}
                        {...init('description', {
                          rules: [
                            {
                              maxLength: 256,
                              message: 'Enter a description that contains less than 256 characters.',
                            },
                          ],
                        })}
                      />
                    </FormItem>
                  </Col>
                </Row>
                <Row>
                  <Col span={12} style={{ paddingRight: '8px' }}>
                    <FormItem
                      label={<Translation className="font-size-14 font-weight-bold color333">Depends On</Translation>}
                    >
                      <Select
                        {...init(`dependsOn`, {
                          rules: [
                            {
                              required: false,
                              message: i18n.t('Please select'),
                            },
                          ],
                        })}
                        locale={locale().Select}
                        mode="multiple"
                        dataSource={this.getDependsOptions()}
                        itemRender={(item: any) =>
                          item.inferred ? (
                            <span className="depends-option" title={item.inferred}>
                              {item.label}
                              <span className="depends-option-inferred">
                                <AiOutlineLink /> <Translation>inferred</Translation>
                              </span>
                            </span>
                          ) : (
                            item.label
                          )
                        }
                      />
                      {inferredDeps.length > 0 && (
                        <div className="depends-inferred">
                          <Translation>Inferred from expressions</Translation>:
                          {inferredDeps.map((d) => (
                            <span key={d.name + (d.where || '')} className="component-dep inferred" title={d.inferred}>
                              <AiOutlineLink />
                              {d.name}
                              {d.where && <span className="component-dep-where">{d.where}</span>}
                            </span>
                          ))}
                        </div>
                      )}
                    </FormItem>
                  </Col>
                </Row>
              </AwaitingType>
            </Card>
          </Loading>
          <AwaitingType ready={ready}>
            <Card
              contentHeight={'auto'}
              className="withActions"
              title="Deployment Properties"
              subTitle={
                definitionDetail && definitionDetail.uiSchema
                  ? [
                      <Button
                        style={{ alignItems: 'center', display: 'flex' }}
                        onClick={() => {
                          if (propertiesMode === 'native') {
                            this.setState({ propertiesMode: 'code' });
                          } else {
                            this.setState({ propertiesMode: 'native' });
                          }
                        }}
                      >
                        {propertiesMode === 'native' && (
                          <BiCodeBlock size={14} title={i18n.t('Switch to the coding mode')} />
                        )}
                        {propertiesMode === 'code' && (
                          <BiLaptop size={14} title={i18n.t('Switch to the native mode')} />
                        )}
                      </Button>,
                    ]
                  : []
              }
            >
              <Row>
                <Col span={24}>
                  <If condition={definitionDetail}>
                    {isEditComponent &&
                      this.props.appName &&
                      this.props.componentName &&
                      (() => {
                        const currentProps = this.field.getValue('properties') || this.state.editComponent?.properties;
                        const svcKind = detectServiceKindForComponent({
                          name: this.props.componentName,
                          alias: this.state.editComponent?.alias,
                          description: this.state.editComponent?.description,
                          properties: currentProps,
                          traits: this.state.editComponent?.traits,
                        });
                        if (!svcKind || !hasConfigurableExtensions(svcKind)) {
                          return null;
                        }
                        const isPg = svcKind === 'postgres';
                        const catalogMeta = SERVICE_CATALOG.find((c) => c.kind === svcKind);
                        const activeTags: string[] = isPg
                          ? [
                              ...parsePostgresExtensionsFromTraits(this.state.editComponent?.traits),
                              ...(hasPgStatStatementsArg(currentProps?.args) ? ['pg_stat_statements'] : []),
                            ]
                          : parseServiceAddonsFromProperties(svcKind, currentProps).map((id) => {
                              const meta = (SERVICE_ADDONS[svcKind] || []).find((a) => a.id === id);
                              return meta ? meta.name : id;
                            });
                        return (
                          <div className="component-pg-ext-bar" style={{ width: '100%' }}>
                            <div className="component-pg-ext-left">
                              <span className="component-pg-ext-label">
                                {isPg ? (
                                  <Translation>PostgreSQL 18 Extensions</Translation>
                                ) : (
                                  <>
                                    {catalogMeta?.title || svcKind} <Translation>Extensions & Plugins</Translation>
                                  </>
                                )}
                                :
                              </span>
                              {activeTags.length === 0 ? (
                                <span className="component-pg-ext-empty">
                                  <Translation>None configured</Translation>
                                </span>
                              ) : (
                                activeTags.map((tag) => (
                                  <span key={tag} className="component-pg-ext-tag">
                                    {tag}
                                  </span>
                                ))
                              )}
                            </div>
                            <Button
                              size="small"
                              type="primary"
                              onClick={() => this.setState({ visibleServiceExtensions: true })}
                            >
                              <AiOutlineAppstoreAdd style={{ marginRight: 4 }} />
                              <Translation>Add / Edit Extensions</Translation>
                            </Button>
                          </div>
                        );
                      })()}
                    {(() => {
                      const currentProps = this.field.getValue('properties') || this.state.editComponent?.properties;
                      const pendingRefCount = countEnvReferencesInList(currentProps?.env);
                      const plaintextFindings = detectPlaintextSecretEnvVars(currentProps?.env);
                      const targetSecretName =
                        this.state.selectedSecretName ||
                        (this.props.appName ? `${this.props.appName}-secret` : 'app-secret');
                      return (
                        <>
                          {plaintextFindings.length > 0 && (
                            <div className="component-plaintext-secret-bar" style={{ width: '100%' }}>
                              <div className="component-plaintext-secret-left">
                                <AiOutlineWarning className="component-plaintext-secret-icon" />
                                <span>
                                  <Translation>Plaintext secret env detected</Translation> (
                                  {plaintextFindings.map((f) => f.name).join(', ')}) —{' '}
                                  <Translation>vela-promote blocks promotion until moved to secretKeyRef</Translation>
                                </span>
                              </div>
                              <Button
                                size="small"
                                warning
                                loading={this.state.migratingPlaintextSecrets}
                                onClick={this.handleMigratePlaintextSecrets}
                              >
                                <AiOutlineLock style={{ marginRight: 4 }} />
                                <Translation>Move to Secret & Convert to secretKeyRef</Translation> ({targetSecretName})
                              </Button>
                            </div>
                          )}
                          <div className="component-autofill-bar" style={{ width: '100%' }}>
                            <span className="component-autofill-label">
                              <Translation>Auto-fill Env</Translation>:
                            </span>
                            {this.state.detectedServices.map((svc) => (
                              <Button
                                key={svc.componentName}
                                size="small"
                                onClick={() => this.applyAutoFillEnvVars(svc.envVars, svc.label)}
                              >
                                <AiOutlinePlus style={{ marginRight: 4 }} />
                                {svc.label}
                              </Button>
                            ))}
                            {this.state.envSecrets.length > 0 && (
                              <span className="component-autofill-secret">
                                <Select
                                  size="small"
                                  style={{ minWidth: 190 }}
                                  value={this.state.selectedSecretName}
                                  onChange={(v) => this.setState({ selectedSecretName: v })}
                                  dataSource={this.state.envSecrets.map((s) => ({
                                    label: `${s.name} (${s.keys.length})`,
                                    value: s.name,
                                  }))}
                                  locale={locale().Select}
                                />
                                <Button
                                  size="small"
                                  type="secondary"
                                  onClick={() => {
                                    const sec = this.state.envSecrets.find(
                                      (s) => s.name === this.state.selectedSecretName
                                    );
                                    if (!sec) {
                                      return;
                                    }
                                    const entries: EnvVarEntry[] = sec.keys.map((k) => ({
                                      name: k,
                                      valueFrom: { secretKeyRef: { name: sec.name, key: k } },
                                    }));
                                    this.applyAutoFillEnvVars(entries, sec.name);
                                  }}
                                >
                                  <AiOutlinePlus style={{ marginRight: 4 }} />
                                  <Translation>Add Secret Keys</Translation>
                                </Button>
                              </span>
                            )}
                            <Button
                              size="small"
                              type="secondary"
                              onClick={() => this.setState({ visibleSecretKeyRefDialog: true })}
                            >
                              <AiOutlineKey style={{ marginRight: 4 }} />
                              <Translation>Add secretKeyRef</Translation>
                            </Button>
                            <Button
                              size="small"
                              type="primary"
                              onClick={() => this.setState({ visibleEnvRefEditor: true })}
                            >
                              <AiOutlineSwap style={{ marginRight: 4 }} />
                              <Translation>{'${{...}} Refs / .env'}</Translation>
                            </Button>
                            {pendingRefCount > 0 && (
                              <Button
                                size="small"
                                className="component-resolve-refs-btn"
                                onClick={this.handleResolveInlineRefs}
                              >
                                <AiOutlineSwap style={{ marginRight: 4 }} />
                                <Translation>{'Resolve ${{...}} now'}</Translation> ({pendingRefCount})
                              </Button>
                            )}
                          </div>
                        </>
                      );
                    })()}
                    <DefinitionPropertiesForm
                      key={this.state.propertiesVersion}
                      context={{ project: this.props.project, appName: this.props.appName }}
                      {...init('properties', {
                        rules: [
                          propertiesRule(
                            () => this.uiSchemaRef.current,
                            i18n.t('Please check the component properties')
                          ),
                        ],
                      })}
                      enableCodeEdit={propertiesMode === 'code'}
                      uiSchema={definitionDetail && definitionDetail.uiSchema}
                      definition={{
                        name: definitionDetail?.name || '',
                        type: 'component',
                        description: definitionDetail?.description || '',
                      }}
                      onValidityChange={(valid: boolean) => this.setState({ propertiesValid: valid })}
                      ref={this.uiSchemaRef}
                      mode={isEditComponent ? 'edit' : 'new'}
                      deployed={this.props.deployed}
                      expressions={this.expressionContext()}
                    />
                  </If>
                </Col>
              </Row>
            </Card>
          </AwaitingType>
        </Form>
        <SecretKeyRefDialog
          visible={this.state.visibleSecretKeyRefDialog}
          appName={this.props.appName}
          devEnvName={this.state.devEnvName}
          envSecrets={this.mergeSecretsForUISchema(this.state.envSecrets, this.state.siblingComponents)}
          onClose={() => this.setState({ visibleSecretKeyRefDialog: false })}
          onSecretSaved={() => {
            if (this.state.devEnvName) {
              listEnvSecrets(this.state.devEnvName)
                .then((res) => {
                  if (res && Array.isArray(res.secrets)) {
                    const nonEmpty = res.secrets.filter((s) => s.keys && s.keys.length > 0);
                    this.setState(
                      {
                        envSecrets: nonEmpty,
                        selectedSecretName: nonEmpty[0]?.name || this.state.selectedSecretName,
                      },
                      () => {
                        this.syncSecretsToUISchemaStore(nonEmpty, this.state.siblingComponents, this.state.devEnvName);
                      }
                    );
                  }
                })
                .catch(() => {});
            }
          }}
          onApply={this.handleApplySecretKeyRefs}
        />
        <EnvRefEditorDialog
          visible={this.state.visibleEnvRefEditor}
          catalog={this.getEnvRefCatalog()}
          onClose={() => this.setState({ visibleEnvRefEditor: false })}
          onApply={this.handleApplyEnvRefEditor}
        />
        {isEditComponent && this.props.appName && this.props.componentName && (
          <ServiceExtensionsDialog
            visible={this.state.visibleServiceExtensions}
            appName={this.props.appName}
            componentName={this.props.componentName}
            onClose={() => this.setState({ visibleServiceExtensions: false })}
            onOK={() => {
              this.setState({ visibleServiceExtensions: false });
              if (this.props.appName && this.props.componentName) {
                getApplicationComponent(this.props.appName, this.props.componentName).then(
                  (res: ApplicationComponent) => {
                    if (res) {
                      const current = this.field.getValue('properties');
                      const mergedProps: Record<string, any> =
                        current && typeof current === 'object' ? _.cloneDeep(current) : {};
                      for (const key of ['image', 'cmd', 'args', 'env', 'ports']) {
                        if (res.properties && res.properties[key] !== undefined) {
                          mergedProps[key] = res.properties[key];
                        } else {
                          delete mergedProps[key];
                        }
                      }
                      this.field.setValue('properties', mergedProps);
                      this.setState((prev) => ({
                        editComponent: res,
                        propertiesVersion: prev.propertiesVersion + 1,
                      }));
                    }
                  }
                );
              }
            }}
          />
        )}
      </ModalWithFooter>
    );
  }
}

export default ComponentDialog;
