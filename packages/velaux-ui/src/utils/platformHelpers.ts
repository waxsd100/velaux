import type { Trait } from '@velaux/data';

import type { EnvSecretItem } from '../api/env';
import { hasEnvReferenceSyntax } from './envRefs';
import {
  detectServiceKindForComponent,
  extractSecretRefs,
  isPostgres18Image,
  parseTraitPropertiesObject,
} from './serviceAutofill';

export const RESERVED_PLATFORM_APP_NAMES = new Set([
  'vela',
  'velaux',
  'kubevela',
  'dashboard',
  'backup',
  'infra',
  'kyverno',
  'headlamp',
  'reloader',
  'dev-access',
  'default',
  'develop',
  'prod',
  'production',
  'www',
  'dev',
]);

const SENSITIVE_ENV_KEY_RE =
  /(?:^|_)(PASSWORD|PASSWD|PWD|SECRET|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY|SECRET_KEY|CLIENT_SECRET|SIGNING_KEY|MASTER_KEY|ENCRYPTION_KEY|AES_KEY|JWT_SECRET|SESSION_SECRET|WEBHOOK_SECRET|AUTH_TOKEN|BEARER_TOKEN)(?:$|_)/i;

const EMBEDDED_URL_PASSWORD_RE = /^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:([^@\s$]+)[@]/i;

const DEV_WAX100_DOMAIN_RE = /^dev-[a-z0-9](?:[-a-z0-9]*[a-z0-9])?\.wax100\.io$/;

export type PlaintextSecretFinding = {
  componentName?: string;
  name: string;
  value: string;
  reason: 'sensitive-key' | 'url-credentials';
};

export type PublicGatewayInfo = {
  traitType: string;
  domain: string;
  url: string;
  path: string;
  port?: number;
};

export type ReadinessCheckItem = {
  id: string;
  status: 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
};

export type ShellKind = 'bash' | 'powershell';

export type PortForwardCommandItem = {
  componentName: string;
  port: number;
  command: string;
  powershellCommand: string;
};

export type SecretManagerCommandItem = {
  secretName: string;
  key: string;
  gsmName: string;
  command: string;
  powershellCommand: string;
};

export function detectDefaultShell(): ShellKind {
  if (typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent || '')) {
    return 'powershell';
  }
  return 'bash';
}

export type PromoteReadinessReport = {
  checks: ReadinessCheckItem[];
  hasBlockingError: boolean;
  plaintextSecrets: PlaintextSecretFinding[];
  missingSecrets: Array<{ secretName: string; missingKeys: string[]; isWholeSecretMissing: boolean }>;
  portForwardCommands: PortForwardCommandItem[];
  secretManagerCommands: SecretManagerCommandItem[];
};

// validatePlatformAppName checks platform naming invariants for vela-promote compatibility.
export function validatePlatformAppName(rawName: string): string | undefined {
  const name = (rawName || '').trim();
  if (!name) {
    return undefined;
  }
  if (name.startsWith('dev-')) {
    const stripped = name.slice(4) || 'myapp';
    return `ここでは「dev-」を除いたベース名「${stripped}」を入力してください（Dev 環境・Namespace に自動で「dev-${stripped}」が付与されます）。`;
  }
  if (name.startsWith('prod-')) {
    const stripped = name.slice(5) || 'myapp';
    return `アプリケーション名に「prod-」接頭辞は使用できません。「${stripped}」と指定してください。`;
  }
  if (RESERVED_PLATFORM_APP_NAMES.has(name.toLowerCase())) {
    return `「${name}」はプラットフォームの予約名のため使用できません。別の名前を指定してください。`;
  }
  if (name.length > 49) {
    return 'アプリケーション名は 49 文字以内で指定してください（dev- / prod- 接頭辞を含めて 53 文字以内）。';
  }
  return undefined;
}

