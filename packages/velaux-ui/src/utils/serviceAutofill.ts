import type { ApplicationComponentConfig } from '@velaux/data';

export interface EnvVarEntry {
  name: string;
  value?: string;
  valueFrom?: {
    secretKeyRef?: {
      name: string;
      key: string;
    };
  };
}

export interface DetectedService {
  kind: 'postgres' | 'mysql' | 'redis';
  componentName: string;
  label: string;
  envVars: EnvVarEntry[];
}

export interface ExpectedSecretRef {
  secretName: string;
  keys: string[];
  components: string[];
}

export interface ComponentLike {
  name: string;
  properties?: Record<string, any>;
}

function findEnvItem(envList: any[] | undefined, name: string): EnvVarEntry | undefined {
  if (!Array.isArray(envList)) {
    return undefined;
  }
  return envList.find((item) => item && typeof item === 'object' && item.name === name);
}

function firstPort(properties: Record<string, any> | undefined, fallback: number): number {
  if (properties && Array.isArray(properties.ports) && properties.ports.length > 0) {
    const p = Number(properties.ports[0]?.port);
    if (Number.isFinite(p) && p > 0) {
      return p;
    }
  }
  if (properties && properties.port) {
    const p = Number(properties.port);
    if (Number.isFinite(p) && p > 0) {
      return p;
    }
  }
  return fallback;
}

function cloneEnvSource(source: EnvVarEntry | undefined, targetName: string, fallbackValue?: string): EnvVarEntry | undefined {
  if (source?.valueFrom?.secretKeyRef?.name && source.valueFrom.secretKeyRef.key) {
    return {
      name: targetName,
      valueFrom: {
        secretKeyRef: {
          name: source.valueFrom.secretKeyRef.name,
          key: source.valueFrom.secretKeyRef.key,
        },
      },
    };
  }
  if (source && typeof source.value === 'string') {
    return { name: targetName, value: source.value };
  }
  if (fallbackValue !== undefined) {
    return { name: targetName, value: fallbackValue };
  }
  return undefined;
}

