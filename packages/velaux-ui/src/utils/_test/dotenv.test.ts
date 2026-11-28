import { expect } from 'chai';

import {
  generateSecretValue,
  isLikelySecretKey,
  parseDotEnv,
  parseDotEnvWithMeta,
  resolveGitHubEnvExampleUrls,
} from '../dotenv';

describe('parseDotEnv', () => {
  it('parses KEY=VALUE lines, strips quotes/export, and skips comments/blanks', () => {
    const input = [
      '# database secrets',
      '',
      'POSTGRES_PASSWORD="s3cr=t"',
      "export REDIS_PASS='abc 123'",
      'PLAIN=hello=world',
      'INVALID_LINE_WITHOUT_EQ',
      '=missing_key',
    ].join('\n');

    expect(parseDotEnv(input)).to.deep.equal([
      { key: 'POSTGRES_PASSWORD', value: 's3cr=t' },
      { key: 'REDIS_PASS', value: 'abc 123' },
      { key: 'PLAIN', value: 'hello=world' },
    ]);
  });

  it('classifies secret and optional keys from .env.example comments', () => {
    const input = [
      '## Discord',
      'BOT_TOKEN=get one from discord developers page',
      'PGHOST=localhost',
      'PGPASSWORD=postgrespassword',
      '# Optional. Gemini key.',
      'GEMINI_API_KEY=',
      'AES_KEY=youraeskey',
      'WIKI_URLS=https://example.com',
    ].join('\n');

    const entries = parseDotEnvWithMeta(input);
    const byKey = Object.fromEntries(entries.map((e) => [e.key, e]));

    expect(byKey.BOT_TOKEN.looksSecret).to.equal(true);
    expect(byKey.BOT_TOKEN.optional).to.equal(false);
    expect(byKey.PGHOST.looksSecret).to.equal(false);
    expect(byKey.PGPASSWORD.looksSecret).to.equal(true);
    expect(byKey.GEMINI_API_KEY.looksSecret).to.equal(true);
    expect(byKey.GEMINI_API_KEY.optional).to.equal(true);
    expect(byKey.AES_KEY.looksSecret).to.equal(true);
    expect(byKey.WIKI_URLS.looksSecret).to.equal(false);
    expect(isLikelySecretKey('DISCORD_WEBHOOK_URL')).to.equal(true);
    expect(isLikelySecretKey('TWITCH_CLIENT_SECRET')).to.equal(true);
    expect(isLikelySecretKey('GEMINI_MODEL')).to.equal(false);
  });

  it('resolves GitHub slugs, repo URLs, blob URLs, and raw URLs safely', () => {
    expect(resolveGitHubEnvExampleUrls('waxsd100/RoboPolice')[0]).to.equal(
      'https://raw.githubusercontent.com/waxsd100/RoboPolice/HEAD/.env.example'
    );
    expect(resolveGitHubEnvExampleUrls('https://github.com/waxsd100/RoboPolice')[0]).to.equal(
      'https://raw.githubusercontent.com/waxsd100/RoboPolice/HEAD/.env.example'
    );
    expect(resolveGitHubEnvExampleUrls('https://github.com/waxsd100/RoboPolice/blob/master/.env.example')).to.deep.equal([
      'https://raw.githubusercontent.com/waxsd100/RoboPolice/master/.env.example',
    ]);
    expect(resolveGitHubEnvExampleUrls('https://evil.example.com/.env')).to.deep.equal([]);
  });

  it('generates alphanumeric secret values of requested length', () => {
    const val = generateSecretValue(32);
    expect(val).to.match(/^[A-Za-z0-9]{32}$/);
  });
});
