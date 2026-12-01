import { expect } from 'chai';

import {
  buildEnvRefCatalog,
  countEnvReferencesInList,
  hasEnvReferenceSyntax,
  mergeResolvedEnvVars,
  resolveDotEnvWithRefs,
  resolveEnvList,
} from '../envRefs';

describe('envRefs', () => {
  const sampleSiblings = [
    {
      name: 'robopolice-postgres',
      alias: 'PostgreSQL 18',
      properties: {
        image: 'postgres:18',
        ports: [{ port: 5432, expose: true }],
        env: [
          { name: 'POSTGRES_DB', value: 'robopolice' },
          { name: 'POSTGRES_USER', value: 'robopolice' },
          {
            name: 'POSTGRES_PASSWORD',
            valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
          },
        ],
      },
    },
    {
      name: 'robopolice-redis',
      alias: 'Redis 7',
      properties: {
        image: 'redis:7-alpine',
        ports: [{ port: 6379, expose: true }],
        env: [
          {
            name: 'REDIS_PASSWORD',
            valueFrom: { secretKeyRef: { name: 'robopolice-redis-secret', key: 'REDIS_PASSWORD' } },
          },
        ],
      },
    },
    {
      name: 'robopolice-api',
      alias: 'Internal API',
      properties: {
        image: 'nginx:latest',
        ports: [{ port: 8080, expose: true }],
        env: [{ name: 'API_MODE', value: 'production' }],
      },
    },
  ];

  const sampleSecrets = [
    { name: 'robopolice-bot-secret', keys: ['BOT_TOKEN', 'DISCORD_WEBHOOK_URL', 'AES_KEY'] },
    { name: 'robopolice-redis-secret', keys: ['REDIS_PASSWORD'] },
  ];

  it('resolves Railway-style ${{Service.VAR}} references into native secretKeyRef and plain values', () => {
    const catalog = buildEnvRefCatalog(sampleSiblings, sampleSecrets, 'robopolice');

    const res = resolveDotEnvWithRefs(
      [
        'REDIS_HOST="${{Redis.REDIS_HOST}}"',
        'REDIS_PORT="${{Redis.REDIS_PORT}}"',
        'REDIS_PASSWORD="${{Redis.REDIS_PASSWORD}}"',
        'PGHOST="${{Postgres.PGHOST}}"',
        'PGDATABASE="${{PostgreSQL.POSTGRES_DB}}"',
        'PGPASSWORD="${{robopolice-postgres.POSTGRES_PASSWORD}}"',
        'BOT_TOKEN="${{Secret.robopolice-bot-secret.BOT_TOKEN}}"',
        'AES_KEY="${{robopolice-bot-secret.AES_KEY}}"',
        'GLOBAL_BOT_PREFIX="%"',
      ].join('\n'),
      catalog
    );

    expect(res.unresolved).to.deep.equal([]);
    expect(res.resolvedCount).to.equal(8);
    expect(res.referencedComponents).to.deep.equal(['robopolice-redis', 'robopolice-postgres']);
    expect(res.env).to.deep.equal([
      { name: 'REDIS_HOST', value: 'robopolice-redis' },
      { name: 'REDIS_PORT', value: '6379' },
      {
        name: 'REDIS_PASSWORD',
        valueFrom: { secretKeyRef: { name: 'robopolice-redis-secret', key: 'REDIS_PASSWORD' } },
      },
      { name: 'PGHOST', value: 'robopolice-postgres' },
      { name: 'PGDATABASE', value: 'robopolice' },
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
      { name: 'GLOBAL_BOT_PREFIX', value: '%' },
    ]);
  });

  it('interpolates compound strings by hoisting secretKeyRef helpers for Kubernetes $(VAR) expansion', () => {
    const catalog = buildEnvRefCatalog(sampleSiblings, sampleSecrets, 'robopolice');

    const res = resolveDotEnvWithRefs(
      [
        'REDIS_URL="redis://default:${{Redis.REDIS_PASSWORD}}@${{Redis.REDIS_HOST}}:${{Redis.REDIS_PORT}}"',
        'DATABASE_URL="postgresql://${{Postgres.PGUSER}}:${{Postgres.PGPASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}"',
        'INTERNAL_API="http://${{api.HOST}}:${{api.PORT}}/v1"',
      ].join('\n'),
      catalog
    );

    expect(res.unresolved).to.deep.equal([]);
    expect(res.env).to.deep.equal([
      {
        name: 'REDIS_PASSWORD',
        valueFrom: { secretKeyRef: { name: 'robopolice-redis-secret', key: 'REDIS_PASSWORD' } },
      },
      { name: 'REDIS_URL', value: 'redis://default:$(REDIS_PASSWORD)@robopolice-redis:6379' },
      {
        name: 'PGPASSWORD',
        valueFrom: { secretKeyRef: { name: 'robopolice-db-secret', key: 'POSTGRES_PASSWORD' } },
      },
      {
        name: 'DATABASE_URL',
        value: 'postgresql://robopolice:$(PGPASSWORD)@robopolice-postgres:5432/robopolice',
      },
      { name: 'INTERNAL_API', value: 'http://robopolice-api:8080/v1' },
    ]);
    expect(res.items[0].hasUrlCredentialWarning).to.equal(true);
    expect(res.items[2].hasUrlCredentialWarning).to.equal(false);
  });

  it('reuses an earlier secretKeyRef env var instead of hoisting duplicates', () => {
    const catalog = buildEnvRefCatalog(sampleSiblings, sampleSecrets, 'robopolice');
    const res = resolveEnvList(
      [
        {
          name: 'MY_REDIS_PASS',
          valueFrom: { secretKeyRef: { name: 'robopolice-redis-secret', key: 'REDIS_PASSWORD' } },
        },
        {
          name: 'REDIS_URL',
          value: 'redis://default:${{Redis.REDIS_PASSWORD}}@${{Redis.REDIS_HOST}}:6379',
        },
      ],
      catalog
    );

    expect(res.unresolved).to.deep.equal([]);
    expect(res.env).to.deep.equal([
      {
        name: 'MY_REDIS_PASS',
        valueFrom: { secretKeyRef: { name: 'robopolice-redis-secret', key: 'REDIS_PASSWORD' } },
      },
      { name: 'REDIS_URL', value: 'redis://default:$(MY_REDIS_PASS)@robopolice-redis:6379' },
    ]);
  });

  it('reports unresolved references cleanly and disambiguates duplicate service kinds', () => {
    const twoPostgres = [
      sampleSiblings[0],
      {
        name: 'robopolice-postgres-2',
        alias: 'Analytics PG',
        properties: {
          image: 'postgres:18',
          ports: [{ port: 5432, expose: true }],
          env: [{ name: 'POSTGRES_DB', value: 'analytics' }],
        },
      },
    ];
    const catalog = buildEnvRefCatalog(twoPostgres, [], 'robopolice');
    // Duplicate Postgres instances get disambiguated canonicalRef tokens
    expect(catalog.groups.map((g) => g.canonicalRef)).to.deep.equal(['postgres', 'postgres-2']);

    const res = resolveEnvList(
      [
        { name: 'DB1', value: '${{postgres.PGDATABASE}}' },
        { name: 'DB2', value: '${{postgres-2.PGDATABASE}}' },
        { name: 'BROKEN', value: '${{Redis.REDIS_PASSWORD}}' },
        { name: 'BAD_KEY', value: '${{postgres.DOES_NOT_EXIST}}' },
      ],
      catalog
    );

    expect(res.env[0]).to.deep.equal({ name: 'DB1', value: 'robopolice' });
    expect(res.env[1]).to.deep.equal({ name: 'DB2', value: 'analytics' });
    expect(res.unresolved).to.have.lengthOf(2);
    expect(res.unresolved[0].envName).to.equal('BROKEN');
    expect(res.unresolved[1].envName).to.equal('BAD_KEY');

    expect(hasEnvReferenceSyntax('foo ${{Redis.REDIS_PASSWORD}}')).to.equal(true);
    expect(hasEnvReferenceSyntax('plain')).to.equal(false);
    expect(
      countEnvReferencesInList([
        { name: 'A', value: '${{Redis.HOST}}' },
        { name: 'B', value: '1' },
      ])
    ).to.equal(1);
  });

  it('merges resolved env vars with optional overwrite mode', () => {
    const existing = [
      { name: 'PGHOST', value: 'old-host' },
      { name: 'KEEP', value: '1' },
    ];
    const additions = [
      { name: 'PGHOST', value: 'new-host' },
      { name: 'REDIS_HOST', value: 'robopolice-redis' },
    ];

    const noOverwrite = mergeResolvedEnvVars(existing, additions, false);
    expect(noOverwrite.addedCount).to.equal(1);
    expect(noOverwrite.updatedCount).to.equal(0);
    expect(noOverwrite.merged.find((e) => e.name === 'PGHOST')?.value).to.equal('old-host');

    const withOverwrite = mergeResolvedEnvVars(existing, additions, true);
    expect(withOverwrite.addedCount).to.equal(1);
    expect(withOverwrite.updatedCount).to.equal(1);
    expect(withOverwrite.merged.find((e) => e.name === 'PGHOST')?.value).to.equal('new-host');

    // Overwriting an existing URL entry hoists newly added $(PGPASSWORD) dependency ahead of it
    const ordered = mergeResolvedEnvVars(
      [{ name: 'DATABASE_URL', value: 'old' }],
      [
        { name: 'PGPASSWORD', valueFrom: { secretKeyRef: { name: 'db-sec', key: 'POSTGRES_PASSWORD' } } },
        { name: 'DATABASE_URL', value: 'postgresql://app:$(PGPASSWORD)@db:5432/app' },
      ],
      true
    );
    expect(ordered.merged.map((e) => e.name)).to.deep.equal(['PGPASSWORD', 'DATABASE_URL']);
  });

  it('supports secret:name[/key] shorthand and ${{Secret.name[.KEY]}} before a Secret is created in Kubernetes', () => {
    const emptyCatalog = buildEnvRefCatalog([], [], 'myapp');
    const res = resolveEnvList(
      [
        { name: 'BOT_TOKEN', value: 'secret:myapp-secret' },
        { name: 'PGPASSWORD', value: 'secret:myapp-db-secret/POSTGRES_PASSWORD' },
        { name: 'API_KEY', value: '${{Secret.future-secret.API_KEY}}' },
        { name: 'AES_KEY', value: '${{Secret.future-secret}}' },
        { name: 'INVALID', value: '${{Secret.BAD_UPPER.KEY}}' },
      ],
      emptyCatalog
    );

    expect(res.env.slice(0, 4)).to.deep.equal([
      { name: 'BOT_TOKEN', valueFrom: { secretKeyRef: { name: 'myapp-secret', key: 'BOT_TOKEN' } } },
      { name: 'PGPASSWORD', valueFrom: { secretKeyRef: { name: 'myapp-db-secret', key: 'POSTGRES_PASSWORD' } } },
      { name: 'API_KEY', valueFrom: { secretKeyRef: { name: 'future-secret', key: 'API_KEY' } } },
      { name: 'AES_KEY', valueFrom: { secretKeyRef: { name: 'future-secret', key: 'AES_KEY' } } },
    ]);
    expect(res.unresolved).to.have.lengthOf(1);
    expect(res.unresolved[0].envName).to.equal('INVALID');
  });
});