// detectDatabaseServices inspects sibling components in an Application and builds
// ready-to-inject connection environment variables (Railway-style auto-wiring).
export function detectDatabaseServices(components: ComponentLike[]): DetectedService[] {
  const detected: DetectedService[] = [];

  for (const comp of components) {
    const props = comp.properties || {};
    const image = typeof props.image === 'string' ? props.image.toLowerCase() : '';
    const nameLower = (comp.name || '').toLowerCase();
    const envList = Array.isArray(props.env) ? props.env : [];

    if (image.includes('postgres') || image.includes('pgvector') || nameLower.includes('postgres')) {
      const port = firstPort(props, 5432);
      const dbEntry = cloneEnvSource(findEnvItem(envList, 'POSTGRES_DB'), 'PGDATABASE', 'postgres')!;
      const userEntry = cloneEnvSource(findEnvItem(envList, 'POSTGRES_USER'), 'PGUSER', 'postgres')!;
      const passEntry = cloneEnvSource(findEnvItem(envList, 'POSTGRES_PASSWORD'), 'PGPASSWORD');

      const vars: EnvVarEntry[] = [
        { name: 'PGHOST', value: comp.name },
        { name: 'PGPORT', value: String(port) },
        dbEntry,
        userEntry,
      ];
      if (passEntry) {
        vars.push(passEntry);
      }
      detected.push({
        kind: 'postgres',
        componentName: comp.name,
        label: `PostgreSQL (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('mysql') || image.includes('mariadb') || nameLower.includes('mysql') || nameLower.includes('mariadb')) {
      const port = firstPort(props, 3306);
      const dbEntry = cloneEnvSource(findEnvItem(envList, 'MYSQL_DATABASE') || findEnvItem(envList, 'MARIADB_DATABASE'), 'MYSQL_DATABASE');
      const userEntry = cloneEnvSource(findEnvItem(envList, 'MYSQL_USER') || findEnvItem(envList, 'MARIADB_USER'), 'MYSQL_USER', 'root')!;
      const passEntry = cloneEnvSource(
        findEnvItem(envList, 'MYSQL_PASSWORD') ||
          findEnvItem(envList, 'MARIADB_PASSWORD') ||
          findEnvItem(envList, 'MYSQL_ROOT_PASSWORD'),
        'MYSQL_PASSWORD'
      );

      const vars: EnvVarEntry[] = [
        { name: 'MYSQL_HOST', value: comp.name },
        { name: 'MYSQL_PORT', value: String(port) },
      ];
      if (dbEntry) {
        vars.push(dbEntry);
      }
      vars.push(userEntry);
      if (passEntry) {
        vars.push(passEntry);
      }
      detected.push({
        kind: 'mysql',
        componentName: comp.name,
        label: `MySQL (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('redis') || image.includes('valkey') || nameLower.includes('redis') || nameLower.includes('valkey')) {
      const port = firstPort(props, 6379);
      const passEntry = cloneEnvSource(findEnvItem(envList, 'REDIS_PASSWORD'), 'REDIS_PASSWORD');
      const vars: EnvVarEntry[] = [
        { name: 'REDIS_HOST', value: comp.name },
        { name: 'REDIS_PORT', value: String(port) },
        { name: 'REDIS_USER', value: 'default' },
      ];
      if (passEntry) {
        vars.push(passEntry);
      }
      detected.push({
        kind: 'redis',
        componentName: comp.name,
        label: `Redis (${comp.name})`,
        envVars: vars,
      });
    }
  }

  return detected;
}

// extractSecretRefs scans components for valueFrom.secretKeyRef references so the Secrets UI
// can highlight missing Secrets / keys and pre-populate them in one click.
export function extractSecretRefs(components: ComponentLike[]): ExpectedSecretRef[] {
  const bySecret = new Map<string, { keys: Set<string>; components: Set<string> }>();

  for (const comp of components) {
    const rawEnv = comp.properties && comp.properties.env;
    const envList: any[] = Array.isArray(rawEnv) ? rawEnv : [];
    for (const entry of envList) {
      const ref = entry?.valueFrom?.secretKeyRef;
      if (ref?.name && ref?.key) {
        let bucket = bySecret.get(ref.name);
        if (!bucket) {
          bucket = { keys: new Set<string>(), components: new Set<string>() };
          bySecret.set(ref.name, bucket);
        }
        bucket.keys.add(ref.key);
        bucket.components.add(comp.name);
      }
    }
  }

  return Array.from(bySecret.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([secretName, bucket]) => ({
      secretName,
      keys: Array.from(bucket.keys).sort(),
      components: Array.from(bucket.components).sort(),
    }));
}

// mergeEnvVars appends entries whose names do not already exist in the component's env list.
export function mergeEnvVars(existing: any[] | undefined, additions: EnvVarEntry[]): { merged: any[]; addedCount: number } {
  const base = Array.isArray(existing) ? existing.map((item) => ({ ...item })) : [];
  const present = new Set<string>(
    base
      .map((item) => (item && typeof item.name === 'string' ? item.name : ''))
      .filter(Boolean)
  );
  let addedCount = 0;
  for (const item of additions) {
    if (!item.name || present.has(item.name)) {
      continue;
    }
    present.add(item.name);
    base.push(item);
    addedCount++;
  }
  return { merged: base, addedCount };
}

export interface PostgresPresetOptions {
  appName: string;
  shortName: string;
  dbName: string;
  dbUser: string;
  secretName: string;
  storageSize: string;
  enablePgVector: boolean;
}

// buildPostgresPreset builds a standard KubeVela statefulset + storage (+ annotations) component
// matching the k8s-platform conventions (PostgreSQL 18 PGDATA=/var/lib/postgresql, standard-rwo PVC).
export function buildPostgresPreset(opts: PostgresPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'postgres:18',
    ports: [{ port: 5432, expose: true }],
    env: [
      { name: 'POSTGRES_DB', value: opts.dbName },
      { name: 'POSTGRES_USER', value: opts.dbUser },
      {
        name: 'POSTGRES_PASSWORD',
        valueFrom: {
          secretKeyRef: {
            name: opts.secretName,
            key: 'POSTGRES_PASSWORD',
          },
        },
      },
    ],
  };

  const traits: Array<{ type: string; properties: string }> = [
    {
      type: 'storage',
      properties: JSON.stringify({
        pvc: [
          {
            name: `${opts.shortName}-data`,
            mountPath: '/var/lib/postgresql',
            storageClassName: 'standard-rwo',
            resources: {
              requests: {
                storage: opts.storageSize,
              },
            },
          },
        ],
      }),
    },
  ];

  if (opts.enablePgVector) {
    traits.push({
      type: 'annotations',
      properties: JSON.stringify({
        'wax100.io/postgres-extensions': 'vector',
      }),
    });
  }

  return {
    name: fullName,
    alias: 'PostgreSQL 18',
    description: opts.enablePgVector ? 'PostgreSQL 18 + pgvector' : 'PostgreSQL 18',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits,
  };
}

export interface RedisPresetOptions {
  appName: string;
  shortName: string;
}

export function buildRedisPreset(opts: RedisPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'redis:7-alpine',
    ports: [{ port: 6379, expose: true }],
  };
  return {
    name: fullName,
    alias: 'Redis 7',
    description: 'Redis 7 (Alpine)',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [],
  };
}

export interface MysqlPresetOptions {
  appName: string;
  shortName: string;
  dbName: string;
  dbUser: string;
  secretName: string;
  storageSize: string;
}

export function buildMysqlPreset(opts: MysqlPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'mysql:8.0',
    ports: [{ port: 3306, expose: true }],
    env: [
      { name: 'MYSQL_DATABASE', value: opts.dbName },
      { name: 'MYSQL_USER', value: opts.dbUser },
      {
        name: 'MYSQL_ROOT_PASSWORD',
        valueFrom: {
          secretKeyRef: {
            name: opts.secretName,
            key: 'MYSQL_ROOT_PASSWORD',
          },
        },
      },
      {
        name: 'MYSQL_PASSWORD',
        valueFrom: {
          secretKeyRef: {
            name: opts.secretName,
            key: 'MYSQL_PASSWORD',
          },
        },
      },
    ],
  };

  const traits = [
    {
      type: 'storage',
      properties: JSON.stringify({
        pvc: [
          {
            name: `${opts.shortName}-data`,
            mountPath: '/var/lib/mysql',
            storageClassName: 'standard-rwo',
            resources: {
              requests: {
                storage: opts.storageSize,
              },
            },
          },
        ],
      }),
    },
  ];

  return {
    name: fullName,
    alias: 'MySQL 8.0',
    description: 'MySQL 8.0',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits,
  };
}
