import type { CreateEnvRequest } from '@velaux/data';
import type { QueryTarget } from '../model/target';
import { getDomain } from '../utils/common';

import { envURL } from './productionLink';
import { post, get, rdelete, put } from './request';

const baseURLOject = getDomain();
const base = baseURLOject.MOCK || baseURLOject.APIBASE;
export function getEnvs(params: QueryTarget) {
  const url = base + envURL;
  return get(url, { params: params }).then((res) => res);
}

export function createEnv(params: CreateEnvRequest) {
  const url = base + envURL + '?project=' + params.project;
  return post(url, params);
}

export function deleteEnv(params: { name: string; deleteNamespace?: boolean }, customError?: boolean) {
  const url = base + `${envURL}/${params.name}`;
  if (params.deleteNamespace) {
    return rdelete(url, { params: { deleteNamespace: true } }, customError);
  }
  return rdelete(url, params, customError);
}

export function updateEnv(params: CreateEnvRequest) {
  const url = base + `${envURL}/${params.name}`;
  return put(url, params);
}

export interface EnvSecretItem {
  name: string;
  keys: string[];
  createTime?: string;
}

export interface ListEnvSecretsResponse {
  secrets: EnvSecretItem[];
  namespace: string;
  writable: boolean;
}

export interface UpsertEnvSecretRequest {
  data?: Record<string, string>;
  keepKeys?: string[];
}

export function listEnvSecrets(envName: string): Promise<ListEnvSecretsResponse | undefined> {
  const url = base + `${envURL}/${encodeURIComponent(envName)}/secrets`;
  return get(url, {});
}

export function upsertEnvSecret(
  envName: string,
  secretName: string,
  params: UpsertEnvSecretRequest
): Promise<EnvSecretItem | undefined> {
  const url = base + `${envURL}/${encodeURIComponent(envName)}/secrets/${encodeURIComponent(secretName)}`;
  return put(url, params);
}

export function deleteEnvSecret(envName: string, secretName: string) {
  const url = base + `${envURL}/${encodeURIComponent(envName)}/secrets/${encodeURIComponent(secretName)}`;
  return rdelete(url, {});
}

export type EnvResourceActionType =
  | 'restart-pod'
  | 'rollout-restart'
  | 'scale'
  | 'trigger-cronjob'
  | 'suspend'
  | 'resume'
  | 'rerun-job'
  | 'delete-job';

export interface EnvResourceEventItem {
  type: string;
  reason: string;
  message: string;
  count: number;
  source?: string;
  firstTimestamp?: string;
  lastTimestamp?: string;
}

export interface ListEnvResourceEventsResponse {
  events: EnvResourceEventItem[];
  namespace: string;
  writable: boolean;
}

export interface EnvResourceActionRequest {
  kind: string;
  name: string;
  action: EnvResourceActionType;
  replicas?: number;
}

export interface EnvResourceActionResponse {
  kind: string;
  name: string;
  action: string;
  createdResource?: string;
  message: string;
}

export function listEnvResourceEvents(
  envName: string,
  params?: { kind?: string; name?: string },
  silent?: boolean
): Promise<ListEnvResourceEventsResponse | undefined> {
  const url = base + `${envURL}/${encodeURIComponent(envName)}/resource_events`;
  return get(url, { params: params || {}, customError: Boolean(silent) });
}

export function performEnvResourceAction(
  envName: string,
  params: EnvResourceActionRequest
): Promise<EnvResourceActionResponse | undefined> {
  const url = base + `${envURL}/${encodeURIComponent(envName)}/resource_actions`;
  return post(url, params);
}
