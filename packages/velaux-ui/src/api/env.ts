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

export function deleteEnv(params: { name: string }) {
  const url = base + `${envURL}/${params.name}`;
  return rdelete(url, params);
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
