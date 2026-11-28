import { expect } from 'chai';

import {
  POSTGRES_EXTENSIONS,
  SERVICE_ADDONS,
  SERVICE_CATALOG,
  applyPgStatStatementsArg,
  applyServiceAddonsToProperties,
  buildCreateExtensionSql,
  buildPostgresPreset,
  buildRedisPreset,
  buildServiceAddonUsageHint,
  buildServicePreset,
  buildUpdatedAnnotationsProperties,
  detectDatabaseServices,
  detectServiceKindForComponent,
  extractSecretRefs,
  getRequiredSecretKeys,
  hasConfigurableExtensions,
  hasPgStatStatementsArg,
  isPostgres18Image,
  isPostgresComponentLike,
  mergeEnvVars,
  normalizePostgresExtensions,
  parsePostgresExtensionsFromTraits,
  parseServiceAddonsFromProperties,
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

  it('extracts secret references from volumeMounts.secret and storage/volumes traits', () => {
    const refs = extractSecretRefs([
      {
        name: 'api-server',
        properties: {
          volumeMounts: {
            secret: [
              {
                name: 'tls-vol',
                secretName: 'api-tls-secret',
                items: [{ key: 'tls.crt', path: 'tls.crt' }],
              },
            ],
          },
        },
        traits: [
          {
            type: 'storage',
            properties: JSON.stringify({
              secret: [
                {
                  name: 'oauth-client-secret',
                  mountToEnv: { envName: 'OAUTH_SECRET', secretKey: 'CLIENT_SECRET' },
                },
              ],
            }),
          },
        ],
      },
    ]);

    expect(refs).to.deep.equal([
      {
        secretName: 'api-tls-secret',
        keys: ['tls.crt'],
        components: ['api-server'],
      },
      {
        secretName: 'oauth-client-secret',
        keys: ['CLIENT_SECRET'],
        components: ['api-server'],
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

  it('parses and updates PostgreSQL extensions on existing components without clobbering other annotations or args', () => {
    const traits = [
      {
        type: 'annotations',
        properties: JSON.stringify({
          'reloader.stakater.com/auto': 'true',
          'wax100.io/postgres-extensions': 'vector,pg_bigm',
        }),
      },
    ];
    expect(parsePostgresExtensionsFromTraits(traits)).to.deep.equal(['vector', 'pg_bigm']);

    const updated = buildUpdatedAnnotationsProperties(
      { 'reloader.stakater.com/auto': 'true', 'wax100.io/postgres-extensions': 'vector' },
      ['vectorscale', 'postgis']
    );
    expect(updated).to.deep.equal({
      'reloader.stakater.com/auto': 'true',
      'wax100.io/postgres-extensions': 'vector,vectorscale,postgis',
    });

    // Clearing removes only wax100.io/postgres-extensions, or returns null when no annotations remain
    expect(
      buildUpdatedAnnotationsProperties(
        { 'reloader.stakater.com/auto': 'true', 'wax100.io/postgres-extensions': 'vector' },
        []
      )
    ).to.deep.equal({ 'reloader.stakater.com/auto': 'true' });
    expect(buildUpdatedAnnotationsProperties({ 'wax100.io/postgres-extensions': 'vector' }, [])).to.equal(null);

    // pg_stat_statements arg toggling preserves other args cleanly
    expect(hasPgStatStatementsArg(undefined)).to.equal(false);
    const withStat = applyPgStatStatementsArg(['-c', 'max_connections=200'], true);
    expect(withStat).to.deep.equal(['-c', 'max_connections=200', '-c', 'shared_preload_libraries=pg_stat_statements']);
    expect(hasPgStatStatementsArg(withStat)).to.equal(true);
    expect(applyPgStatStatementsArg(withStat, false)).to.deep.equal(['-c', 'max_connections=200']);
    expect(applyPgStatStatementsArg(['-c', 'shared_preload_libraries=pg_stat_statements'], false)).to.equal(undefined);
    expect(applyPgStatStatementsArg(['-c', 'shared_preload_libraries=auto_explain'], true)).to.deep.equal([
      '-c',
      'shared_preload_libraries=auto_explain,pg_stat_statements',
    ]);
    expect(
      applyPgStatStatementsArg(['-c', 'shared_preload_libraries=auto_explain,pg_stat_statements'], false)
    ).to.deep.equal(['-c', 'shared_preload_libraries=auto_explain']);

    // Component & PG18 image detection
    expect(isPostgres18Image('postgres:18')).to.equal(true);
    expect(isPostgres18Image('postgres:18.2-trixie')).to.equal(true);
    expect(isPostgres18Image('postgres:17')).to.equal(false);
    expect(isPostgresComponentLike({ name: 'myapp-db', properties: { image: 'postgres:18' } })).to.equal(true);
    expect(isPostgresComponentLike({ name: 'myapp-db', properties: { ports: [{ port: 5432 }] } })).to.equal(true);
    expect(isPostgresComponentLike({ name: 'myapp-redis', properties: { image: 'redis:7-alpine' } })).to.equal(false);

    // Copyable SQL snippet
    expect(buildCreateExtensionSql(['vector', 'pg_bigm'], true)).to.equal(
      [
        'CREATE EXTENSION IF NOT EXISTS "vector" CASCADE;',
        'CREATE EXTENSION IF NOT EXISTS "pg_bigm" CASCADE;',
        'CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";',
      ].join('\n')
    );
  });

  it('detects all 9 configurable service kinds and manages plugins/modules cleanly', () => {
    expect(Object.keys(SERVICE_ADDONS).sort()).to.deep.equal([
      'mariadb',
      'meilisearch',
      'mongodb',
      'mysql',
      'nats',
      'rabbitmq',
      'redis',
      'valkey',
    ]);
    expect(hasConfigurableExtensions('postgres')).to.equal(true);
    expect(hasConfigurableExtensions('mysql')).to.equal(true);
    expect(hasConfigurableExtensions('mariadb')).to.equal(true);
    expect(hasConfigurableExtensions('redis')).to.equal(true);
    expect(hasConfigurableExtensions('valkey')).to.equal(true);
    expect(hasConfigurableExtensions('mongodb')).to.equal(true);
    expect(hasConfigurableExtensions('rabbitmq')).to.equal(true);
    expect(hasConfigurableExtensions('meilisearch')).to.equal(true);
    expect(hasConfigurableExtensions('nats')).to.equal(true);
    expect(hasConfigurableExtensions('qdrant')).to.equal(false);
    expect(hasConfigurableExtensions('mailpit')).to.equal(false);

    // Lightweight detection without properties (for ComponentList)
    expect(detectServiceKindForComponent({ name: 'shop-mysql', alias: 'MySQL 8.0' })).to.equal('mysql');
    expect(detectServiceKindForComponent({ name: 'shop-mariadb', alias: 'MariaDB 11' })).to.equal('mariadb');
    expect(detectServiceKindForComponent({ name: 'shop-valkey', alias: 'Valkey 8' })).to.equal('valkey');
    expect(detectServiceKindForComponent({ name: 'shop-redis', alias: 'Redis 7' })).to.equal('redis');
    expect(detectServiceKindForComponent({ name: 'shop-mongo', alias: 'MongoDB 8' })).to.equal('mongodb');
    expect(detectServiceKindForComponent({ name: 'shop-rmq', alias: 'RabbitMQ 4' })).to.equal('rabbitmq');
    expect(detectServiceKindForComponent({ name: 'shop-meili', alias: 'Meilisearch' })).to.equal('meilisearch');
    expect(detectServiceKindForComponent({ name: 'shop-nats', alias: 'NATS 2' })).to.equal('nats');
    expect(detectServiceKindForComponent({ name: 'shop-api', alias: 'Web API' })).to.equal(undefined);

    // MySQL: add + preserve custom args + remove cleanly
    const mysqlBase = { image: 'mysql:8.0', args: ['--max-connections=300'] };
    const mysqlWith = applyServiceAddonsToProperties('mysql', mysqlBase, ['ngram', 'mysql_clone', 'event_scheduler']);
    expect(mysqlWith.args).to.deep.equal([
      '--max-connections=300',
      '--ngram-token-size=2',
      '--event-scheduler=ON',
      '--plugin-load-add=mysql_clone.so',
    ]);
    expect(parseServiceAddonsFromProperties('mysql', mysqlWith)).to.deep.equal([
      'ngram',
      'event_scheduler',
      'mysql_clone',
    ]);
    const mysqlCleared = applyServiceAddonsToProperties('mysql', mysqlWith, []);
    expect(mysqlCleared.args).to.deep.equal(['--max-connections=300']);

    // MariaDB: plugins round-trip
    const mariaWith = applyServiceAddonsToProperties('mariadb', { image: 'mariadb:11' }, [
      'server_audit',
      'query_response_time',
      'ha_archive',
    ]);
    expect(parseServiceAddonsFromProperties('mariadb', mariaWith)).to.deep.equal([
      'server_audit',
      'query_response_time',
      'ha_archive',
    ]);
    expect(applyServiceAddonsToProperties('mariadb', mariaWith, []).args).to.equal(undefined);

    // Redis: shell-auth mode upgrades entrypoint for Redis 8 modules and downgrades cleanly
    const redisAuthPreset = buildServicePreset({
      kind: 'redis',
      appName: 'demo',
      shortName: 'redis',
      dbName: 'app',
      user: 'app',
      secretName: 'demo-redis-secret',
      storageSize: '5Gi',
      enablePersistence: true,
      enableAuth: true,
      pgExtensions: [],
      enablePgStatStatements: false,
      addons: ['redis8_modules', 'keyspace_expiry', 'lru_cache'],
    });
    expect(redisAuthPreset.alias).to.equal('Redis 8');
    const redisProps = JSON.parse(redisAuthPreset.properties || '{}');
    expect(redisProps.image).to.equal('redis:8-alpine');
    expect(redisProps.cmd).to.deep.equal(['sh', '-c']);
    expect(redisProps.args[0]).to.equal(
      'exec docker-entrypoint.sh redis-server --requirepass "$REDIS_PASSWORD" --appendonly yes --dir /data --notify-keyspace-events Ex --maxmemory 256mb --maxmemory-policy allkeys-lru'
    );
    expect(parseServiceAddonsFromProperties('redis', redisProps)).to.deep.equal([
      'redis8_modules',
      'keyspace_expiry',
      'lru_cache',
    ]);
    const redisDowngraded = applyServiceAddonsToProperties('redis', redisProps, []);
    expect(redisDowngraded.image).to.equal('redis:7-alpine');
    expect(redisDowngraded.args[0]).to.equal(
      'exec redis-server --requirepass "$REDIS_PASSWORD" --appendonly yes --dir /data'
    );

    // Valkey Bundle: shell-auth mode upgrades entrypoint to bundle-docker-entrypoint.sh
    const valkeyAuth = buildServicePreset({
      kind: 'valkey',
      appName: 'demo',
      shortName: 'valkey',
      dbName: 'app',
      user: 'app',
      secretName: 'demo-valkey-secret',
      storageSize: '5Gi',
      enablePersistence: false,
      enableAuth: true,
      pgExtensions: [],
      enablePgStatStatements: false,
      addons: ['valkey_bundle', 'lru_cache'],
    });
    expect(valkeyAuth.alias).to.equal('Valkey 8 Bundle');
    const valkeyProps = JSON.parse(valkeyAuth.properties || '{}');
    expect(valkeyProps.image).to.equal('valkey/valkey-bundle:8-alpine');
    expect(valkeyProps.args[0]).to.equal(
      'exec bundle-docker-entrypoint.sh valkey-server --requirepass "$REDIS_PASSWORD" --maxmemory 256mb --maxmemory-policy allkeys-lru'
    );
    expect(parseServiceAddonsFromProperties('valkey', valkeyProps)).to.deep.equal(['valkey_bundle', 'lru_cache']);

    // MongoDB: Replica Set uses keyFile wrapper so auth + rs0 boots cleanly, and switches off cleanly
    const mongoWith = applyServiceAddonsToProperties('mongodb', { image: 'mongo:8' }, [
      'replset',
      'profiler',
      'wiredtiger_cache',
    ]);
    expect(mongoWith.cmd).to.deep.equal(['sh', '-c']);
    expect(mongoWith.args[0]).to.include('--replSet rs0 --keyFile /tmp/mongo.key');
    expect(mongoWith.args[0]).to.include('--profile 1 --slowms 100');
    expect(mongoWith.args[0]).to.include('--wiredTigerCacheSizeGB 0.5');
    expect(parseServiceAddonsFromProperties('mongodb', mongoWith)).to.deep.equal([
      'replset',
      'profiler',
      'wiredtiger_cache',
    ]);
    const mongoNoRs = applyServiceAddonsToProperties('mongodb', mongoWith, ['profiler']);
    expect(mongoNoRs.cmd).to.equal(undefined);
    expect(mongoNoRs.args).to.deep.equal(['--profile', '1', '--slowms', '100']);
    expect(buildServiceAddonUsageHint('mongodb', ['replset'])).to.include('rs.initiate()');

    // RabbitMQ: writes enabled_plugins and dynamically manages extra ports (5552 / 1883 / 61613)
    const rmqBase = {
      image: 'rabbitmq:4-management-alpine',
      ports: [
        { port: 5672, name: 'amqp', expose: true },
        { port: 15672, name: 'management', expose: true },
      ],
    };
    const rmqWith = applyServiceAddonsToProperties('rabbitmq', rmqBase, [
      'rabbitmq_stream',
      'rabbitmq_mqtt',
      'rabbitmq_shovel',
    ]);
    expect(rmqWith.cmd).to.deep.equal(['sh', '-c']);
    expect(rmqWith.args[0]).to.include('rabbitmq_management,rabbitmq_prometheus,rabbitmq_stream,rabbitmq_stream_management,rabbitmq_mqtt,rabbitmq_shovel,rabbitmq_shovel_management');
    expect(rmqWith.ports.map((p: any) => p.port)).to.deep.equal([5672, 15672, 5552, 1883]);
    expect(parseServiceAddonsFromProperties('rabbitmq', rmqWith)).to.deep.equal([
      'rabbitmq_stream',
      'rabbitmq_mqtt',
      'rabbitmq_shovel',
    ]);
    const rmqCleared = applyServiceAddonsToProperties('rabbitmq', rmqWith, []);
    expect(rmqCleared.cmd).to.equal(undefined);
    expect(rmqCleared.args).to.equal(undefined);
    expect(rmqCleared.ports.map((p: any) => p.port)).to.deep.equal([5672, 15672]);

    // Meilisearch: env feature flags + MEILI_ENV production/development toggle
    const meiliBase = {
      image: 'getmeili/meilisearch:v1.58',
      env: [
        { name: 'MEILI_ENV', value: 'development' },
        { name: 'MEILI_NO_ANALYTICS', value: 'true' },
      ],
    };
    const meiliWith = applyServiceAddonsToProperties('meilisearch', meiliBase, [
      'contains_filter',
      'metrics',
      'production_mode',
    ]);
    expect(parseServiceAddonsFromProperties('meilisearch', meiliWith)).to.deep.equal([
      'contains_filter',
      'metrics',
      'production_mode',
    ]);
    expect(meiliWith.env.find((e: any) => e.name === 'MEILI_ENV')?.value).to.equal('production');
    const meiliReset = applyServiceAddonsToProperties('meilisearch', meiliWith, []);
    expect(meiliReset.env.find((e: any) => e.name === 'MEILI_ENV')?.value).to.equal('development');
    expect(meiliReset.env.find((e: any) => e.name === 'MEILI_EXPERIMENTAL_CONTAINS_FILTER')).to.equal(undefined);

    // NATS: strips legacy cluster --config flag when enabling JetStream so standalone starts cleanly
    const legacyNats = {
      image: 'nats:2-alpine',
      args: ['nats-server', '--config', '/etc/nats/nats-server.conf', '-m', '8222'],
    };
    const natsWith = applyServiceAddonsToProperties('nats', legacyNats, ['jetstream', 'debug_trace']);
    expect(natsWith.args).to.deep.equal(['nats-server', '-m', '8222', '-js', '-sd', '/data', '-DV']);
    expect(parseServiceAddonsFromProperties('nats', natsWith)).to.deep.equal(['jetstream', 'debug_trace']);
  });
});
