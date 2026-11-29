import type { ApplicationComponentConfig } from '@velaux/data';

export interface EnvVarEntry {
  name: string;
  value?: string;
  valueFrom?: {
    secretKeyRef?: {
      name: string;
      key: string;
    };
    configMapKeyRef?: {
      name: string;
      key: string;
    };
  };
}

export type ServiceKind =
  | 'postgres'
  | 'mysql'
  | 'mariadb'
  | 'mongodb'
  | 'redis'
  | 'valkey'
  | 'nats'
  | 'rabbitmq'
  | 'meilisearch'
  | 'qdrant'
  | 'rustfs'
  | 'mailpit';

export type ServiceCategory = 'database' | 'cache' | 'search' | 'storage';

export type PostgresExtensionCategory = 'ai' | 'search' | 'geo' | 'queue_api' | 'ops' | 'types';

export interface PostgresExtensionInfo {
  name: string;
  category: PostgresExtensionCategory;
  summaryKey: string;
  requires?: string[];
  badge?: string;
}

// Verified PostgreSQL 18 extensions supported by k8s-platform's Kyverno
// ConfigMap kyverno/postgres-extensions (all work cleanly without shared_preload_libraries).
export const POSTGRES_EXTENSIONS: PostgresExtensionInfo[] = [
  { name: 'vector', category: 'ai', summaryKey: 'AI / RAG vector similarity search (pgvector)', badge: 'AI / RAG' },
  {
    name: 'vectorscale',
    category: 'ai',
    summaryKey: 'High-speed DiskANN vector index (auto-enables vector)',
    requires: ['vector'],
    badge: 'DiskANN',
  },
  { name: 'pg_bigm', category: 'search', summaryKey: 'Japanese / CJK 2-gram full-text search (fast LIKE)', badge: 'CJK / JP' },
  { name: 'rum', category: 'search', summaryKey: 'Ranked full-text search index with fast sorting', badge: 'FTS' },
  { name: 'postgis', category: 'geo', summaryKey: 'Geospatial, maps & distance queries (Topology/Raster)', badge: 'GIS' },
  { name: 'h3', category: 'geo', summaryKey: 'Uber H3 hexagonal hierarchical spatial indexing', badge: 'Hex Grid' },
  { name: 'pgmq', category: 'queue_api', summaryKey: 'Lightweight SQS-like message queue on Postgres', badge: 'Queue' },
  { name: 'pg_jsonschema', category: 'queue_api', summaryKey: 'Validate JSON / JSONB columns against JSON Schema', badge: 'JSON' },
  { name: 'pg_graphql', category: 'queue_api', summaryKey: 'Auto-generate a GraphQL API from your schema', badge: 'GraphQL' },
  { name: 'pg_partman', category: 'ops', summaryKey: 'Automatic time or ID-based table partitioning', badge: 'Partition' },
  { name: 'pg_ivm', category: 'ops', summaryKey: 'Incremental materialized view auto-maintenance', badge: 'MatView' },
  { name: 'hypopg', category: 'ops', summaryKey: 'Hypothetical indexes for EXPLAIN query tuning', badge: 'Tuning' },
  { name: 'pg_repack', category: 'ops', summaryKey: 'Reclaim table/index bloat online without locks', badge: 'Online' },
  { name: 'hll', category: 'ops', summaryKey: 'HyperLogLog cardinality & unique-user estimation', badge: 'Analytics' },
  { name: 'roaringbitmap', category: 'ops', summaryKey: 'Compressed bitmaps for fast tag/cohort analytics', badge: 'Bitmap' },
  { name: 'pg_uuidv7', category: 'types', summaryKey: 'Time-ordered UUIDv7 generation (uuid_generate_v7)', badge: 'UUIDv7' },
  { name: 'pg_hashids', category: 'types', summaryKey: 'Short obfuscated IDs from integers (YouTube-style)', badge: 'Short ID' },
  { name: 'semver', category: 'types', summaryKey: 'Semantic version data type, comparison & sorting', badge: 'SemVer' },
  { name: 'ip4r', category: 'types', summaryKey: 'Indexed IPv4/IPv6 addresses and CIDR ranges', badge: 'IP / CIDR' },
];

export interface ServiceCatalogItem {
  kind: ServiceKind;
  category: ServiceCategory;
  title: string;
  version: string;
  image: string;
  defaultShortName: string;
  secretSuffix?: string;
  monogram: string;
  accentColor: string;
  primaryPort: number;
  secondaryPort?: { port: number; label: string };
  summaryKey: string;
  autoBackup?: boolean;
  hasDbName?: boolean;
  hasUser?: boolean;
  defaultUser?: string;
  userLabelKey?: string;
  alwaysPvc?: boolean;
  optionalPvc?: boolean;
  pvcToggleLabelKey?: string;
  defaultStorageSize: string;
  alwaysSecret?: boolean;
  optionalSecret?: boolean;
  defaultSecretEnabled?: boolean;
  secretToggleLabelKey?: string;
  hasWebUi?: boolean;
  supportsPgExtensions?: boolean;
}

export const SERVICE_CATALOG: ServiceCatalogItem[] = [
  {
    kind: 'postgres',
    category: 'database',
    title: 'PostgreSQL',
    version: '18',
    image: 'postgres:18',
    defaultShortName: 'postgres',
    secretSuffix: 'db-secret',
    monogram: 'PG',
    accentColor: '#336791',
    primaryPort: 5432,
    summaryKey: 'Relational DB with 19 selectable PG18 extensions',
    autoBackup: true,
    hasDbName: true,
    hasUser: true,
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    alwaysSecret: true,
    supportsPgExtensions: true,
  },
  {
    kind: 'mysql',
    category: 'database',
    title: 'MySQL',
    version: '8.0',
    image: 'mysql:8.0',
    defaultShortName: 'mysql',
    secretSuffix: 'mysql-secret',
    monogram: 'MY',
    accentColor: '#00758F',
    primaryPort: 3306,
    summaryKey: 'Widely used relational DB with automatic daily backup',
    autoBackup: true,
    hasDbName: true,
    hasUser: true,
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    alwaysSecret: true,
  },
  {
    kind: 'mariadb',
    category: 'database',
    title: 'MariaDB',
    version: '11',
    image: 'mariadb:11',
    defaultShortName: 'mariadb',
    secretSuffix: 'mariadb-secret',
    monogram: 'MA',
    accentColor: '#C0765A',
    primaryPort: 3306,
    summaryKey: 'Open-source MySQL-compatible relational database',
    autoBackup: true,
    hasDbName: true,
    hasUser: true,
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    alwaysSecret: true,
  },
  {
    kind: 'mongodb',
    category: 'database',
    title: 'MongoDB',
    version: '8',
    image: 'mongo:8',
    defaultShortName: 'mongodb',
    secretSuffix: 'mongo-secret',
    monogram: 'MG',
    accentColor: '#00684A',
    primaryPort: 27017,
    summaryKey: 'Flexible JSON document store with persistent storage',
    hasDbName: true,
    hasUser: true,
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    alwaysSecret: true,
  },
  {
    kind: 'redis',
    category: 'cache',
    title: 'Redis',
    version: '7',
    image: 'redis:7-alpine',
    defaultShortName: 'redis',
    secretSuffix: 'redis-secret',
    monogram: 'RD',
    accentColor: '#DC382D',
    primaryPort: 6379,
    summaryKey: 'In-memory cache, session store & pub/sub broker',
    optionalPvc: true,
    pvcToggleLabelKey: 'Enable persistence (AOF + PVC)',
    defaultStorageSize: '5Gi',
    optionalSecret: true,
    defaultSecretEnabled: false,
    secretToggleLabelKey: 'Enable password authentication (Auto Secret)',
  },
  {
    kind: 'valkey',
    category: 'cache',
    title: 'Valkey',
    version: '8',
    image: 'valkey/valkey:8-alpine',
    defaultShortName: 'valkey',
    secretSuffix: 'valkey-secret',
    monogram: 'VK',
    accentColor: '#4353FF',
    primaryPort: 6379,
    summaryKey: 'Open-source BSD Redis-compatible key-value store',
    optionalPvc: true,
    pvcToggleLabelKey: 'Enable persistence (AOF + PVC)',
    defaultStorageSize: '5Gi',
    optionalSecret: true,
    defaultSecretEnabled: false,
    secretToggleLabelKey: 'Enable password authentication (Auto Secret)',
  },
  {
    kind: 'nats',
    category: 'cache',
    title: 'NATS',
    version: '2',
    image: 'nats:2-alpine',
    defaultShortName: 'nats',
    monogram: 'NT',
    accentColor: '#27AAE1',
    primaryPort: 4222,
    secondaryPort: { port: 8222, label: 'Monitor' },
    summaryKey: 'Ultra-lightweight messaging & optional JetStream',
    optionalPvc: true,
    pvcToggleLabelKey: 'Enable JetStream persistence (PVC)',
    defaultStorageSize: '5Gi',
  },
  {
    kind: 'rabbitmq',
    category: 'cache',
    title: 'RabbitMQ',
    version: '4',
    image: 'rabbitmq:4-management-alpine',
    defaultShortName: 'rabbitmq',
    secretSuffix: 'rabbitmq-secret',
    monogram: 'MQ',
    accentColor: '#FF6600',
    primaryPort: 5672,
    secondaryPort: { port: 15672, label: 'UI' },
    summaryKey: 'AMQP message broker with built-in Management UI',
    hasUser: true,
    alwaysPvc: true,
    defaultStorageSize: '5Gi',
    alwaysSecret: true,
    hasWebUi: true,
  },
  {
    kind: 'meilisearch',
    category: 'search',
    title: 'Meilisearch',
    version: 'v1.58',
    image: 'getmeili/meilisearch:v1.58',
    defaultShortName: 'meilisearch',
    secretSuffix: 'meili-secret',
    monogram: 'MS',
    accentColor: '#FF5CAA',
    primaryPort: 7700,
    summaryKey: 'Fast typo-tolerant full-text search (CJK / JP ready)',
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    alwaysSecret: true,
  },
  {
    kind: 'qdrant',
    category: 'search',
    title: 'Qdrant',
    version: 'v1.20',
    image: 'qdrant/qdrant:v1.20',
    defaultShortName: 'qdrant',
    secretSuffix: 'qdrant-secret',
    monogram: 'QD',
    accentColor: '#DC244C',
    primaryPort: 6333,
    secondaryPort: { port: 6334, label: 'gRPC' },
    summaryKey: 'Dedicated high-speed vector DB for AI / RAG apps',
    alwaysPvc: true,
    defaultStorageSize: '10Gi',
    optionalSecret: true,
    defaultSecretEnabled: true,
    secretToggleLabelKey: 'Enable API key authentication (Auto Secret)',
  },
  {
    kind: 'rustfs',
    category: 'storage',
    title: 'RustFS (S3)',
    version: '1.0.7',
    image: 'rustfs/rustfs:1.0.7',
    defaultShortName: 's3',
    secretSuffix: 's3-secret',
    monogram: 'S3',
    accentColor: '#EA580C',
    primaryPort: 9000,
    secondaryPort: { port: 9001, label: 'Console' },
    summaryKey: 'S3-compatible object storage with Web Console',
    hasUser: true,
    userLabelKey: 'Access Key',
    alwaysPvc: true,
    defaultStorageSize: '20Gi',
    alwaysSecret: true,
    hasWebUi: true,
  },
  {
    kind: 'mailpit',
    category: 'storage',
    title: 'Mailpit',
    version: 'v1.34',
    image: 'axllent/mailpit:v1.34',
    defaultShortName: 'mailpit',
    monogram: 'MP',
    accentColor: '#0284C7',
    primaryPort: 1025,
    secondaryPort: { port: 8025, label: 'Web UI' },
    summaryKey: 'Zero-config dev SMTP email catcher & inbox UI',
    defaultStorageSize: '5Gi',
    hasWebUi: true,
  },
];

