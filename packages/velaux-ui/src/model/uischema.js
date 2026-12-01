/* eslint-disable @typescript-eslint/no-unused-vars */

export default {
  namespace: 'uischema',
  state: {
    appNamespace: '',
    appName: '',
    project: '',
    envName: '',
    envSecrets: [],
    repo: { secretName: '', url: '' },
  },
  reducers: {
    updateAppName(state, { type, payload }) {
      return {
        ...state,
        appName: payload,
      };
    },
    updateAppNamespace(state, { type, payload }) {
      return {
        ...state,
        appNamespace: payload,
      };
    },
    updateHelmRepo(state, { type, payload }) {
      return {
        ...state,
        repo: payload,
      };
    },
    updateProject(state, { type, payload }) {
      return {
        ...state,
        project: payload,
      };
    },
    updateEnvName(state, { type, payload }) {
      return {
        ...state,
        envName: payload || '',
      };
    },
    updateEnvSecrets(state, { type, payload }) {
      return {
        ...state,
        envSecrets: Array.isArray(payload) ? payload : [],
      };
    },
  },
  effects: {
    *setAppName(action, { call, put }) {
      if (action.payload) {
        yield put({ type: 'updateAppName', payload: action.payload || '' });
      }
    },
    *setAppNamespace(action, { call, put }) {
      if (action.payload) {
        yield put({ type: 'updateAppNamespace', payload: action.payload || '' });
      }
    },
    *setProject(action, { call, put }) {
      if (action.payload) {
        yield put({ type: 'updateProject', payload: action.payload || '' });
      }
    },
    *setHelmRepo(action, { call, put }) {
      if (action.payload) {
        yield put({ type: 'updateHelmRepo', payload: action.payload || '' });
      }
    },
    *setEnvName(action, { call, put }) {
      yield put({ type: 'updateEnvName', payload: action.payload || '' });
    },
    *setEnvSecrets(action, { call, put }) {
      yield put({ type: 'updateEnvSecrets', payload: Array.isArray(action.payload) ? action.payload : [] });
    },
  },
};
