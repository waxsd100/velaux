import { expect } from 'chai';

import {
  POSTGRES_EXTENSIONS,
  SERVICE_CATALOG,
  buildPostgresPreset,
  buildRedisPreset,
  buildServicePreset,
  detectDatabaseServices,
  extractSecretRefs,
  getRequiredSecretKeys,
  mergeEnvVars,
  normalizePostgresExtensions,
  previewAutoFillEnvNames,
} from '../serviceAutofill';
import type { ServiceKind } from '../serviceAutofill';

describe('serviceAutofill', () => {
  it('detects all supported service kinds and builds Railway-style env vars', () => {
    const detected = detectDatabaseServices([
      {
        name: 'demo-postgres',
        properties: {
          image: 'postgres:18',
          ports: [{ port: 5432, expose: true }],
          env: [
            { name: 'POSTGRES_DB', value: 'logger' },
            { name: 'POSTGRES_USER', value: 'demo' },
            {
              name: 'POSTGRES_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'demo-db-secret', key: 'POSTGRES_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'demo-mariadb',
        properties: {
          image: 'mariadb:11',
          ports: [{ port: 3306, expose: true }],
          env: [
            { name: 'MARIADB_DATABASE', value: 'app' },
            { name: 'MARIADB_USER', value: 'app' },
            {
              name: 'MARIADB_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'demo-mariadb-secret', key: 'MARIADB_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'demo-mongodb',
        properties: {
          image: 'mongo:8',
          ports: [{ port: 27017, expose: true }],
          env: [
            { name: 'MONGO_INITDB_DATABASE', value: 'app' },
            { name: 'MONGO_INITDB_ROOT_USERNAME', value: 'app' },
            {
              name: 'MONGO_INITDB_ROOT_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'demo-mongo-secret', key: 'MONGO_INITDB_ROOT_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'demo-redis',
        properties: {
          image: 'redis:7-alpine',
          ports: [{ port: 6379, expose: true }],
        },
      },
      {
        name: 'demo-valkey',
        properties: {
          image: 'valkey/valkey:8-alpine',
          ports: [{ port: 6379, expose: true }],
          env: [
            {
              name: 'REDIS_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'demo-valkey-secret', key: 'REDIS_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'demo-nats',
        properties: {
          image: 'nats:2-alpine',
          ports: [
            { port: 4222, name: 'client', expose: true },
            { port: 8222, name: 'monitor', expose: true },
          ],
        },
      },
      {
        name: 'demo-rabbitmq',
        properties: {
          image: 'rabbitmq:4-management-alpine',
          ports: [
            { port: 5672, name: 'amqp', expose: true },
            { port: 15672, name: 'management', expose: true },
          ],
          env: [
            { name: 'RABBITMQ_DEFAULT_USER', value: 'demo' },
            {
              name: 'RABBITMQ_DEFAULT_PASS',
              valueFrom: { secretKeyRef: { name: 'demo-rmq-secret', key: 'RABBITMQ_DEFAULT_PASS' } },
            },
          ],
        },
      },
      {
        name: 'demo-meilisearch',
        properties: {
          image: 'getmeili/meilisearch:v1.58',
          ports: [{ port: 7700, expose: true }],
          env: [
            {
              name: 'MEILI_MASTER_KEY',
              valueFrom: { secretKeyRef: { name: 'demo-meili-secret', key: 'MEILI_MASTER_KEY' } },
            },
          ],
        },
      },
      {
        name: 'demo-qdrant',
        properties: {
          image: 'qdrant/qdrant:v1.20',
          ports: [
            { port: 6333, name: 'http', expose: true },
            { port: 6334, name: 'grpc', expose: true },
          ],
          env: [
            {
              name: 'QDRANT__SERVICE__API_KEY',
              valueFrom: { secretKeyRef: { name: 'demo-qdrant-secret', key: 'QDRANT__SERVICE__API_KEY' } },
            },
          ],
        },
      },
      {
        name: 'demo-s3',
        properties: {
          image: 'rustfs/rustfs:1.0.7',
          ports: [
            { port: 9000, name: 's3', expose: true },
            { port: 9001, name: 'console', expose: true },
          ],
          env: [
            { name: 'RUSTFS_ACCESS_KEY', value: 'demo' },
            {
              name: 'RUSTFS_SECRET_KEY',
              valueFrom: { secretKeyRef: { name: 'demo-s3-secret', key: 'RUSTFS_SECRET_KEY' } },
            },
          ],
        },
      },
      {
        name: 'demo-mailpit',
        properties: {
          image: 'axllent/mailpit:v1.34',
          ports: [
            { port: 1025, name: 'smtp', expose: true },
            { port: 8025, name: 'http', expose: true },
          ],
        },
      },
    ]);

    expect(detected.map((d) => d.kind)).to.deep.equal([
      'postgres',
      'mariadb',
      'mongodb',
      'redis',
      'valkey',
      'nats',
      'rabbitmq',
      'meilisearch',
      'qdrant',
      'rustfs',
      'mailpit',
    ]);

    expect(detected[0].envVars).to.deep.equal([
      { name: 'PGHOST', value: 'demo-postgres' },
      { name: 'PGPORT', value: '5432' },
      { name: 'PGDATABASE', value: 'logger' },
      { name: 'PGUSER', value: 'demo' },
      {
        name: 'PGPASSWORD',
        valueFrom: { secretKeyRef: { name: 'demo-db-secret', key: 'POSTGRES_PASSWORD' } },
      },
    ]);
    expect(detected[3].envVars).to.deep.equal([
      { name: 'REDIS_HOST', value: 'demo-redis' },
      { name: 'REDIS_PORT', value: '6379' },
      { name: 'REDIS_USER', value: 'default' },
    ]);
    expect(detected[9].envVars).to.deep.equal([
      { name: 'S3_ENDPOINT', value: 'http://demo-s3:9000' },
      { name: 'S3_ACCESS_KEY_ID', value: 'demo' },
      {
        name: 'S3_SECRET_ACCESS_KEY',
        valueFrom: { secretKeyRef: { name: 'demo-s3-secret', key: 'RUSTFS_SECRET_KEY' } },
      },
      { name: 'S3_FORCE_PATH_STYLE', value: 'true' },
    ]);
    expect(detected[10].envVars).to.deep.equal([
      { name: 'SMTP_HOST', value: 'demo-mailpit' },
      { name: 'SMTP_PORT', value: '1025' },
      { name: 'MAILPIT_UI_URL', value: 'http://demo-mailpit:8025' },
    ]);
  });

  it('extracts expected secretKeyRef names and keys across components', () => {
    const refs = extractSecretRefs([
      {
        name: 'robo-police-postgres',
        properties: {
          env: [
            {
              name: 'POSTGRES_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'robo-police-bot',
        properties: {
          env: [
            {
              name: 'PGPASSWORD',
              valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
            },
            {
              name: 'BOT_TOKEN',
              valueFrom: { secretKeyRef: { name: 'robopolice-bot-secret', key: 'BOT_TOKEN' } },
            },
            {
              name: 'AES_KEY',
              valueFrom: { secretKeyRef: { name: 'robopolice-bot-secret', key: 'AES_KEY' } },
            },
          ],
        },
      },
    ]);

    expect(refs).to.deep.equal([
      {
        secretName: 'robopolice-bot-secret',
        keys: ['AES_KEY', 'BOT_TOKEN'],
        components: ['robo-police-bot'],
      },
      {
        secretName: 'robopolice-db-secret',
        keys: ['POSTGRES_PASSWORD'],
        components: ['robo-police-bot', 'robo-police-postgres'],
      },
    ]);
  });

  it('merges env vars without overwriting existing keys', () => {
    const existing = [{ name: 'PGDATABASE', value: 'custom_db' }];
    const { merged, addedCount } = mergeEnvVars(existing, [
      { name: 'PGHOST', value: 'robo-police-postgres' },
      { name: 'PGDATABASE', value: 'logger' },
    ]);
    expect(addedCount).to.equal(1);
    expect(merged).to.deep.equal([
      { name: 'PGDATABASE', value: 'custom_db' },
      { name: 'PGHOST', value: 'robo-police-postgres' },
    ]);
  });

  it('normalizes PostgreSQL 18 extensions and auto-resolves prerequisites', () => {
    expect(normalizePostgresExtensions(['vectorscale', 'pg_bigm', 'postgis', 'pg_bigm'])).to.deep.equal([
      'vector',
      'vectorscale',
      'pg_bigm',
      'postgis',
    ]);
    expect(POSTGRES_EXTENSIONS).to.have.lengthOf(19);
  });

  it('builds PostgreSQL 18 multi-extension and pg_stat_statements presets cleanly', () => {
    const pg = buildPostgresPreset({
      appName: 'robo-police',
      shortName: 'postgres',
      dbName: 'logger',
      dbUser: 'robopolice',
      secretName: 'robo-police-db-secret',
      storageSize: '20Gi',
      extensions: ['vectorscale', 'pg_bigm', 'postgis'],
      enablePgStatStatements: true,
    });
    expect(pg.name).to.equal('robo-police-postgres');
    expect(pg.componentType).to.equal('statefulset');
    const props = JSON.parse(pg.properties || '{}');
    expect(props.image).to.equal('postgres:18');
    expect(props.args).to.deep.equal(['-c', 'shared_preload_libraries=pg_stat_statements']);
    expect(pg.traits).to.have.lengthOf(2);
    expect(JSON.parse(pg.traits![0].properties as string).pvc[0].mountPath).to.equal('/var/lib/postgresql');
    expect(JSON.parse(pg.traits![1].properties as string)['wax100.io/postgres-extensions']).to.equal(
      'vector,vectorscale,pg_bigm,postgis'
    );

    const legacyPg = buildPostgresPreset({
      appName: 'demo',
      shortName: 'pg',
      dbName: 'app',
      dbUser: 'app',
      secretName: 'demo-db-secret',
      storageSize: '10Gi',
      enablePgVector: true,
    });
    expect(JSON.parse(legacyPg.traits![1].properties as string)['wax100.io/postgres-extensions']).to.equal('vector');
  });

  it('builds Redis with optional persistence and password auth', () => {
    const simple = buildRedisPreset({ appName: 'demo', shortName: 'redis' });
    expect(simple.traits).to.have.lengthOf(0);
    expect(JSON.parse(simple.properties || '{}').ports[0].port).to.equal(6379);

    const hardened = buildRedisPreset({
      appName: 'demo',
      shortName: 'redis',
      enablePersistence: true,
      storageSize: '5Gi',
      enableAuth: true,
      secretName: 'demo-redis-secret',
    });
    const props = JSON.parse(hardened.properties || '{}');
    expect(props.cmd).to.deep.equal(['sh', '-c']);
    expect(props.args[0]).to.include('--requirepass "$REDIS_PASSWORD"');
    expect(props.args[0]).to.include('--appendonly yes --dir /data');
    expect(hardened.traits).to.have.lengthOf(1);
  });

  it('builds every catalog service and round-trips through detectDatabaseServices', () => {
    expect(SERVICE_CATALOG).to.have.lengthOf(12);
    for (const item of SERVICE_CATALOG) {
      const kind: ServiceKind = item.kind;
      const auth = Boolean(item.alwaysSecret || item.defaultSecretEnabled);
      const comp = buildServicePreset({
        kind,
        appName: 'demo',
        shortName: item.defaultShortName,
        dbName: 'appdb',
        user: 'appuser',
        secretName: `demo-${item.secretSuffix || 'secret'}`,
        storageSize: item.defaultStorageSize,
        enablePersistence: Boolean(item.alwaysPvc || item.optionalPvc),
        enableAuth: auth,
        pgExtensions: kind === 'postgres' ? ['vector', 'pg_bigm'] : [],
        enablePgStatStatements: false,
      });

      expect(comp.name).to.equal(`demo-${item.defaultShortName}`);
      expect(comp.componentType).to.equal('statefulset');

      const parsedProps = JSON.parse(comp.properties || '{}');
      const detected = detectDatabaseServices([{ name: comp.name, properties: parsedProps }]);
      expect(detected, `detectDatabaseServices should detect ${kind}`).to.have.lengthOf(1);
      expect(detected[0].kind).to.equal(kind);
      expect(detected[0].envVars.map((e) => e.name)).to.deep.equal(previewAutoFillEnvNames(kind, auth));

      const secretKeys = getRequiredSecretKeys(kind, auth);
      if (secretKeys.length > 0) {
        const refs = extractSecretRefs([{ name: comp.name, properties: parsedProps }]);
        expect(refs).to.have.lengthOf(1);
        expect(refs[0].keys).to.deep.equal([...secretKeys].sort());
      }
    }
  });
});