// validateDevGatewayDomain checks Kyverno ingress-hosts-by-environment rules for Dev namespaces.
export function validateDevGatewayDomain(rawDomain: string): string | undefined {
  const domain = (rawDomain || '').trim().toLowerCase();
  if (!domain) {
    return 'ドメイン名を入力してください（例: dev-myapp.wax100.io）';
  }
  if (!DEV_WAX100_DOMAIN_RE.test(domain)) {
    return 'Dev 環境の公開ドメインは 1 階層の「dev-<app>.wax100.io」形式で指定してください（多段サブドメインや本番用 <app>.wax100.io は Kyverno により拒否されます）。';
  }
  return undefined;
}

export function defaultDevDomainForApp(appName?: string, devNamespace?: string): string {
  const ns = (devNamespace || '').trim().toLowerCase();
  const base = ns.startsWith('dev-') ? ns : appName || 'myapp';
  const clean = base
    .trim()
    .toLowerCase()
    .replace(/^dev-/, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  return `dev-${clean || 'myapp'}.wax100.io`;
}

export function detectComponentPrimaryPort(properties: any): number {
  if (!properties || typeof properties !== 'object') {
    return 80;
  }
  if (Array.isArray(properties.ports) && properties.ports.length > 0) {
    const exposed = properties.ports.find((p: any) => p && p.expose && Number(p.port) > 0);
    if (exposed) {
      return Number(exposed.port);
    }
    const first = properties.ports.find((p: any) => p && Number(p.port) > 0);
    if (first) {
      return Number(first.port);
    }
  }
  if (Number(properties.port) > 0) {
    return Number(properties.port);
  }
  return 80;
}

export function extractPublicGatewayUrl(traits?: Trait[]): PublicGatewayInfo | undefined {
  if (!Array.isArray(traits)) {
    return undefined;
  }
  for (const trait of traits) {
    if (!trait || (trait.type !== 'gateway' && trait.type !== 'ingress-1-20' && !trait.type?.startsWith('gateway@'))) {
      continue;
    }
    const props = parseTraitPropertiesObject(trait.properties);
    const domain = typeof props.domain === 'string' ? props.domain.trim() : '';
    if (!domain) {
      continue;
    }
    let path = '/';
    let port: number | undefined;
    if (props.http && typeof props.http === 'object') {
      const entries = Object.entries(props.http);
      if (entries.length > 0) {
        path = entries[0][0] || '/';
        const parsedPort = Number(entries[0][1]);
        if (parsedPort > 0) {
          port = parsedPort;
        }
      }
    }
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return {
      traitType: trait.type,
      domain,
      url: `https://${domain}${normalizedPath === '/' ? '' : normalizedPath}`,
      path: normalizedPath,
      port,
    };
  }
  return undefined;
}

// detectPlaintextSecretEnvVars finds plaintext env entries that look like credentials/tokens
// and would be rejected by vela-promote's secret scanner.
export function detectPlaintextSecretEnvVars(envList: any, componentName?: string): PlaintextSecretFinding[] {
  if (!Array.isArray(envList)) {
    return [];
  }
  const findings: PlaintextSecretFinding[] = [];
  for (const item of envList) {
    if (!item || typeof item !== 'object' || item.valueFrom) {
      continue;
    }
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const value = typeof item.value === 'string' ? item.value : '';
    if (!name || !value.trim()) {
      continue;
    }
    // Skip Railway/secret shorthand references and Kubernetes $(VAR) references
    if (hasEnvReferenceSyntax(value) || /^\$\([A-Za-z_][A-Za-z0-9_.-]*\)$/.test(value.trim())) {
      continue;
    }
    // Skip non-sensitive boolean/numeric flags like TOKEN_EXPIRY_SECONDS="3600"
    if (/^\d+$/.test(value.trim()) || /^(true|false)$/i.test(value.trim())) {
      continue;
    }
    if (EMBEDDED_URL_PASSWORD_RE.test(value.trim())) {
      findings.push({ componentName, name, value, reason: 'url-credentials' });
      continue;
    }
    if (SENSITIVE_ENV_KEY_RE.test(name)) {
      findings.push({ componentName, name, value, reason: 'sensitive-key' });
    }
  }
  return findings;
}

export function buildPromoteCommands(
  devNamespace: string,
  opts: { publicInProd?: boolean; singleReplica?: boolean }
): string {
  const ns = devNamespace || 'dev-myapp';
  const lines: string[] = [
    `# 1. 本番昇格ラベルを付与（毎時 15 分の CronJob で本番 PR が自動生成されます）`,
    `kubectl --context wax100-admin label ns ${ns} wax100.io/promote=true --overwrite`,
  ];
  if (opts.publicInProd) {
    lines.push(`kubectl --context wax100-admin label ns ${ns} wax100.io/public=true --overwrite`);
  }
  if (opts.singleReplica) {
    lines.push(`kubectl --context wax100-admin label ns ${ns} wax100.io/single-replica=true --overwrite`);
  }
  const manualJob = `vela-promote-${ns.replace(/[^a-z0-9-]/g, '').slice(0, 32)}`;
  lines.push(
    '',
    '# 2. 毎時 15 分を待たずに今すぐ本番昇格 PR を生成する場合:',
    `kubectl --context wax100-admin create job --from=cronjob/vela-promote ${manualJob} -n infra`,
    `kubectl --context wax100-admin logs -n infra job/${manualJob} -f`
  );
  return lines.join('\n');
}

const RESERVED_PROMOTE_SOURCE_NS_RE =
  /^(?:default|kube-.*|vela-system|velaux-store|infra|kyverno|external-secrets|reloader|headlamp|dev-access|config-management-.*|resource-group-system|gmp-.*|gke-.*|prod|prod-.*)$/;

export function auditApplicationPromoteReadiness(params: {
  appName: string;
  devEnvName?: string;
  devNamespace?: string;
  components: Array<{
    name: string;
    componentType?: string;
    properties?: any;
    traits?: Trait[];
  }>;
  envSecrets: EnvSecretItem[];
}): PromoteReadinessReport {
  const { appName, devEnvName, devNamespace, components, envSecrets } = params;
  const checks: ReadinessCheckItem[] = [];
  const baseAppSlug = (appName || '').trim().replace(/^dev-/, '') || 'myapp';
  const expectedDevNs = `dev-${baseAppSlug}`;
  const effectiveDevNs = (devNamespace || devEnvName || '').trim();

  // 1. Dev Namespace Naming Check (vela-promote derives <app> from Dev Namespace: dev-<app> -> <app>)
  if (!effectiveDevNs) {
    checks.push({
      id: 'naming',
      status: 'warn',
      title: '開発環境（Dev Namespace）バインディング',
      detail: `開発環境（Namespace「${expectedDevNs}」）がまだ紐付いていません。Dev Namespace は「dev-<アプリ名>」形式で作成してください。`,
    });
  } else if (RESERVED_PROMOTE_SOURCE_NS_RE.test(effectiveDevNs)) {
    checks.push({
      id: 'naming',
      status: 'error',
      title: 'Dev Namespace 命名チェック',
      detail: `Namespace「${effectiveDevNs}」は本番・保護 Namespace のため昇格元にできません。「dev-<アプリ名>」形式の Dev Namespace を使用してください。`,
    });
  } else {
    const hasDevPrefix = effectiveDevNs.startsWith('dev-');
    const promotedApp = hasDevPrefix ? effectiveDevNs.slice(4) : effectiveDevNs;
    if (!promotedApp) {
      checks.push({
        id: 'naming',
        status: 'error',
        title: 'Dev Namespace 命名チェック',
        detail: `Dev Namespace「${effectiveDevNs}」の「dev-」の後ろにアプリ名が必要です（例: dev-myapp）。`,
      });
    } else if (promotedApp.startsWith('dev-')) {
      const cleaned = promotedApp.replace(/^dev-+/, '') || 'myapp';
      checks.push({
        id: 'naming',
        status: 'error',
        title: 'Dev Namespace 命名チェック',
        detail: `Dev Namespace「${effectiveDevNs}」に「dev-」が二重に付いています。「dev-${cleaned}」のように先頭に 1 つだけ付けてください。`,
      });
    } else if (promotedApp.startsWith('prod-') || RESERVED_PLATFORM_APP_NAMES.has(promotedApp.toLowerCase())) {
      checks.push({
        id: 'naming',
        status: 'error',
        title: 'Dev Namespace 命名チェック',
        detail: `昇格先のアプリ名「${promotedApp}」はプラットフォームの予約名のため使用できません。別の名前（例: dev-my-${promotedApp}）を指定してください。`,
      });
    } else if (promotedApp.length > 49) {
      checks.push({
        id: 'naming',
        status: 'error',
        title: 'Dev Namespace 命名チェック',
        detail: `昇格先のアプリ名「${promotedApp}」が 49 文字を超えています（prod- 接頭辞を含めて 53 文字以内にしてください）。`,
      });
    } else if (!hasDevPrefix) {
      checks.push({
        id: 'naming',
        status: 'warn',
        title: 'Dev Namespace の「dev-」接頭辞',
        detail: `Dev Namespace「${effectiveDevNs}」に「dev-」接頭辞がありません。開発用 Namespace は「dev-${effectiveDevNs}」のように「dev-」付きを推奨します（昇格時は先頭の dev- を除いて prod-${promotedApp} / ${promotedApp}.wax100.io になります）。`,
      });
    } else {
      checks.push({
        id: 'naming',
        status: 'ok',
        title: '命名規則（vela-promote 互換）',
        detail: `Dev Namespace: ${effectiveDevNs}（dev- 接頭辞あり）→ 本番: prod-${promotedApp} / ${promotedApp}.wax100.io`,
      });
    }
  }

  // 2. Plaintext Secret Scan
  const plaintextSecrets: PlaintextSecretFinding[] = [];
  for (const comp of components) {
    const props = parseTraitPropertiesObject(comp.properties);
    plaintextSecrets.push(...detectPlaintextSecretEnvVars(props.env, comp.name));
  }
  if (plaintextSecrets.length > 0) {
    const summary = plaintextSecrets
      .slice(0, 4)
      .map((f) => `${f.componentName}.${f.name}`)
      .join(', ');
    checks.push({
      id: 'plaintext-secrets',
      status: 'error',
      title: '平文シークレット検査',
      detail: `平文の機密環境変数が ${plaintextSecrets.length} 件あります（${summary}）。vela-promote が昇格を停止するため secretKeyRef へ移行してください。`,
    });
  } else {
    checks.push({
      id: 'plaintext-secrets',
      status: 'ok',
      title: '平文シークレット検査',
      detail: 'コンポーネントの env に平文のパスワード・トークンは検出されませんでした。',
    });
  }

  // 3. Missing Secret / Keys Check
  const expectedRefs = extractSecretRefs(components);
  const existingMap = new Map<string, Set<string>>();
  for (const sec of envSecrets) {
    existingMap.set(sec.name, new Set(sec.keys || []));
  }
  const missingSecrets: Array<{ secretName: string; missingKeys: string[]; isWholeSecretMissing: boolean }> = [];
  for (const ref of expectedRefs) {
    const actualKeys = existingMap.get(ref.secretName);
    if (!actualKeys) {
      missingSecrets.push({
        secretName: ref.secretName,
        missingKeys: ref.keys,
        isWholeSecretMissing: true,
      });
      continue;
    }
    const missingKeys = ref.keys.filter((k) => !actualKeys.has(k));
    if (missingKeys.length > 0) {
      missingSecrets.push({
        secretName: ref.secretName,
        missingKeys,
        isWholeSecretMissing: false,
      });
    }
  }
  if (missingSecrets.length > 0) {
    const desc = missingSecrets
      .map((m) =>
        m.isWholeSecretMissing
          ? `${m.secretName}（未作成）`
          : `${m.secretName}（不足キー: ${m.missingKeys.join(', ')}）`
      )
      .join(' / ');
    checks.push({
      id: 'missing-secrets',
      status: 'error',
      title: '参照先 Secret の存在確認',
      detail: `未作成またはキー不足の Secret があります: ${desc}`,
    });
  } else {
    checks.push({
      id: 'missing-secrets',
      status: 'ok',
      title: '参照先 Secret の存在確認',
      detail:
        expectedRefs.length > 0
          ? `参照中の全 Secret（${expectedRefs.length} 件）とキーが環境に登録済みです。`
          : 'Secret 参照はありません。',
    });
  }

  // 4. PostgreSQL 18 Mount Path & Gateway Domain Check
  const configIssues: string[] = [];
  for (const comp of components) {
    const props = parseTraitPropertiesObject(comp.properties);
    if (isPostgres18Image(props.image)) {
      const allMounts: string[] = [];
      for (const p of props.volumeMounts?.pvc || []) {
        if (p?.mountPath) {
          allMounts.push(String(p.mountPath));
        }
      }
      for (const t of comp.traits || []) {
        if (t.type === 'storage') {
          const tp = parseTraitPropertiesObject(t.properties);
          for (const p of tp.pvc || []) {
            if (p?.mountPath) {
              allMounts.push(String(p.mountPath));
            }
          }
        }
      }
      if (allMounts.some((m) => m === '/var/lib/postgresql/data')) {
        configIssues.push(
          `${comp.name}: PostgreSQL 18 の PVC マウント先は /var/lib/postgresql/data ではなく /var/lib/postgresql にしてください`
        );
      }
    }
    const gw = extractPublicGatewayUrl(comp.traits);
    if (gw) {
      const domErr = validateDevGatewayDomain(gw.domain);
      if (domErr) {
        configIssues.push(`${comp.name}: ${gw.domain} — ${domErr}`);
      }
    }
  }
  if (configIssues.length > 0) {
    checks.push({
      id: 'platform-constraints',
      status: 'error',
      title: '公開ドメイン・ストレージ制約',
      detail: configIssues.join(' / '),
    });
  } else {
    checks.push({
      id: 'platform-constraints',
      status: 'ok',
      title: '公開ドメイン・ストレージ制約',
      detail: 'ドメイン形式および PostgreSQL 18 ストレージ設定に問題は見つかりませんでした。',
    });
  }

  // 5. Generate dev-port-forward.sh & Secret Manager commands
  const targetNs = effectiveDevNs || expectedDevNs;
  const prodPrefix = `prod-${targetNs.replace(/^dev-/, '')}`;
  const portForwardCommands: PortForwardCommandItem[] = [];
  for (const comp of components) {
    const props = parseTraitPropertiesObject(comp.properties);
    const kind = detectServiceKindForComponent({
      name: comp.name,
      properties: props,
      traits: comp.traits,
    });
    const hasPorts = Array.isArray(props.ports) && props.ports.length > 0;
    if (hasPorts || kind || comp.componentType === 'webservice') {
      const port = detectComponentPrimaryPort(props);
      portForwardCommands.push({
        componentName: comp.name,
        port,
        command: `bash hack/dev-port-forward.sh ${targetNs} ${comp.name} ${port}`,
        powershellCommand: `.\\hack\\dev-port-forward.ps1 ${targetNs} ${comp.name} ${port}`,
      });
    }
  }

  const secretManagerCommands: SecretManagerCommandItem[] = [];
  for (const ref of expectedRefs) {
    for (const key of ref.keys) {
      const gsmName = `${prodPrefix}_${ref.secretName}-${key}`;
      secretManagerCommands.push({
        secretName: ref.secretName,
        key,
        gsmName,
        command: `printf '%s' '<本番用の値>' | gcloud secrets create ${gsmName} --data-file=- --replication-policy=automatic`,
        powershellCommand: `$f=[IO.Path]::GetTempFileName(); try { [IO.File]::WriteAllText($f, '<本番用の値>'); gcloud secrets create ${gsmName} --data-file=$f --replication-policy=user-managed --locations=asia-northeast1 --project=wax100 } finally { Remove-Item $f -Force }`,
      });
    }
  }

  return {
    checks,
    hasBlockingError: checks.some((c) => c.status === 'error'),
    plaintextSecrets,
    missingSecrets,
    portForwardCommands,
    secretManagerCommands,
  };
}
