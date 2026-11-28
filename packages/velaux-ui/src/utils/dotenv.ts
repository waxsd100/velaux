export interface DotEnvEntry {
  key: string;
  value: string;
  comment?: string;
  optional: boolean;
  looksSecret: boolean;
}

const SECRET_KEY_RE =
  /(TOKEN|SECRET|PASSWORD|PASSWD|_PASS$|^PASS$|API_KEY|_KEY$|PRIVATE_KEY|WEBHOOK|CREDENTIAL|AUTH_TOKEN|AUTH_KEY|DSN|DATABASE_URL|SIGNING|ENCRYPTION|AES|CLIENT_SECRET)/i;
const NON_SECRET_KEY_RE = /(PUBLIC_KEY|PORT$|HOST$|_USER$|^USER$|MODEL$|TIMEOUT|LIMIT|MINUTES|SECONDS|HOURS|DAYS|DAYS$|INTERVAL|THRESHOLD|BATCH|CONCURRENCY|PREFIX$)/i;

export function isLikelySecretKey(key: string): boolean {
  if (!key || NON_SECRET_KEY_RE.test(key)) {
    return false;
  }
  return SECRET_KEY_RE.test(key);
}

// parseDotEnvWithMeta parses .env / .env.example text, keeping leading # comments
// and classifying whether each key looks optional or secret.
export function parseDotEnvWithMeta(text: string): DotEnvEntry[] {
  const out: DotEnvEntry[] = [];
  let commentLines: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      commentLines = [];
      continue;
    }
    if (trimmed.startsWith('#')) {
      const cleaned = trimmed.replace(/^#+\s*/, '').trim();
      if (cleaned) {
        commentLines.push(cleaned);
      }
      continue;
    }
    const line = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eq = line.indexOf('=');
    if (eq <= 0) {
      commentLines = [];
      continue;
    }
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    const comment = commentLines.join(' ');
    commentLines = [];
    if (key) {
      out.push({
        key,
        value: val,
        comment: comment || undefined,
        optional: /\boptional\b/i.test(comment),
        looksSecret: isLikelySecretKey(key),
      });
    }
  }
  return out;
}

// parseDotEnv extracts KEY=VALUE pairs from pasted .env text, ignoring blanks and # comments.
export function parseDotEnv(text: string): Array<{ key: string; value: string }> {
  return parseDotEnvWithMeta(text).map(({ key, value }) => ({ key, value }));
}

const GITHUB_SLUG_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:@([A-Za-z0-9_./-]+))?$/;

// resolveGitHubEnvExampleUrls turns an owner/repo slug, GitHub repo/blob URL, or raw URL
// into candidate raw.githubusercontent.com URLs for .env.example files.
export function resolveGitHubEnvExampleUrls(input: string): string[] {
  const trimmed = input.trim();
  if (!trimmed) {
    return [];
  }

  // Direct raw.githubusercontent.com URL
  if (/^https:\/\/raw\.githubusercontent\.com\/[^/\s]+\/[^/\s]+\/.+/.test(trimmed)) {
    return [trimmed];
  }

  // GitHub blob URL: https://github.com/owner/repo/blob/branch/path/to/.env.example
  const blobMatch = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/blob\/([^/\s]+)\/(.+)$/.exec(trimmed);
  if (blobMatch) {
    const [, owner, repo, ref, filePath] = blobMatch;
    return [`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`];
  }

  // GitHub repo URL: https://github.com/owner/repo[/tree/branch]
  const repoUrlMatch = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^/\s#?]+))?\/?$/.exec(
    trimmed
  );
  if (repoUrlMatch) {
    const [, owner, repo, ref = 'HEAD'] = repoUrlMatch;
    return [
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.example`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.sample`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.template`,
    ];
  }

  // Shorthand: owner/repo or owner/repo@branch
  const slugMatch = GITHUB_SLUG_RE.exec(trimmed);
  if (slugMatch) {
    const [, owner, repo, ref = 'HEAD'] = slugMatch;
    return [
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.example`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.sample`,
      `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/.env.template`,
    ];
  }

  return [];
}

const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// generateSecretValue produces a cryptographically random alphanumeric string for passwords/keys.
export function generateSecretValue(length = 32): string {
  const chars: string[] = [];
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues) {
    const buf = new Uint8Array(length * 2);
    globalThis.crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < length; i++) {
      // Rejection sampling avoids modulo bias (248 = 62 * 4).
      if (buf[i] < 248) {
        chars.push(SECRET_ALPHABET[buf[i] % SECRET_ALPHABET.length]);
      }
    }
  }
  while (chars.length < length) {
    chars.push(SECRET_ALPHABET[Math.floor(Math.random() * SECRET_ALPHABET.length)]);
  }
  return chars.join('');
}
