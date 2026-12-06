import { expect } from 'chai';

import {
  auditApplicationPromoteReadiness,
  buildPromoteCommands,
  defaultDevDomainForApp,
  detectComponentPrimaryPort,
  detectPlaintextSecretEnvVars,
  extractPublicGatewayUrl,
  validateDevGatewayDomain,
  validatePlatformAppName,
} from '../platformHelpers';

describe('platformHelpers', () => {
  it('validates platform app names against reserved names and dev-/prod- prefixes', () => {
    expect(validatePlatformAppName('robopolis')).to.equal(undefined);
    expect(validatePlatformAppName('dev-robopolis')).to.contain('robopolis');
    expect(validatePlatformAppName('prod-robopolis')).to.contain('robopolis');
    expect(validatePlatformAppName('dashboard')).to.contain('予約名');
    expect(validatePlatformAppName('velaux')).to.contain('予約名');
  });

  it('validates single-level dev-<app>.wax100.io gateway domains and extracts URLs', () => {
    expect(defaultDevDomainForApp('RoboPolis')).to.equal('dev-robopolis.wax100.io');
    expect(defaultDevDomainForApp('robopolice-dev-robopolice', 'dev-robopolice')).to.equal('dev-robopolice.wax100.io');
    expect(defaultDevDomainForApp('robopolice', 'prod-robopolice')).to.equal('dev-robopolice.wax100.io');
    expect(validateDevGatewayDomain('dev-robopolis.wax100.io')).to.equal(undefined);
    expect(validateDevGatewayDomain('robopolis.wax100.io')).to.not.equal(undefined);
    expect(validateDevGatewayDomain('api.dev-robopolis.wax100.io')).to.not.equal(undefined);

    const gw = extractPublicGatewayUrl([
      {
        type: 'gateway',
        properties: { domain: 'dev-robopolis.wax100.io', http: { '/': 3000 } },
      },
    ]);
    expect(gw).to.deep.equal({
      traitType: 'gateway',
      domain: 'dev-robopolis.wax100.io',
      url: 'https://dev-robopolis.wax100.io',
      path: '/',
      port: 3000,
    });
    expect(detectComponentPrimaryPort({ ports: [{ port: 3000, expose: true }] })).to.equal(3000);
  });

  it('detects plaintext secrets while ignoring secretKeyRef, $(VAR), and ${{...}} references', () => {
    const findings = detectPlaintextSecretEnvVars(
      [
        { name: 'NODE_ENV', value: 'production' },
        { name: 'BOT_TOKEN', value: 'xoxb-real-token' },
        { name: 'DATABASE_URL', value: 'postgresql://app:supersecret@db:5432/app' },
        { name: 'SAFE_URL', value: 'postgresql://app:$(PGPASSWORD)@db:5432/app' },
        { name: 'SAFE_REF', value: '${{Secret.bot-secret.BOT_TOKEN}}' },
        { name: 'SAFE_KEYREF', valueFrom: { secretKeyRef: { name: 'bot-secret', key: 'BOT_TOKEN' } } },
        { name: 'TOKEN_TTL', value: '3600' },
      ],
      'bot'
    );
    expect(findings.map((f) => f.name)).to.deep.equal(['BOT_TOKEN', 'DATABASE_URL']);
  });

  it('audits vela-promote readiness and generates port-forward, Secret Manager, and promote commands', () => {
    const report = auditApplicationPromoteReadiness({
      appName: 'robopolis',
      devEnvName: 'dev-robopolis',
      components: [
        {
          name: 'robopolis-web',
          componentType: 'webservice',
          properties: {
            image: 'nginx:alpine',
            ports: [{ port: 8080, expose: true }],
            env: [
              {
                name: 'DISCORD_TOKEN',
                valueFrom: { secretKeyRef: { name: 'robopolis-secret', key: 'DISCORD_TOKEN' } },
              },
            ],
          },
          traits: [{ type: 'gateway', properties: { domain: 'dev-robopolis.wax100.io', http: { '/': 8080 } } }],
        },
        {
          name: 'robopolis-db',
          componentType: 'statefulset',
          properties: {
            image: 'postgres:18',
            ports: [{ port: 5432, expose: true }],
            volumeMounts: { pvc: [{ name: 'data', mountPath: '/var/lib/postgresql' }] },
          },
        },
      ],
      envSecrets: [{ name: 'robopolis-secret', keys: ['DISCORD_TOKEN'] }],
    });

    expect(report.hasBlockingError).to.equal(false);
    expect(report.portForwardCommands).to.have.lengthOf(2);
    expect(report.portForwardCommands[0].command).to.equal(
      'bash hack/dev-port-forward.sh dev-robopolis robopolis-web 8080'
    );
    expect(report.portForwardCommands[0].powershellCommand).to.equal(
      '.\\hack\\dev-port-forward.ps1 dev-robopolis robopolis-web 8080'
    );
    expect(report.secretManagerCommands[0].gsmName).to.equal('prod-robopolis_robopolis-secret-DISCORD_TOKEN');
    expect(report.secretManagerCommands[0].powershellCommand).to.contain(
      'gcloud secrets create prod-robopolis_robopolis-secret-DISCORD_TOKEN'
    );

    const cmd = buildPromoteCommands('dev-robopolis', { publicInProd: true, singleReplica: true });
    expect(cmd).to.contain('wax100.io/promote=true');
    expect(cmd).to.contain('wax100.io/public=true');
    expect(cmd).to.contain('wax100.io/single-replica=true');
  });

  it('validates Dev Namespace (dev-<app>) rather than rejecting dev- prefixed application names', () => {
    const devPrefixedApp = auditApplicationPromoteReadiness({
      appName: 'dev-robopolice',
      devEnvName: 'robopolice',
      devNamespace: 'dev-robopolice',
      components: [],
      envSecrets: [],
    });
    expect(devPrefixedApp.hasBlockingError).to.equal(false);
    expect(devPrefixedApp.checks[0].status).to.equal('ok');
    expect(devPrefixedApp.checks[0].detail).to.contain('dev-robopolice');
    expect(devPrefixedApp.checks[0].detail).to.contain('prod-robopolice');

    const missingDevPrefix = auditApplicationPromoteReadiness({
      appName: 'robopolice',
      devNamespace: 'robopolice',
      components: [],
      envSecrets: [],
    });
    expect(missingDevPrefix.hasBlockingError).to.equal(false);
    expect(missingDevPrefix.checks[0].status).to.equal('warn');
    expect(missingDevPrefix.checks[0].detail).to.contain('dev-robopolice');

    const doubleDevPrefix = auditApplicationPromoteReadiness({
      appName: 'dev-robopolice',
      devNamespace: 'dev-dev-robopolice',
      components: [],
      envSecrets: [],
    });
    expect(doubleDevPrefix.hasBlockingError).to.equal(true);
    expect(doubleDevPrefix.checks[0].status).to.equal('error');

    const prodNs = auditApplicationPromoteReadiness({
      appName: 'robopolice',
      devNamespace: 'prod-robopolice',
      components: [],
      envSecrets: [],
    });
    expect(prodNs.hasBlockingError).to.equal(true);
    expect(prodNs.checks[0].status).to.equal('error');
  });
});
