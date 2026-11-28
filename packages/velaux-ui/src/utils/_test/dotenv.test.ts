import { expect } from 'chai';

import { parseDotEnv } from '../dotenv';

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
});
