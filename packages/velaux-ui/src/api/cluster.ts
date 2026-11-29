import type { CreateCluster } from '@velaux/data';
import { getDomain } from '../utils/common';

import {
  cluster_mock,
  getClusterDetails_mock,
  clusterCloudList_mock,
  connectClusterCloud_mock,
} from './devLink';
import { cluster } from './productionLink';
import { post, get, rdelete, put } from './request';


const baseURLOject = getDomain();
const isMock = baseURLOject.MOCK;
const url = isMock ? cluster_mock : cluster;

export function getClusterList(params: any) {
  return get(url, { params: params }).then((res) => res);
}

export function createCluster(params: CreateCluster) {
  return post(url, params).then((res) => res);
}

export function updateCluster(params: CreateCluster) {
  return put(url + '/' + params.name, params);
}

export function deleteCluster(params: { clusterName: string }) {
  return rdelete(`${cluster}/${params.clusterName}`, params);
}

export function getClusterDetails(params: { clusterName: string }) {
  const gurl = isMock ? `${getClusterDetails_mock}` : `${cluster}/${params.clusterName}`;
  return get(gurl, params).then((res) => res);
}

export function getCloudClustersList(params: any) {
  const { provider, page, pageSize } = params;
  const gurl = isMock
    ? `${clusterCloudList_mock}`
    : `${cluster}/cloud_clusters/${provider}?page=${page}&pageSize=${pageSize}`;
  delete params.page;
  delete params.pageSize;
  delete params.provider;
  return post(gurl, params).then((res) => res);
}

export function connectcloudCluster(params: any) {
  const { provider } = params;
  const gurl = isMock
    ? `${connectClusterCloud_mock}`
    : `${cluster}/cloud_clusters/${provider}/connect`;
  delete params.provider;
  return post(gurl, params).then((res) => res);
}

export function createClusterNamespace(params: { cluster: string; namespace: string }) {
  const gurl = `${cluster}/${params.cluster}/namespaces`;
  return post(gurl, { namespace: params.namespace }).then((res) => res);
}

export interface UnusedDevNamespaceItem {
  name: string;
  createTime?: string;
}

export interface ListUnusedDevNamespacesResponse {
  namespaces: UnusedDevNamespaceItem[];
}

export function listUnusedDevNamespaces(clusterName = 'local'): Promise<ListUnusedDevNamespacesResponse | undefined> {
  const gurl = `${cluster}/${encodeURIComponent(clusterName)}/unused_dev_namespaces`;
  return get(gurl, {});
}

export function deleteClusterNamespace(params: { cluster?: string; namespace: string }) {
  const clusterName = params.cluster || 'local';
  const gurl = `${cluster}/${encodeURIComponent(clusterName)}/namespaces/${encodeURIComponent(params.namespace)}`;
  return rdelete(gurl, {});
}
