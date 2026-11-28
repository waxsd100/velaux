import { expect } from 'chai';

import {
  buildPostgresPreset,
  buildRedisPreset,
  detectDatabaseServices,
  extractSecretRefs,
  mergeEnvVars,
} from '../serviceAutofill';

describe('serviceAutofill', () => {
  it('detects Postgres and Redis components and builds Railway-style env vars', () => {
    const detected = detectDatabaseServices([
      {
        name: 'robo-police-postgres',
        properties: {
          image: 'postgres:18',
          ports: [{ port: 5432, expose: true }],
          env: [
            { name: 'POSTGRES_DB', value: 'logger' },
            { name: 'POSTGRES_USER', value: 'robopolice' },
            {
              name: 'POSTGRES_PASSWORD',
              valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
            },
          ],
        },
      },
      {
        name: 'robo-police-redis',
        properties: {
          image: 'redis:7-alpine',
          ports: [{ port: 6379, expose: true }],
        },
      },
    ]);

    expect(detected).to.have.lengthOf(2);
    expect(detected[0].kind).to.equal('postgres');
    expect(detected[0].envVars).to.deep.equal([
      { name: 'PGHOST', value: 'robo-police-postgres' },
      { name: 'PGPORT', value: '5432' },
      { name: 'PGDATABASE', value: 'logger' },
      { name: 'PGUSER', value: 'robopolice' },
      {
        name: 'PGPASSWORD',
        valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
      },
    ]);
    expect(detected[1].kind).to.equal('redis');
    expect(detected[1].envVars).to.deep.equal([
      { name: 'REDIS_HOST', value: 'robo-police-redis' },
      { name: 'REDIS_PORT', value: '6379' },
      { name: 'REDIS_USER', value: 'default' },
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

  it('builds PostgreSQL 18 + pgvector and Redis 7 presets matching cluster conventions', () => {
    const pg = buildPostgresPreset({
      appName: 'robo-police',
      shortName: 'postgres',
      dbName: 'logger',
      dbUser: 'robopolice',
      secretName: 'robo-police-db-secret',
      storageSize: '10Gi',
      enablePgVector: true,
    });
    expect(pg.name).to.equal('robo-police-postgres');
    expect(pg.componentType).to.equal('statefulset');
    expect(JSON.parse(pg.properties || '{}').image).to.equal('postgres:18');
    expect(pg.traits).to.have.lengthOf(2);
    expect(JSON.parse(pg.traits![0].properties as string).pvc[0].mountPath).to.equal('/var/lib/postgresql');
    expect(JSON.parse(pg.traits![1].properties as string)['wax100.io/postgres-extensions']).to.equal('vector');

    const redis = buildRedisPreset({ appName: 'robo-police', shortName: 'redis' });
    expect(redis.name).to.equal('robo-police-redis');
    expect(JSON.parse(redis.properties || '{}').ports[0].port).to.equal(6379);
  });
});
