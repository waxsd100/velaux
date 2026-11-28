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
  const args = ['nats-server', '--config', '/etc/nats/nats-server.conf', '-m', '8222'];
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
      return buildMysqlPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'mariadb':
      return buildMariadbPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'mongodb':
      return buildMongodbPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        dbName: opts.dbName,
        dbUser: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'redis':
      return buildRedisPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enablePersistence: opts.enablePersistence,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
    case 'valkey':
      return buildValkeyPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enablePersistence: opts.enablePersistence,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
    case 'nats':
      return buildNatsPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        enableJetStream: opts.enablePersistence,
        storageSize: opts.storageSize,
      });
    case 'rabbitmq':
      return buildRabbitmqPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        user: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'meilisearch':
      return buildMeilisearchPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'qdrant':
      return buildQdrantPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        storageSize: opts.storageSize,
        enableAuth: opts.enableAuth,
        secretName: opts.secretName,
      });
    case 'rustfs':
      return buildRustfsPreset({
        appName: opts.appName,
        shortName: opts.shortName,
        accessKey: opts.user,
        secretName: opts.secretName,
        storageSize: opts.storageSize,
      });
    case 'mailpit':
      return buildMailpitPreset({
        appName: opts.appName,
        shortName: opts.shortName,
      });
  }
}