export interface DetectedService {
  kind: ServiceKind;
  componentName: string;
  label: string;
  envVars: EnvVarEntry[];
}

export interface ExpectedSecretRef {
  secretName: string;
  keys: string[];
  components: string[];
}

export interface ComponentTraitLike {
  type?: string;
  properties?: Record<string, any> | string;
}

export interface ComponentLike {
  name: string;
  properties?: Record<string, any>;
  traits?: ComponentTraitLike[];
}

function findEnvItem(envList: any[] | undefined, name: string): EnvVarEntry | undefined {
  if (!Array.isArray(envList)) {
    return undefined;
  }
  return envList.find((item) => item && typeof item === 'object' && item.name === name);
}

function findPortByNumber(properties: Record<string, any> | undefined, target: number): number | undefined {
  if (properties && Array.isArray(properties.ports)) {
    const match = properties.ports.find((p: any) => Number(p?.port) === target);
    if (match) {
      return Number(match.port);
    }
  }
  return undefined;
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

function cloneEnvSource(
  source: EnvVarEntry | undefined,
  targetName: string,
  fallbackValue?: string
): EnvVarEntry | undefined {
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
      const port = findPortByNumber(props, 5432) || firstPort(props, 5432);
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

    if (image.includes('mariadb') || nameLower.includes('mariadb')) {
      const port = findPortByNumber(props, 3306) || firstPort(props, 3306);
      const dbEntry = cloneEnvSource(
        findEnvItem(envList, 'MARIADB_DATABASE') || findEnvItem(envList, 'MYSQL_DATABASE'),
        'MYSQL_DATABASE'
      );
      const userEntry = cloneEnvSource(
        findEnvItem(envList, 'MARIADB_USER') || findEnvItem(envList, 'MYSQL_USER'),
        'MYSQL_USER',
        'root'
      )!;
      const passEntry = cloneEnvSource(
        findEnvItem(envList, 'MARIADB_PASSWORD') ||
          findEnvItem(envList, 'MARIADB_ROOT_PASSWORD') ||
          findEnvItem(envList, 'MYSQL_PASSWORD'),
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
        kind: 'mariadb',
        componentName: comp.name,
        label: `MariaDB (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('mysql') || nameLower.includes('mysql')) {
      const port = findPortByNumber(props, 3306) || firstPort(props, 3306);
      const dbEntry = cloneEnvSource(findEnvItem(envList, 'MYSQL_DATABASE'), 'MYSQL_DATABASE');
      const userEntry = cloneEnvSource(findEnvItem(envList, 'MYSQL_USER'), 'MYSQL_USER', 'root')!;
      const passEntry = cloneEnvSource(
        findEnvItem(envList, 'MYSQL_PASSWORD') || findEnvItem(envList, 'MYSQL_ROOT_PASSWORD'),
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

    if (image.includes('mongo') || nameLower.includes('mongo')) {
      const port = findPortByNumber(props, 27017) || firstPort(props, 27017);
      const dbEntry = cloneEnvSource(findEnvItem(envList, 'MONGO_INITDB_DATABASE'), 'MONGO_DATABASE');
      const userEntry = cloneEnvSource(findEnvItem(envList, 'MONGO_INITDB_ROOT_USERNAME'), 'MONGO_USER');
      const passEntry = cloneEnvSource(findEnvItem(envList, 'MONGO_INITDB_ROOT_PASSWORD'), 'MONGO_PASSWORD');

      const vars: EnvVarEntry[] = [
        { name: 'MONGO_HOST', value: comp.name },
        { name: 'MONGO_PORT', value: String(port) },
      ];
      if (dbEntry) {
        vars.push(dbEntry);
      }
      if (userEntry) {
        vars.push(userEntry);
      }
      if (passEntry) {
        vars.push(passEntry);
      }
      detected.push({
        kind: 'mongodb',
        componentName: comp.name,
        label: `MongoDB (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('valkey') || nameLower.includes('valkey')) {
      const port = findPortByNumber(props, 6379) || firstPort(props, 6379);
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
        kind: 'valkey',
        componentName: comp.name,
        label: `Valkey (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('redis') || nameLower.includes('redis')) {
      const port = findPortByNumber(props, 6379) || firstPort(props, 6379);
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
      continue;
    }

    if (image.includes('nats') || nameLower.includes('nats')) {
      const port = findPortByNumber(props, 4222) || firstPort(props, 4222);
      detected.push({
        kind: 'nats',
        componentName: comp.name,
        label: `NATS (${comp.name})`,
        envVars: [
          { name: 'NATS_URL', value: `nats://${comp.name}:${port}` },
          { name: 'NATS_HOST', value: comp.name },
          { name: 'NATS_PORT', value: String(port) },
        ],
      });
      continue;
    }

    if (image.includes('rabbitmq') || nameLower.includes('rabbitmq')) {
      const port = findPortByNumber(props, 5672) || firstPort(props, 5672);
      const userEntry = cloneEnvSource(findEnvItem(envList, 'RABBITMQ_DEFAULT_USER'), 'RABBITMQ_USER', 'guest')!;
      const passEntry = cloneEnvSource(findEnvItem(envList, 'RABBITMQ_DEFAULT_PASS'), 'RABBITMQ_PASSWORD');
      const vars: EnvVarEntry[] = [
        { name: 'RABBITMQ_HOST', value: comp.name },
        { name: 'RABBITMQ_PORT', value: String(port) },
        userEntry,
      ];
      if (passEntry) {
        vars.push(passEntry);
      }
      detected.push({
        kind: 'rabbitmq',
        componentName: comp.name,
        label: `RabbitMQ (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('meilisearch') || nameLower.includes('meili')) {
      const port = findPortByNumber(props, 7700) || firstPort(props, 7700);
      const keyEntry = cloneEnvSource(findEnvItem(envList, 'MEILI_MASTER_KEY'), 'MEILI_MASTER_KEY');
      const vars: EnvVarEntry[] = [
        { name: 'MEILI_URL', value: `http://${comp.name}:${port}` },
        { name: 'MEILI_HOST', value: comp.name },
      ];
      if (keyEntry) {
        vars.push(keyEntry);
      }
      detected.push({
        kind: 'meilisearch',
        componentName: comp.name,
        label: `Meilisearch (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('qdrant') || nameLower.includes('qdrant')) {
      const port = findPortByNumber(props, 6333) || firstPort(props, 6333);
      const grpcPort = findPortByNumber(props, 6334) || 6334;
      const keyEntry = cloneEnvSource(findEnvItem(envList, 'QDRANT__SERVICE__API_KEY'), 'QDRANT_API_KEY');
      const vars: EnvVarEntry[] = [
        { name: 'QDRANT_URL', value: `http://${comp.name}:${port}` },
        { name: 'QDRANT_HOST', value: comp.name },
        { name: 'QDRANT_PORT', value: String(port) },
        { name: 'QDRANT_GRPC_PORT', value: String(grpcPort) },
      ];
      if (keyEntry) {
        vars.push(keyEntry);
      }
      detected.push({
        kind: 'qdrant',
        componentName: comp.name,
        label: `Qdrant (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('rustfs') || image.includes('minio') || nameLower.endsWith('-s3') || nameLower.includes('rustfs') || nameLower.includes('minio')) {
      const port = findPortByNumber(props, 9000) || firstPort(props, 9000);
      const accessEntry = cloneEnvSource(
        findEnvItem(envList, 'RUSTFS_ACCESS_KEY') || findEnvItem(envList, 'MINIO_ROOT_USER'),
        'S3_ACCESS_KEY_ID'
      );
      const secretEntry = cloneEnvSource(
        findEnvItem(envList, 'RUSTFS_SECRET_KEY') || findEnvItem(envList, 'MINIO_ROOT_PASSWORD'),
        'S3_SECRET_ACCESS_KEY'
      );
      const vars: EnvVarEntry[] = [{ name: 'S3_ENDPOINT', value: `http://${comp.name}:${port}` }];
      if (accessEntry) {
        vars.push(accessEntry);
      }
      if (secretEntry) {
        vars.push(secretEntry);
      }
      vars.push({ name: 'S3_FORCE_PATH_STYLE', value: 'true' });
      detected.push({
        kind: 'rustfs',
        componentName: comp.name,
        label: `S3 (${comp.name})`,
        envVars: vars,
      });
      continue;
    }

    if (image.includes('mailpit') || nameLower.includes('mailpit')) {
      const smtpPort = findPortByNumber(props, 1025) || firstPort(props, 1025);
      const uiPort = findPortByNumber(props, 8025) || 8025;
      detected.push({
        kind: 'mailpit',
        componentName: comp.name,
        label: `Mailpit (${comp.name})`,
        envVars: [
          { name: 'SMTP_HOST', value: comp.name },
          { name: 'SMTP_PORT', value: String(smtpPort) },
          { name: 'MAILPIT_UI_URL', value: `http://${comp.name}:${uiPort}` },
        ],
      });
    }
  }

  return detected;
}

function parseTraitProperties(raw: Record<string, any> | string | undefined): Record<string, any> | undefined {
  if (!raw) {
    return undefined;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : undefined;
    } catch (_err) {
      return undefined;
    }
  }
  return typeof raw === 'object' ? raw : undefined;
}

// extractSecretRefs scans components for valueFrom.secretKeyRef, volumeMounts.secret, and storage/volumes
// traits so the Secrets UI can filter by component, show Pod injection scope, and highlight missing Secrets.
export function extractSecretRefs(components: ComponentLike[]): ExpectedSecretRef[] {
  const bySecret = new Map<string, { keys: Set<string>; components: Set<string> }>();

  const recordRef = (rawSecretName: unknown, compName: string, rawKey?: unknown) => {
    const secName = typeof rawSecretName === 'string' ? rawSecretName.trim() : '';
    if (!secName || !compName) {
      return;
    }
    let bucket = bySecret.get(secName);
    if (!bucket) {
      bucket = { keys: new Set<string>(), components: new Set<string>() };
      bySecret.set(secName, bucket);
    }
    bucket.components.add(compName);
    const keyName = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (keyName) {
      bucket.keys.add(keyName);
    }
  };

  for (const comp of components) {
    const rawEnv = comp.properties && comp.properties.env;
    const envList: any[] = Array.isArray(rawEnv) ? rawEnv : [];
    for (const entry of envList) {
      const ref = entry?.valueFrom?.secretKeyRef;
      if (ref?.name && ref?.key) {
        recordRef(ref.name, comp.name, ref.key);
      }
    }

    const volSecrets = comp.properties?.volumeMounts?.secret;
    if (Array.isArray(volSecrets)) {
      for (const vol of volSecrets) {
        const secName = vol?.secretName || vol?.name;
        recordRef(secName, comp.name);
        if (Array.isArray(vol?.items)) {
          for (const item of vol.items) {
            recordRef(secName, comp.name, item?.key);
          }
        }
      }
    }

    if (Array.isArray(comp.traits)) {
      for (const trait of comp.traits) {
        const tProps = parseTraitProperties(trait?.properties);
        if (!tProps) {
          continue;
        }
        if (Array.isArray(tProps.secret)) {
          for (const sec of tProps.secret) {
            const secName = sec?.secretName || sec?.name;
            recordRef(secName, comp.name);
            if (sec?.mountToEnv?.secretKey) {
              recordRef(secName, comp.name, sec.mountToEnv.secretKey);
            }
            if (Array.isArray(sec?.mountToEnvs)) {
              for (const m of sec.mountToEnvs) {
                recordRef(secName, comp.name, m?.secretKey);
              }
            }
            if (Array.isArray(sec?.items)) {
              for (const item of sec.items) {
                recordRef(secName, comp.name, item?.key);
              }
            }
          }
        }
        if (Array.isArray(tProps.volumes)) {
          for (const vol of tProps.volumes) {
            if (vol?.type === 'secret' || vol?.secret?.secretName) {
              recordRef(vol?.secretName || vol?.secret?.secretName || vol?.name, comp.name);
            }
          }
        }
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
export function mergeEnvVars(
  existing: any[] | undefined,
  additions: EnvVarEntry[]
): { merged: any[]; addedCount: number } {
  const base = Array.isArray(existing) ? existing.map((item) => ({ ...item })) : [];
  const present = new Set<string>(
    base.map((item) => (item && typeof item.name === 'string' ? item.name : '')).filter(Boolean)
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

function buildStorageTrait(volumeName: string, mountPath: string, storageSize: string): { type: string; properties: string } {
  return {
    type: 'storage',
    properties: JSON.stringify({
      pvc: [
        {
          name: volumeName,
          mountPath,
          storageClassName: 'standard-rwo',
          resources: {
            requests: {
              storage: storageSize,
            },
          },
        },
      ],
    }),
  };
}

function secretRefEnv(envName: string, secretName: string, key = envName): EnvVarEntry {
  return {
    name: envName,
    valueFrom: {
      secretKeyRef: {
        name: secretName,
        key,
      },
    },
  };
}

// normalizePostgresExtensions cleans, deduplicates, and resolves prerequisites (e.g. vectorscale -> vector).
export function normalizePostgresExtensions(extensions: string[], enablePgVector?: boolean): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const add = (ext: string) => {
    const clean = (ext || '').trim().toLowerCase();
    if (!clean || !/^[a-z0-9_]+$/.test(clean) || seen.has(clean)) {
      return;
    }
    const meta = POSTGRES_EXTENSIONS.find((item) => item.name === clean);
    if (meta?.requires) {
      for (const req of meta.requires) {
        add(req);
      }
    }
    seen.add(clean);
    ordered.push(clean);
  };

  if (enablePgVector) {
    add('vector');
  }
  for (const ext of extensions) {
    add(ext);
  }
  return ordered;
}

export interface PostgresPresetOptions {
  appName: string;
  shortName: string;
  dbName: string;
  dbUser: string;
  secretName: string;
  storageSize: string;
  enablePgVector?: boolean;
  extensions?: string[];
  enablePgStatStatements?: boolean;
}

// buildPostgresPreset builds a standard KubeVela statefulset + storage (+ annotations) component
// matching the k8s-platform conventions (PostgreSQL 18 PGDATA=/var/lib/postgresql, standard-rwo PVC).
export function buildPostgresPreset(opts: PostgresPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const extensions = normalizePostgresExtensions(opts.extensions || [], opts.enablePgVector);
  const properties: Record<string, any> = {
    image: 'postgres:18',
    ports: [{ port: 5432, expose: true }],
    env: [
      { name: 'POSTGRES_DB', value: opts.dbName },
      { name: 'POSTGRES_USER', value: opts.dbUser },
      secretRefEnv('POSTGRES_PASSWORD', opts.secretName),
    ],
  };

  if (opts.enablePgStatStatements) {
    properties.args = ['-c', 'shared_preload_libraries=pg_stat_statements'];
  }

  const traits: Array<{ type: string; properties: string }> = [
    buildStorageTrait(`${opts.shortName}-data`, '/var/lib/postgresql', opts.storageSize),
  ];

  if (extensions.length > 0) {
    traits.push({
      type: 'annotations',
      properties: JSON.stringify({
        'wax100.io/postgres-extensions': extensions.join(','),
      }),
    });
  }

  return {
    name: fullName,
    alias: 'PostgreSQL 18',
    description: extensions.length > 0 ? `PostgreSQL 18 (${extensions.join(', ')})` : 'PostgreSQL 18',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits,
  };
}

export interface RedisPresetOptions {
  appName: string;
  shortName: string;
  enablePersistence?: boolean;
  storageSize?: string;
  enableAuth?: boolean;
  secretName?: string;
}

function buildRedisLikePreset(
  opts: RedisPresetOptions,
  cfg: { image: string; binary: string; alias: string; description: string }
): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties: Record<string, any> = {
    image: cfg.image,
    ports: [{ port: 6379, expose: true }],
  };

  if (opts.enableAuth && opts.secretName) {
    properties.env = [secretRefEnv('REDIS_PASSWORD', opts.secretName)];
    const flags = opts.enablePersistence ? ' --appendonly yes --dir /data' : '';
    properties.cmd = ['sh', '-c'];
    properties.args = [`exec ${cfg.binary} --requirepass "$REDIS_PASSWORD"${flags}`];
  } else if (opts.enablePersistence) {
    properties.args = [cfg.binary, '--appendonly', 'yes', '--dir', '/data'];
  }

  const traits: Array<{ type: string; properties: string }> = [];
  if (opts.enablePersistence) {
    traits.push(buildStorageTrait(`${opts.shortName}-data`, '/data', opts.storageSize || '5Gi'));
  }

  return {
    name: fullName,
    alias: cfg.alias,
    description: cfg.description,
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits,
  };
}

export function buildRedisPreset(opts: RedisPresetOptions): ApplicationComponentConfig {
  return buildRedisLikePreset(opts, {
    image: 'redis:7-alpine',
    binary: 'redis-server',
    alias: 'Redis 7',
    description: 'Redis 7 (Alpine)',
  });
}

export function buildValkeyPreset(opts: RedisPresetOptions): ApplicationComponentConfig {
  return buildRedisLikePreset(opts, {
    image: 'valkey/valkey:8-alpine',
    binary: 'valkey-server',
    alias: 'Valkey 8',
    description: 'Valkey 8 (Alpine)',
  });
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
      secretRefEnv('MYSQL_ROOT_PASSWORD', opts.secretName),
      secretRefEnv('MYSQL_PASSWORD', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'MySQL 8.0',
    description: 'MySQL 8.0',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/var/lib/mysql', opts.storageSize)],
  };
}

export function buildMariadbPreset(opts: MysqlPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'mariadb:11',
    ports: [{ port: 3306, expose: true }],
    env: [
      { name: 'MARIADB_DATABASE', value: opts.dbName },
      { name: 'MARIADB_USER', value: opts.dbUser },
      secretRefEnv('MARIADB_ROOT_PASSWORD', opts.secretName),
      secretRefEnv('MARIADB_PASSWORD', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'MariaDB 11',
    description: 'MariaDB 11',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/var/lib/mysql', opts.storageSize)],
  };
}

export interface MongodbPresetOptions {
  appName: string;
  shortName: string;
  dbName: string;
  dbUser: string;
  secretName: string;
  storageSize: string;
}

export function buildMongodbPreset(opts: MongodbPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'mongo:8',
    ports: [{ port: 27017, expose: true }],
    env: [
      { name: 'MONGO_INITDB_DATABASE', value: opts.dbName },
      { name: 'MONGO_INITDB_ROOT_USERNAME', value: opts.dbUser },
      secretRefEnv('MONGO_INITDB_ROOT_PASSWORD', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'MongoDB 8',
    description: 'MongoDB 8',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/data/db', opts.storageSize)],
  };
}

export interface NatsPresetOptions {
  appName: string;
  shortName: string;
  enableJetStream?: boolean;
  storageSize?: string;
}

export function buildNatsPreset(opts: NatsPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const args = ['nats-server', '-m', '8222'];
  const traits: Array<{ type: string; properties: string }> = [];
  if (opts.enableJetStream) {
    args.push('-js', '-sd', '/data');
    traits.push(buildStorageTrait(`${opts.shortName}-data`, '/data', opts.storageSize || '5Gi'));
  }

  const properties = {
    image: 'nats:2-alpine',
    ports: [
      { port: 4222, name: 'client', expose: true },
      { port: 8222, name: 'monitor', expose: true },
    ],
    args,
  };

  return {
    name: fullName,
    alias: 'NATS 2',
    description: opts.enableJetStream ? 'NATS 2 (JetStream)' : 'NATS 2',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits,
  };
}

export interface RabbitmqPresetOptions {
  appName: string;
  shortName: string;
  user: string;
  secretName: string;
  storageSize: string;
}

export function buildRabbitmqPreset(opts: RabbitmqPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'rabbitmq:4-management-alpine',
    ports: [
      { port: 5672, name: 'amqp', expose: true },
      { port: 15672, name: 'management', expose: true },
    ],
    env: [
      { name: 'RABBITMQ_DEFAULT_USER', value: opts.user },
      secretRefEnv('RABBITMQ_DEFAULT_PASS', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'RabbitMQ 4',
    description: 'RabbitMQ 4 (Management UI)',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/var/lib/rabbitmq', opts.storageSize)],
  };
}

export interface MeilisearchPresetOptions {
  appName: string;
  shortName: string;
  secretName: string;
  storageSize: string;
}

export function buildMeilisearchPreset(opts: MeilisearchPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'getmeili/meilisearch:v1.58',
    ports: [{ port: 7700, expose: true }],
    env: [
      { name: 'MEILI_ENV', value: 'development' },
      { name: 'MEILI_NO_ANALYTICS', value: 'true' },
      secretRefEnv('MEILI_MASTER_KEY', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'Meilisearch',
    description: 'Meilisearch v1.58',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/meili_data', opts.storageSize)],
  };
}

export interface QdrantPresetOptions {
  appName: string;
  shortName: string;
  storageSize: string;
  enableAuth?: boolean;
  secretName?: string;
}

export function buildQdrantPreset(opts: QdrantPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const env: EnvVarEntry[] = [];
  if (opts.enableAuth && opts.secretName) {
    env.push(secretRefEnv('QDRANT__SERVICE__API_KEY', opts.secretName));
  }

  const properties: Record<string, any> = {
    image: 'qdrant/qdrant:v1.20',
    ports: [
      { port: 6333, name: 'http', expose: true },
      { port: 6334, name: 'grpc', expose: true },
    ],
  };
  if (env.length > 0) {
    properties.env = env;
  }

  return {
    name: fullName,
    alias: 'Qdrant',
    description: 'Qdrant v1.20 (Vector DB)',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [buildStorageTrait(`${opts.shortName}-data`, '/qdrant/storage', opts.storageSize)],
  };
}

export interface RustfsPresetOptions {
  appName: string;
  shortName: string;
  accessKey: string;
  secretName: string;
  storageSize: string;
}

export function buildRustfsPreset(opts: RustfsPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'rustfs/rustfs:1.0.7',
    ports: [
      { port: 9000, name: 's3', expose: true },
      { port: 9001, name: 'console', expose: true },
    ],
    env: [
      { name: 'RUSTFS_VOLUMES', value: '/data' },
      { name: 'RUSTFS_CONSOLE_ENABLE', value: 'true' },
      { name: 'RUSTFS_ACCESS_KEY', value: opts.accessKey },
      secretRefEnv('RUSTFS_SECRET_KEY', opts.secretName),
    ],
  };

  return {
    name: fullName,
    alias: 'RustFS (S3)',
    description: 'RustFS 1.0.7 (S3-compatible Object Storage)',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [
      buildStorageTrait(`${opts.shortName}-data`, '/data', opts.storageSize),
      {
        type: 'podsecuritycontext',
        properties: JSON.stringify({
          fsGroup: 10001,
          runAsUser: 10001,
          runAsGroup: 10001,
          runAsNonRoot: true,
        }),
      },
    ],
  };
}

export interface MailpitPresetOptions {
  appName: string;
  shortName: string;
}

export function buildMailpitPreset(opts: MailpitPresetOptions): ApplicationComponentConfig {
  const fullName = `${opts.appName}-${opts.shortName}`;
  const properties = {
    image: 'axllent/mailpit:v1.34',
    ports: [
      { port: 1025, name: 'smtp', expose: true },
      { port: 8025, name: 'http', expose: true },
    ],
  };

  return {
    name: fullName,
    alias: 'Mailpit',
    description: 'Mailpit v1.34 (Dev SMTP + Web UI)',
    componentType: 'statefulset',
    properties: JSON.stringify(properties),
    traits: [],
  };
}

export interface UnifiedServicePresetOptions {
  kind: ServiceKind;
  appName: string;
  shortName: string;
  dbName: string;
  user: string;
  secretName: string;
  storageSize: string;
  enablePersistence: boolean;
  enableAuth: boolean;
  pgExtensions: string[];
  enablePgStatStatements: boolean;
  addons?: string[];
}

export function getRequiredSecretKeys(kind: ServiceKind, enableAuth: boolean): string[] {
  switch (kind) {
    case 'postgres':
      return ['POSTGRES_PASSWORD'];
    case 'mysql':
      return ['MYSQL_ROOT_PASSWORD', 'MYSQL_PASSWORD'];
    case 'mariadb':
      return ['MARIADB_ROOT_PASSWORD', 'MARIADB_PASSWORD'];
    case 'mongodb':
      return ['MONGO_INITDB_ROOT_PASSWORD'];
    case 'redis':
    case 'valkey':
      return enableAuth ? ['REDIS_PASSWORD'] : [];
    case 'rabbitmq':
      return ['RABBITMQ_DEFAULT_PASS'];
    case 'meilisearch':
      return ['MEILI_MASTER_KEY'];
    case 'qdrant':
      return enableAuth ? ['QDRANT__SERVICE__API_KEY'] : [];
    case 'rustfs':
      return ['RUSTFS_SECRET_KEY'];
    case 'nats':
    case 'mailpit':
    default:
      return [];
  }
}

export function previewAutoFillEnvNames(kind: ServiceKind, enableAuth: boolean): string[] {
  switch (kind) {
    case 'postgres':
      return ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'];
    case 'mysql':
    case 'mariadb':
      return ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD'];
    case 'mongodb':
      return ['MONGO_HOST', 'MONGO_PORT', 'MONGO_DATABASE', 'MONGO_USER', 'MONGO_PASSWORD'];
    case 'redis':
    case 'valkey':
      return enableAuth
        ? ['REDIS_HOST', 'REDIS_PORT', 'REDIS_USER', 'REDIS_PASSWORD']
        : ['REDIS_HOST', 'REDIS_PORT', 'REDIS_USER'];
    case 'nats':
      return ['NATS_URL', 'NATS_HOST', 'NATS_PORT'];
    case 'rabbitmq':
      return ['RABBITMQ_HOST', 'RABBITMQ_PORT', 'RABBITMQ_USER', 'RABBITMQ_PASSWORD'];
    case 'meilisearch':
      return ['MEILI_URL', 'MEILI_HOST', 'MEILI_MASTER_KEY'];
    case 'qdrant':
      return enableAuth
        ? ['QDRANT_URL', 'QDRANT_HOST', 'QDRANT_PORT', 'QDRANT_GRPC_PORT', 'QDRANT_API_KEY']
        : ['QDRANT_URL', 'QDRANT_HOST', 'QDRANT_PORT', 'QDRANT_GRPC_PORT'];
    case 'rustfs':
      return ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_FORCE_PATH_STYLE'];
    case 'mailpit':
      return ['SMTP_HOST', 'SMTP_PORT', 'MAILPIT_UI_URL'];
  }
}

export function buildServicePreset(opts: UnifiedServicePresetOptions): ApplicationComponentConfig {
  let result: ApplicationComponentConfig;
  switch (opts.kind) {
    case 'postgres':
      return buildPostgresPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
        extensions: opts.pgExtensions,
        enablePgStatStatements: opts.enablePgStatStatements,
      });
    case 'mysql':
      result = buildMysqlPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'mariadb':
      result = buildMariadbPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'mongodb':
      result = buildMongodbPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'redis':
      result = buildRedisPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enablePersistence: opts.enablePersistence,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
      break;
    case 'valkey':
      result = buildValkeyPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enablePersistence: opts.enablePersistence,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
      break;
    case 'nats':
      result = buildNatsPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enableJetStream: opts.enablePersistence || (opts.addons || []).includes('jetstream'),
        storageSize: opts.storageSize,
      });
      break;
    case 'rabbitmq':
      result = buildRabbitmqPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        user: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'meilisearch':
      result = buildMeilisearchPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'qdrant':
      result = buildQdrantPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
      break;
    case 'rustfs':
      result = buildRustfsPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        accessKey: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
      break;
    case 'mailpit':
      result = buildMailpitPreset({
        appName: opts.appName,
        shortName: opts.shortName,
      });
      break;
  }

  const effectiveAddons =
    opts.kind === 'nats' && opts.enablePersistence
      ? Array.from(new Set([...(opts.addons || []), 'jetstream']))
      : opts.addons || [];
  if (effectiveAddons.length > 0 && SERVICE_ADDONS[opts.kind]) {
    const parsedProps = JSON.parse(result.properties || '{}');
    const updatedProps = applyServiceAddonsToProperties(opts.kind, parsedProps, effectiveAddons);
    result.properties = JSON.stringify(updatedProps);
    if (opts.kind === 'redis' && effectiveAddons.includes('redis8_modules')) {
      result.alias = 'Redis 8';
    }
    if (opts.kind === 'valkey' && effectiveAddons.includes('valkey_bundle')) {
      result.alias = 'Valkey 8 Bundle';
    }
  }
  return result;
}

export const POSTGRES_EXTENSIONS_ANNOTATION_KEY = 'wax100.io/postgres-extensions';

export interface TraitLike {
  type: string;
  alias?: string;
  description?: string;
  properties?: any;
}

// parseTraitPropertiesObject safely normalizes a trait's properties (JSON string or plain object).
export function parseTraitPropertiesObject(raw: any): Record<string, any> {
  if (!raw) {
    return {};
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ...raw };
  }
  return {};
}

export function findAnnotationsTrait<T extends TraitLike>(traits?: T[]): T | undefined {
  if (!Array.isArray(traits)) {
    return undefined;
  }
  return traits.find((t) => {
    const baseType = (t?.type || '').split('@')[0];
    return baseType === 'annotations';
  });
}

// parsePostgresExtensionsFromTraits extracts configured extensions from the annotations trait.
export function parsePostgresExtensionsFromTraits(traits?: TraitLike[]): string[] {
  const annTrait = findAnnotationsTrait(traits);
  if (!annTrait) {
    return [];
  }
  const props = parseTraitPropertiesObject(annTrait.properties);
  const raw = props[POSTGRES_EXTENSIONS_ANNOTATION_KEY];
  if (typeof raw !== 'string' || !raw.trim()) {
    return [];
  }
  return normalizePostgresExtensions(raw.split(','));
}

// hasPgStatStatementsArg returns true if Postgres container args enable pg_stat_statements via shared_preload_libraries.
export function hasPgStatStatementsArg(args: any): boolean {
  if (!Array.isArray(args)) {
    return false;
  }
  return args.some((entry) => {
    if (typeof entry !== 'string') {
      return false;
    }
    const m = entry.match(/^shared_preload_libraries=(.+)$/);
    if (!m) {
      return false;
    }
    return m[1]
      .split(',')
      .map((s) => s.trim())
      .includes('pg_stat_statements');
  });
}

// applyPgStatStatementsArg adds or removes pg_stat_statements in Postgres container args without clobbering other args.
export function applyPgStatStatementsArg(args: any, enabled: boolean): string[] | undefined {
  const list: string[] = Array.isArray(args) ? args.map((v) => String(v)) : [];
  const next: string[] = [];
  let handled = false;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const m = item.match(/^shared_preload_libraries=(.*)$/);
    if (!m) {
      next.push(item);
      continue;
    }
    handled = true;
    const libs = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (enabled) {
      if (!libs.includes('pg_stat_statements')) {
        libs.push('pg_stat_statements');
      }
      next.push(`shared_preload_libraries=${libs.join(',')}`);
    } else {
      const remaining = libs.filter((l) => l !== 'pg_stat_statements');
      if (remaining.length > 0) {
        next.push(`shared_preload_libraries=${remaining.join(',')}`);
      } else if (next.length > 0 && next[next.length - 1] === '-c') {
        next.pop();
      }
    }
  }

  if (enabled && !handled) {
    next.push('-c', 'shared_preload_libraries=pg_stat_statements');
  }

  return next.length > 0 ? next : undefined;
}

// buildUpdatedAnnotationsProperties updates only wax100.io/postgres-extensions, returning null if no keys remain.
export function buildUpdatedAnnotationsProperties(
  existingAnnotations: Record<string, any>,
  extensions: string[]
): Record<string, any> | null {
  const normalized = normalizePostgresExtensions(extensions);
  const next: Record<string, any> = { ...existingAnnotations };
  if (normalized.length > 0) {
    next[POSTGRES_EXTENSIONS_ANNOTATION_KEY] = normalized.join(',');
  } else {
    delete next[POSTGRES_EXTENSIONS_ANNOTATION_KEY];
  }
  return Object.keys(next).length > 0 ? next : null;
}

export function isPostgres18Image(image?: string): boolean {
  if (typeof image !== 'string' || !image.trim()) {
    return false;
  }
  return /:18([.@-]|$)/.test(image.trim());
}

// isPostgresComponentLike identifies existing PostgreSQL components from metadata, traits, or properties.
export function isPostgresComponentLike(comp: {
  name?: string;
  alias?: string;
  description?: string;
  properties?: Record<string, any>;
  traits?: TraitLike[];
}): boolean {
  const props = comp.properties || {};
  const image = typeof props.image === 'string' ? props.image.toLowerCase() : '';
  if (image.includes('postgres') || image.includes('pgvector')) {
    return true;
  }
  if (findPortByNumber(props, 5432) === 5432) {
    return true;
  }
  if (parsePostgresExtensionsFromTraits(comp.traits).length > 0) {
    return true;
  }
  const haystack = `${comp.name || ''} ${comp.alias || ''} ${comp.description || ''}`.toLowerCase();
  return haystack.includes('postgres') || haystack.includes('pgvector');
}

export function buildCreateExtensionSql(extensions: string[], enablePgStatStatements: boolean): string {
  const normalized = normalizePostgresExtensions(extensions);
  const lines = normalized.map((ext) => `CREATE EXTENSION IF NOT EXISTS "${ext}" CASCADE;`);
  if (enablePgStatStatements) {
    lines.push('CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";');
  }
  return lines.join('\n');
}

export interface ServiceAddonInfo {
  id: string;
  name: string;
  badge: string;
  summaryKey: string;
  args?: string[];
  env?: { name: string; value: string; defaultOffValue?: string };
  rabbitmqPlugins?: string[];
  extraPort?: { port: number; name: string };
  imageSwitch?: { enabled: string; disabled: string };
  usageHint?: string;
}

// Verified built-in plugins, modules, and runtime extensions for non-PostgreSQL services.
// Every flag, plugin, and module image has been verified against official Docker images.
export const SERVICE_ADDONS: Partial<Record<ServiceKind, ServiceAddonInfo[]>> = {
  mysql: [
    {
      id: 'ngram',
      name: 'ngram (CJK / JP)',
      badge: 'CJK / JP',
      summaryKey: 'Japanese / CJK 2-gram full-text parser (WITH PARSER ngram)',
      args: ['--ngram-token-size=2'],
      usageHint: 'CREATE FULLTEXT INDEX ft_idx ON articles(body) WITH PARSER ngram;',
    },
    {
      id: 'ja_collation',
      name: 'utf8mb4_ja_0900_as_cs',
      badge: 'Collation',
      summaryKey: 'Japanese accent & kana-sensitive default server collation',
      args: ['--character-set-server=utf8mb4', '--collation-server=utf8mb4_ja_0900_as_cs'],
    },
    {
      id: 'event_scheduler',
      name: 'event_scheduler',
      badge: 'Scheduler',
      summaryKey: 'Built-in cron-like SQL Event Scheduler (CREATE EVENT)',
      args: ['--event-scheduler=ON'],
      usageHint: 'SHOW VARIABLES LIKE \'event_scheduler\';',
    },
    {
      id: 'slow_query_log',
      name: 'slow_query_log',
      badge: 'Monitoring',
      summaryKey: 'Log slow queries (> 1s) for performance tuning',
      args: ['--slow-query-log=1', '--long-query-time=1'],
    },
    {
      id: 'mysql_clone',
      name: 'mysql_clone',
      badge: 'Plugin',
      summaryKey: 'Official InnoDB online clone plugin (CLONE LOCAL DATA)',
      args: ['--plugin-load-add=mysql_clone.so'],
      usageHint: 'SELECT PLUGIN_NAME, PLUGIN_STATUS FROM INFORMATION_SCHEMA.PLUGINS WHERE PLUGIN_NAME = \'clone\';',
    },
    {
      id: 'connection_control',
      name: 'connection_control',
      badge: 'Security',
      summaryKey: 'Brute-force login delay protection plugin',
      args: ['--plugin-load-add=connection_control.so'],
    },
    {
      id: 'ddl_rewriter',
      name: 'ddl_rewriter',
      badge: 'Plugin',
      summaryKey: 'Official DDL rewriter plugin for legacy schema compatibility',
      args: ['--plugin-load-add=ddl_rewriter.so'],
    },
    {
      id: 'skip_log_bin',
      name: 'skip_log_bin',
      badge: 'Dev Disk',
      summaryKey: 'Disable binary logs to save PVC storage in Dev',
      args: ['--skip-log-bin'],
    },
    {
      id: 'native_password',
      name: 'mysql_native_password',
      badge: 'Compat',
      summaryKey: 'Legacy client authentication compatibility',
      args: ['--default-authentication-plugin=mysql_native_password'],
    },
  ],
  mariadb: [
    {
      id: 'server_audit',
      name: 'server_audit',
      badge: 'Audit',
      summaryKey: 'Official MariaDB Audit Plugin (connections & query audit)',
      args: ['--plugin-load-add=server_audit.so'],
      usageHint: 'SHOW PLUGINS;',
    },
    {
      id: 'query_response_time',
      name: 'query_response_time',
      badge: 'Monitoring',
      summaryKey: 'Query response time histogram (INFORMATION_SCHEMA)',
      args: ['--plugin-load-add=query_response_time.so'],
      usageHint: 'SELECT * FROM INFORMATION_SCHEMA.QUERY_RESPONSE_TIME;',
    },
    {
      id: 'metadata_lock_info',
      name: 'metadata_lock_info',
      badge: 'Debug',
      summaryKey: 'Inspect active metadata locks via INFORMATION_SCHEMA',
      args: ['--plugin-load-add=metadata_lock_info.so'],
      usageHint: 'SELECT * FROM INFORMATION_SCHEMA.METADATA_LOCK_INFO;',
    },
    {
      id: 'ha_federatedx',
      name: 'ha_federatedx',
      badge: 'Engine',
      summaryKey: 'FederatedX storage engine to query remote MySQL/MariaDB tables',
      args: ['--plugin-load-add=ha_federatedx.so'],
    },
    {
      id: 'ha_archive',
      name: 'ha_archive',
      badge: 'Engine',
      summaryKey: 'High-compression ARCHIVE storage engine for append-only logs',
      args: ['--plugin-load-add=ha_archive.so'],
    },
    {
      id: 'disks',
      name: 'disks',
      badge: 'Ops',
      summaryKey: 'Inspect disk usage from SQL (INFORMATION_SCHEMA.DISKS)',
      args: ['--plugin-load-add=disks.so'],
    },
    {
      id: 'event_scheduler',
      name: 'event_scheduler',
      badge: 'Scheduler',
      summaryKey: 'Built-in cron-like SQL Event Scheduler (CREATE EVENT)',
      args: ['--event-scheduler=ON'],
    },
    {
      id: 'slow_query_log',
      name: 'slow_query_log',
      badge: 'Monitoring',
      summaryKey: 'Log slow queries (> 1s) for performance tuning',
      args: ['--slow-query-log=1', '--long-query-time=1'],
    },
  ],
  redis: [
    {
      id: 'redis8_modules',
      name: 'Redis 8 Modules Pack',
      badge: 'Vector / JSON',
      summaryKey: 'Switch to redis:8-alpine with RediSearch, VectorSet, RedisJSON, Bloom & TimeSeries',
      imageSwitch: { enabled: 'redis:8-alpine', disabled: 'redis:7-alpine' },
      usageHint: 'redis-cli MODULE LIST   # search, vectorset, ReJSON, bf, timeseries',
    },
    {
      id: 'keyspace_expiry',
      name: 'keyspace_events (Ex)',
      badge: 'Pub/Sub',
      summaryKey: 'Notify key expiration events (useful for TTL hooks & queues)',
      args: ['--notify-keyspace-events', 'Ex'],
    },
    {
      id: 'lru_cache',
      name: 'maxmemory LRU (256MB)',
      badge: 'Cache',
      summaryKey: 'Cap memory at 256MB with allkeys-lru automatic eviction',
      args: ['--maxmemory', '256mb', '--maxmemory-policy', 'allkeys-lru'],
    },
  ],
  valkey: [
    {
      id: 'valkey_bundle',
      name: 'Valkey Bundle Modules',
      badge: 'Vector / JSON',
      summaryKey: 'Switch to valkey/valkey-bundle:8-alpine with Vector Search, JSON & Bloom',
      imageSwitch: { enabled: 'valkey/valkey-bundle:8-alpine', disabled: 'valkey/valkey:8-alpine' },
      usageHint: 'valkey-cli MODULE LIST   # search, json, bf',
    },
    {
      id: 'keyspace_expiry',
      name: 'keyspace_events (Ex)',
      badge: 'Pub/Sub',
      summaryKey: 'Notify key expiration events (useful for TTL hooks & queues)',
      args: ['--notify-keyspace-events', 'Ex'],
    },
    {
      id: 'lru_cache',
      name: 'maxmemory LRU (256MB)',
      badge: 'Cache',
      summaryKey: 'Cap memory at 256MB with allkeys-lru automatic eviction',
      args: ['--maxmemory', '256mb', '--maxmemory-policy', 'allkeys-lru'],
    },
  ],
  mongodb: [
    {
      id: 'replset',
      name: 'Replica Set (rs0)',
      badge: 'Prisma / Tx',
      summaryKey: 'Single-node replica set required by Prisma, Transactions & Change Streams',
      args: ['--replSet', 'rs0'],
      usageHint:
        'mongosh -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "rs.initiate()"',
    },
    {
      id: 'profiler',
      name: 'Slow Query Profiler',
      badge: 'Monitoring',
      summaryKey: 'Record queries slower than 100ms in system.profile',
      args: ['--profile', '1', '--slowms', '100'],
    },
    {
      id: 'wiredtiger_cache',
      name: 'WiredTiger Cache 0.5GB',
      badge: 'Memory',
      summaryKey: 'Limit WiredTiger cache to 0.5GB to avoid OOMKill on small Pods',
      args: ['--wiredTigerCacheSizeGB', '0.5'],
    },
  ],
  rabbitmq: [
    {
      id: 'rabbitmq_stream',
      name: 'rabbitmq_stream',
      badge: 'Streams :5552',
      summaryKey: 'Kafka-like high-throughput append-only Streams (+ exposes port 5552)',
      rabbitmqPlugins: ['rabbitmq_stream', 'rabbitmq_stream_management'],
      extraPort: { port: 5552, name: 'stream' },
    },
    {
      id: 'rabbitmq_mqtt',
      name: 'rabbitmq_mqtt',
      badge: 'MQTT :1883',
      summaryKey: 'MQTT IoT messaging protocol (+ exposes port 1883)',
      rabbitmqPlugins: ['rabbitmq_mqtt'],
      extraPort: { port: 1883, name: 'mqtt' },
    },
    {
      id: 'rabbitmq_stomp',
      name: 'rabbitmq_stomp',
      badge: 'STOMP :61613',
      summaryKey: 'STOMP text messaging protocol (+ exposes port 61613)',
      rabbitmqPlugins: ['rabbitmq_stomp'],
      extraPort: { port: 61613, name: 'stomp' },
    },
    {
      id: 'rabbitmq_shovel',
      name: 'rabbitmq_shovel',
      badge: 'Plugin',
      summaryKey: 'Reliable queue-to-queue message forwarding with UI',
      rabbitmqPlugins: ['rabbitmq_shovel', 'rabbitmq_shovel_management'],
    },
    {
      id: 'rabbitmq_federation',
      name: 'rabbitmq_federation',
      badge: 'Plugin',
      summaryKey: 'Broker federation for cross-cluster exchanges & queues',
      rabbitmqPlugins: ['rabbitmq_federation', 'rabbitmq_federation_management'],
    },
    {
      id: 'rabbitmq_consistent_hash',
      name: 'consistent_hash_exchange',
      badge: 'Routing',
      summaryKey: 'Consistent hashing exchange for sharded worker consumers',
      rabbitmqPlugins: ['rabbitmq_consistent_hash_exchange'],
    },
    {
      id: 'rabbitmq_top',
      name: 'rabbitmq_top',
      badge: 'Monitoring',
      summaryKey: 'Live Erlang process & memory top view in Management UI',
      rabbitmqPlugins: ['rabbitmq_top'],
    },
  ],
  meilisearch: [
    {
      id: 'contains_filter',
      name: 'CONTAINS Filter',
      badge: 'Search',
      summaryKey: 'Enable experimental CONTAINS substring filter operator',
      env: { name: 'MEILI_EXPERIMENTAL_CONTAINS_FILTER', value: 'true' },
    },
    {
      id: 'metrics',
      name: 'Prometheus Metrics',
      badge: 'Monitoring',
      summaryKey: 'Expose /metrics endpoint for Prometheus scraping',
      env: { name: 'MEILI_EXPERIMENTAL_ENABLE_METRICS', value: 'true' },
    },
    {
      id: 'logs_route',
      name: 'Logs Stream API',
      badge: 'Debug',
      summaryKey: 'Enable /logs/stream runtime log inspection route',
      env: { name: 'MEILI_EXPERIMENTAL_ENABLE_LOGS_ROUTE', value: 'true' },
    },
    {
      id: 'production_mode',
      name: 'Production Mode',
      badge: 'Security',
      summaryKey: 'Switch MEILI_ENV to production (disables search preview UI)',
      env: { name: 'MEILI_ENV', value: 'production', defaultOffValue: 'development' },
    },
  ],
  nats: [
    {
      id: 'jetstream',
      name: 'JetStream (-js)',
      badge: 'Streams / KV',
      summaryKey: 'Enable JetStream persistent streams, KV store & Object store',
      args: ['-js', '-sd', '/data'],
    },
    {
      id: 'debug_trace',
      name: 'Debug & Trace (-DV)',
      badge: 'Debug',
      summaryKey: 'Log protocol debug & client message traces in stdout',
      args: ['-DV'],
    },
  ],
};

const EXTENSIBLE_SERVICE_KINDS = new Set<ServiceKind>([
  'postgres',
  'mysql',
  'mariadb',
  'redis',
  'valkey',
  'mongodb',
  'rabbitmq',
  'meilisearch',
  'nats',
]);

export function hasConfigurableExtensions(kind?: ServiceKind): boolean {
  return Boolean(kind && EXTENSIBLE_SERVICE_KINDS.has(kind));
}

// detectServiceKindForComponent identifies a component's service kind from either
// full ApplicationComponent (properties/traits) or lightweight ApplicationComponentBase (name/alias/description/traits).
export function detectServiceKindForComponent(comp: {
  name?: string;
  alias?: string;
  description?: string;
  properties?: Record<string, any>;
  traits?: TraitLike[];
}): ServiceKind | undefined {
  if (isPostgresComponentLike(comp)) {
    return 'postgres';
  }
  const props = comp.properties || {};
  const image = typeof props.image === 'string' ? props.image.toLowerCase() : '';
  const text = `${comp.name || ''} ${comp.alias || ''} ${comp.description || ''}`.toLowerCase();

  if (image.includes('mariadb') || text.includes('mariadb')) {
    return 'mariadb';
  }
  if (image.includes('mysql') || text.includes('mysql') || findPortByNumber(props, 3306) === 3306) {
    return 'mysql';
  }
  if (image.includes('mongo') || text.includes('mongo') || findPortByNumber(props, 27017) === 27017) {
    return 'mongodb';
  }
  if (image.includes('valkey') || text.includes('valkey')) {
    return 'valkey';
  }
  if (image.includes('redis') || text.includes('redis') || findPortByNumber(props, 6379) === 6379) {
    return 'redis';
  }
  if (image.includes('rabbitmq') || text.includes('rabbitmq') || findPortByNumber(props, 5672) === 5672) {
    return 'rabbitmq';
  }
  if (image.includes('meilisearch') || text.includes('meili') || findPortByNumber(props, 7700) === 7700) {
    return 'meilisearch';
  }
  if (image.includes('nats') || text.includes('nats') || findPortByNumber(props, 4222) === 4222) {
    return 'nats';
  }
  if (image.includes('qdrant') || text.includes('qdrant') || findPortByNumber(props, 6333) === 6333) {
    return 'qdrant';
  }
  if (image.includes('rustfs') || image.includes('minio') || text.includes('rustfs') || text.includes('minio')) {
    return 'rustfs';
  }
  if (image.includes('mailpit') || text.includes('mailpit')) {
    return 'mailpit';
  }
  return undefined;
}

function hasArgSequence(args: string[], seq: string[]): boolean {
  if (seq.length === 0 || args.length < seq.length) {
    return false;
  }
  for (let i = 0; i <= args.length - seq.length; i++) {
    let ok = true;
    for (let j = 0; j < seq.length; j++) {
      if (args[i + j] !== seq[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return true;
    }
  }
  return false;
}

function removeArgSequence(args: string[], seq: string[]): string[] {
  if (seq.length === 0) {
    return args;
  }
  const out: string[] = [];
  let i = 0;
  while (i < args.length) {
    let match = i <= args.length - seq.length;
    if (match) {
      for (let j = 0; j < seq.length; j++) {
        if (args[i + j] !== seq[j]) {
          match = false;
          break;
        }
      }
    }
    if (match) {
      i += seq.length;
    } else {
      out.push(args[i]);
      i++;
    }
  }
  return out;
}

function isShellAuthCommand(properties: Record<string, any>): boolean {
  return (
    Array.isArray(properties.cmd) &&
    properties.cmd[0] === 'sh' &&
    properties.cmd[1] === '-c' &&
    Array.isArray(properties.args) &&
    typeof properties.args[0] === 'string'
  );
}

// parseServiceAddonsFromProperties detects which SERVICE_ADDONS are currently enabled on a component.
export function parseServiceAddonsFromProperties(
  kind: ServiceKind,
  properties: Record<string, any> | undefined
): string[] {
  const addons = SERVICE_ADDONS[kind];
  if (!addons || !properties) {
    return [];
  }
  const image = typeof properties.image === 'string' ? properties.image.toLowerCase() : '';
  const args: string[] = Array.isArray(properties.args) ? properties.args.map((a) => String(a)) : [];
  const envList: any[] = Array.isArray(properties.env) ? properties.env : [];
  const shellCmd = isShellAuthCommand(properties) ? String(properties.args[0]) : '';

  const enabled: string[] = [];
  for (const addon of addons) {
    if (addon.imageSwitch) {
      if (image.includes(addon.imageSwitch.enabled.toLowerCase())) {
        enabled.push(addon.id);
      }
      continue;
    }
    if (addon.rabbitmqPlugins && addon.rabbitmqPlugins.length > 0) {
      if (shellCmd && addon.rabbitmqPlugins.every((p) => shellCmd.includes(p))) {
        enabled.push(addon.id);
      }
      continue;
    }
    if (addon.env) {
      const found = findEnvItem(envList, addon.env.name);
      if (found && found.value === addon.env.value) {
        enabled.push(addon.id);
      }
      continue;
    }
    if (addon.args && addon.args.length > 0) {
      if (shellCmd) {
        if (shellCmd.includes(addon.args.join(' '))) {
          enabled.push(addon.id);
        }
      } else if (hasArgSequence(args, addon.args)) {
        enabled.push(addon.id);
      }
    }
  }
  return enabled;
}

// applyServiceAddonsToProperties applies selected addons cleanly to a component's properties
// while preserving unrelated user args, env vars, secretKeyRefs, and ports.
export function applyServiceAddonsToProperties(
  kind: ServiceKind,
  properties: Record<string, any>,
  selectedAddonIds: string[]
): Record<string, any> {
  const addons = SERVICE_ADDONS[kind];
  if (!addons) {
    return { ...properties };
  }
  const selected = new Set(selectedAddonIds);
  const next: Record<string, any> = { ...properties };

  // 1. Image switches (e.g. redis:7-alpine <-> redis:8-alpine, valkey:8 <-> valkey-bundle:8)
  for (const addon of addons) {
    if (!addon.imageSwitch) {
      continue;
    }
    const curImg = typeof next.image === 'string' ? next.image : '';
    if (selected.has(addon.id)) {
      next.image = addon.imageSwitch.enabled;
    } else if (curImg.toLowerCase() === addon.imageSwitch.enabled.toLowerCase()) {
      next.image = addon.imageSwitch.disabled;
    }
  }

  // 2. RabbitMQ plugin command & optional protocol port management
  if (kind === 'rabbitmq') {
    const basePlugins = ['rabbitmq_management', 'rabbitmq_prometheus'];
    const extraPlugins: string[] = [];
    for (const addon of addons) {
      if (selected.has(addon.id) && addon.rabbitmqPlugins) {
        for (const p of addon.rabbitmqPlugins) {
          if (!basePlugins.includes(p) && !extraPlugins.includes(p)) {
            extraPlugins.push(p);
          }
        }
      }
    }
    if (extraPlugins.length > 0) {
      const allPlugins = [...basePlugins, ...extraPlugins].join(',');
      next.cmd = ['sh', '-c'];
      next.args = [
        `printf '[${allPlugins}].\\n' > /etc/rabbitmq/enabled_plugins && exec docker-entrypoint.sh rabbitmq-server`,
      ];
    } else if (isShellAuthCommand(next) && String(next.args[0]).includes('/etc/rabbitmq/enabled_plugins')) {
      delete next.cmd;
      delete next.args;
    }

    const managedExtraPorts = new Set(addons.map((a) => a.extraPort?.port).filter(Boolean) as number[]);
    const basePorts = Array.isArray(next.ports)
      ? next.ports.filter((p: any) => !managedExtraPorts.has(Number(p?.port)))
      : [
          { port: 5672, name: 'amqp', expose: true },
          { port: 15672, name: 'management', expose: true },
        ];
    for (const addon of addons) {
      if (selected.has(addon.id) && addon.extraPort) {
        basePorts.push({ port: addon.extraPort.port, name: addon.extraPort.name, expose: true });
      }
    }
    next.ports = basePorts;
    return next;
  }

  // 3. Env-based addons (e.g. Meilisearch)
  const envAddons = addons.filter((a) => a.env);
  if (envAddons.length > 0) {
    const envList: any[] = Array.isArray(next.env) ? next.env.map((e: any) => ({ ...e })) : [];
    for (const addon of envAddons) {
      const cfg = addon.env!;
      const idx = envList.findIndex((e) => e && e.name === cfg.name);
      if (selected.has(addon.id)) {
        if (idx >= 0) {
          envList[idx] = { name: cfg.name, value: cfg.value };
        } else {
          envList.push({ name: cfg.name, value: cfg.value });
        }
      } else if (cfg.defaultOffValue !== undefined) {
        if (idx >= 0) {
          envList[idx] = { name: cfg.name, value: cfg.defaultOffValue };
        }
      } else if (idx >= 0) {
        envList.splice(idx, 1);
      }
    }
    next.env = envList;
  }

  // 4. MongoDB Replica Set requires --keyFile when auth (MONGO_INITDB_ROOT_PASSWORD) is enabled.
  if (kind === 'mongodb') {
    const mongoArgAddons = addons.filter((a) => a.args && a.args.length > 0);
    const hasReplSet = selected.has('replset');
    const selectedExtraArgs: string[] = [];
    for (const addon of mongoArgAddons) {
      if (addon.id !== 'replset' && selected.has(addon.id)) {
        selectedExtraArgs.push(...addon.args!);
      }
    }

    if (hasReplSet) {
      const extraSuffix = selectedExtraArgs.length > 0 ? ` ${selectedExtraArgs.join(' ')}` : '';
      next.cmd = ['sh', '-c'];
      next.args = [
        `printf "%s\\n" "$(printf "%s" "$MONGO_INITDB_ROOT_PASSWORD" | base64 | tr -d "\\n")" > /tmp/mongo.key && chmod 400 /tmp/mongo.key && chown mongodb:mongodb /tmp/mongo.key 2>/dev/null || true; exec docker-entrypoint.sh mongod --replSet rs0 --keyFile /tmp/mongo.key${extraSuffix}`,
      ];
      return next;
    }

    // Switching replset OFF: drop our keyFile wrapper if present, then preserve any custom args
    if (isShellAuthCommand(next) && String(next.args[0]).includes('/tmp/mongo.key')) {
      delete next.cmd;
      delete next.args;
    }
    let args: string[] = Array.isArray(next.args) ? next.args.map((a) => String(a)) : [];
    for (const addon of mongoArgAddons) {
      args = removeArgSequence(args, addon.args!);
    }
    args.push(...selectedExtraArgs);
    if (args.length > 0) {
      next.args = args;
    } else {
      delete next.args;
    }
    return next;
  }

  // 5. Redis / Valkey shell-auth command mode (`sh -c 'exec ... --requirepass "$REDIS_PASSWORD" ...'`)
  if ((kind === 'redis' || kind === 'valkey') && isShellAuthCommand(next)) {
    let cmdStr = String(next.args[0]);
    for (const addon of addons) {
      if (addon.args && addon.args.length > 0) {
        const fragment = addon.args.join(' ');
        cmdStr = cmdStr.split(` ${fragment}`).join('').split(fragment).join('');
      }
    }
    cmdStr = cmdStr.replace(/\s+/g, ' ').trim();
    if (kind === 'redis') {
      const wantModules = selected.has('redis8_modules');
      if (wantModules && !cmdStr.includes('docker-entrypoint.sh')) {
        cmdStr = cmdStr.replace(/^exec\s+redis-server/, 'exec docker-entrypoint.sh redis-server');
      } else if (!wantModules) {
        cmdStr = cmdStr.replace(/^exec\s+docker-entrypoint\.sh\s+redis-server/, 'exec redis-server');
      }
    } else if (kind === 'valkey') {
      const wantModules = selected.has('valkey_bundle');
      if (wantModules && !cmdStr.includes('bundle-docker-entrypoint.sh')) {
        cmdStr = cmdStr.replace(/^exec\s+valkey-server/, 'exec bundle-docker-entrypoint.sh valkey-server');
      } else if (!wantModules) {
        cmdStr = cmdStr.replace(/^exec\s+bundle-docker-entrypoint\.sh\s+valkey-server/, 'exec valkey-server');
      }
    }
    for (const addon of addons) {
      if (addon.args && addon.args.length > 0 && selected.has(addon.id)) {
        cmdStr = `${cmdStr} ${addon.args.join(' ')}`;
      }
    }
    next.args = [cmdStr];
    return next;
  }

  // 6. Standard args-array addons (MySQL, MariaDB, NATS, non-auth Redis/Valkey)
  const argAddons = addons.filter((a) => a.args && a.args.length > 0);
  if (argAddons.length > 0) {
    let args: string[] = Array.isArray(next.args) ? next.args.map((a) => String(a)) : [];
    for (const addon of argAddons) {
      args = removeArgSequence(args, addon.args!);
    }
    if (kind === 'nats' && selected.has('jetstream')) {
      // The bundled /etc/nats/nats-server.conf enables a cluster block that rejects standalone JetStream.
      args = removeArgSequence(args, ['--config', '/etc/nats/nats-server.conf']);
    }
    const addedArgs: string[] = [];
    for (const addon of argAddons) {
      if (selected.has(addon.id)) {
        addedArgs.push(...addon.args!);
      }
    }
    if (addedArgs.length > 0) {
      // Redis/Valkey default entrypoint needs binary name first when args overrides Docker CMD
      if ((kind === 'redis' || kind === 'valkey') && args.length === 0) {
        args.push(kind === 'redis' ? 'redis-server' : 'valkey-server');
      }
      if (kind === 'nats' && args.length === 0) {
        args.push('nats-server', '-m', '8222');
      }
      args.push(...addedArgs);
    } else if (
      (kind === 'redis' && args.length === 1 && args[0] === 'redis-server') ||
      (kind === 'valkey' && args.length === 1 && args[0] === 'valkey-server')
    ) {
      args = [];
    }

    if (args.length > 0) {
      next.args = args;
    } else {
      delete next.args;
    }
  }

  return next;
}

export function buildServiceAddonUsageHint(kind: ServiceKind, selectedAddonIds: string[]): string {
  const addons = SERVICE_ADDONS[kind] || [];
  const selected = new Set(selectedAddonIds);
  const hints: string[] = [];
  for (const addon of addons) {
    if (selected.has(addon.id) && addon.usageHint) {
      hints.push(addon.usageHint);
    }
  }
  return hints.join('\n');
}


