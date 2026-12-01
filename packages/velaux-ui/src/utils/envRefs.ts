import { parseDotEnvWithMeta } from './dotenv';
import { SERVICE_CATALOG, detectDatabaseServices, detectServiceKindForComponent } from './serviceAutofill';
import type { ComponentLike, EnvVarEntry, ServiceKind } from './serviceAutofill';

export interface EnvRefComponentInput extends ComponentLike {
  alias?: string;
  description?: string;
}

export interface EnvRefSecretInput {
  name: string;
  keys: string[];
}

export interface EnvRefVariable {
  key: string;
  token: string;
  sourceLabel: string;
  componentName?: string;
  entry: EnvVarEntry;
  isSecret: boolean;
  secretRef?: { name: string; key: string };
  preview: string;
}

export interface EnvRefGroup {
  id: string;
  kind: 'service' | 'component' | 'secret';
  serviceKind?: ServiceKind;
  title: string;
  subtitle: string;
  canonicalRef: string;
  accentColor: string;
  monogram: string;
  componentName?: string;
  variables: EnvRefVariable[];
}

export interface EnvRefCatalog {
  groups: EnvRefGroup[];
  // Lowercase alias -> variable map (lowercase key -> EnvRefVariable)
  lookup: Map<string, Map<string, EnvRefVariable>>;
  // Lowercase secret name -> variable map (lowercase key -> EnvRefVariable)
  secretLookup: Map<string, Map<string, EnvRefVariable>>;
}

export interface UnresolvedEnvRef {
  envName: string;
  raw: string;
  reason: string;
}

export interface ResolvedEnvItemMeta {
  name: string;
  originalValue?: string;
  entry: EnvVarEntry;
  resolvedFromRefs: string[];
  hoistedHelpers: string[];
  hasSecretRef: boolean;
  hasK8sInterpolation: boolean;
  hasUrlCredentialWarning: boolean;
}

export interface ResolveEnvListResult {
  env: EnvVarEntry[];
  items: ResolvedEnvItemMeta[];
  resolvedCount: number;
  referencedComponents: string[];
  unresolved: UnresolvedEnvRef[];
}

const ENV_REF_RE = /\$\{\{\s*([^}]+?)\s*\}\}/g;
const ENV_REF_SINGLE_RE = /^\s*\$\{\{\s*([^}]+?)\s*\}\}\s*$/;
const URL_CREDENTIAL_RE = /[a-zA-Z][a-zA-Z0-9+.-]{0,31}:\/\/[^/\s@:]*:[^/\s@]+@/;

const SERVICE_CANONICAL_NAME: Record<ServiceKind, string> = {
  postgres: 'Postgres',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  mongodb: 'MongoDB',
  redis: 'Redis',
  valkey: 'Valkey',
  nats: 'NATS',
  rabbitmq: 'RabbitMQ',
  meilisearch: 'Meilisearch',
  qdrant: 'Qdrant',
  rustfs: 'S3',
  mailpit: 'Mailpit',
};

const SERVICE_EXTRA_ALIASES: Record<ServiceKind, string[]> = {
  postgres: ['postgres', 'postgresql', 'pg'],
  mysql: ['mysql'],
  mariadb: ['mariadb'],
  mongodb: ['mongodb', 'mongo'],
  redis: ['redis'],
  valkey: ['valkey'],
  nats: ['nats'],
  rabbitmq: ['rabbitmq', 'rmq'],
  meilisearch: ['meilisearch', 'meili'],
  qdrant: ['qdrant'],
  rustfs: ['s3', 'rustfs', 'minio'],
  mailpit: ['mailpit', 'smtp'],
};

function sanitizeRefNamespace(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

function extractShortSuffix(componentName: string, appName?: string): string {
  const clean = (componentName || '').trim();
  if (appName && clean.startsWith(`${appName}-`) && clean.length > appName.length + 1) {
    return clean.slice(appName.length + 1);
  }
  const idx = clean.lastIndexOf('-');
  if (idx > 0 && idx < clean.length - 1) {
    return clean.slice(idx + 1);
  }
  return clean;
}

function normalizeEnvEntry(raw: any): EnvVarEntry | undefined {
  if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || !raw.name.trim()) {
    return undefined;
  }
  const name = raw.name.trim();
  if (raw.valueFrom && typeof raw.valueFrom === 'object') {
    if (raw.valueFrom.secretKeyRef?.name && raw.valueFrom.secretKeyRef?.key) {
      return {
        name,
        valueFrom: {
          secretKeyRef: {
            name: String(raw.valueFrom.secretKeyRef.name),
            key: String(raw.valueFrom.secretKeyRef.key),
          },
        },
      };
    }
    if (raw.valueFrom.configMapKeyRef?.name && raw.valueFrom.configMapKeyRef?.key) {
      return {
        name,
        valueFrom: {
          configMapKeyRef: {
            name: String(raw.valueFrom.configMapKeyRef.name),
            key: String(raw.valueFrom.configMapKeyRef.key),
          },
        },
      };
    }
  }
  if (raw.value !== undefined && raw.value !== null) {
    return { name, value: String(raw.value) };
  }
  return undefined;
}

function describeEnvEntry(entry: EnvVarEntry): {
  isSecret: boolean;
  secretRef?: { name: string; key: string };
  preview: string;
} {
  const sec = entry.valueFrom?.secretKeyRef;
  if (sec?.name && sec?.key) {
    return {
      isSecret: true,
      secretRef: { name: sec.name, key: sec.key },
      preview: `secretKeyRef: ${sec.name}/${sec.key}`,
    };
  }
  const cm = entry.valueFrom?.configMapKeyRef;
  if (cm?.name && cm?.key) {
    return {
      isSecret: false,
      preview: `configMapKeyRef: ${cm.name}/${cm.key}`,
    };
  }
  return {
    isSecret: false,
    preview: entry.value ?? '',
  };
}

function firstPortFromProps(props?: Record<string, any>): number | undefined {
  const ports = props && Array.isArray(props.ports) ? props.ports : [];
  for (const p of ports) {
    if (p && typeof p.port === 'number' && p.port > 0) {
      return p.port;
    }
  }
  return undefined;
}

// buildEnvRefCatalog builds a Railway-style reference catalog from sibling components and Dev env Secrets.
export function buildEnvRefCatalog(
  siblings: EnvRefComponentInput[],
  secrets: EnvRefSecretInput[],
  appName?: string
): EnvRefCatalog {
  const groups: EnvRefGroup[] = [];
  const lookup = new Map<string, Map<string, EnvRefVariable>>();
  const secretLookup = new Map<string, Map<string, EnvRefVariable>>();

  const detectedList = detectDatabaseServices(siblings);
  const detectedByName = new Map(detectedList.map((d) => [d.componentName, d]));

  // Count service kinds so duplicate kinds (e.g. 2 Postgres instances) use disambiguated canonical tokens.
  const kindCounts = new Map<ServiceKind, number>();
  const resolvedKinds = new Map<string, ServiceKind | undefined>();
  for (const comp of siblings) {
    const det = detectedByName.get(comp.name);
    const kind =
      det?.kind ||
      detectServiceKindForComponent({
        name: comp.name,
        alias: comp.alias,
        description: comp.description,
        properties: comp.properties,
      });
    resolvedKinds.set(comp.name, kind);
    if (kind) {
      kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1);
    }
  }

  const registerAlias = (alias: string, varsMap: Map<string, EnvRefVariable>, overwrite = false) => {
    const key = sanitizeRefNamespace(alias);
    if (!key) {
      return;
    }
    if (!lookup.has(key) || overwrite) {
      lookup.set(key, varsMap);
    }
  };

  for (const comp of siblings) {
    const kind = resolvedKinds.get(comp.name);
    const det = detectedByName.get(comp.name);
    const catalogItem = kind ? SERVICE_CATALOG.find((c) => c.kind === kind) : undefined;
    const isDuplicateKind = Boolean(kind && (kindCounts.get(kind) || 0) > 1);
    const shortSuffix = extractShortSuffix(comp.name, appName);
    const canonicalRef = kind && !isDuplicateKind ? SERVICE_CANONICAL_NAME[kind] : shortSuffix || comp.name;

    const varMap = new Map<string, EnvRefVariable>();
    const orderedVars: EnvRefVariable[] = [];
    const addVar = (entry: EnvVarEntry, visible = true) => {
      const kLower = entry.name.toLowerCase();
      if (varMap.has(kLower)) {
        return;
      }
      const meta = describeEnvEntry(entry);
      const item: EnvRefVariable = {
        key: entry.name,
        token: `\${{${canonicalRef}.${entry.name}}}`,
        sourceLabel: det?.label || comp.alias || comp.name,
        componentName: comp.name,
        entry,
        isSecret: meta.isSecret,
        secretRef: meta.secretRef,
        preview: meta.preview,
      };
      varMap.set(kLower, item);
      if (visible) {
        orderedVars.push(item);
      }
    };

    // 1. Detected connection env vars (PGHOST, PGPASSWORD, REDIS_HOST, REDIS_PASSWORD, ...)
    if (det) {
      for (const entry of det.envVars) {
        addVar(entry, true);
      }
    }

    // 2. Raw env vars declared on the sibling component (POSTGRES_PASSWORD, MYSQL_ROOT_PASSWORD, etc.)
    const rawEnvList = Array.isArray(comp.properties?.env) ? comp.properties!.env : [];
    for (const raw of rawEnvList) {
      const normalized = normalizeEnvEntry(raw);
      if (normalized) {
        addVar(normalized, true);
      }
    }

    // 3. Universal internal hostname / port references for any component
    addVar({ name: 'HOST', value: comp.name }, !det);
    const primaryPort = firstPortFromProps(comp.properties);
    if (primaryPort) {
      addVar({ name: 'PORT', value: String(primaryPort) }, !det);
    }

    if (orderedVars.length === 0) {
      continue;
    }

    // Register exact component name first (always unambiguous), then short suffix, alias, and kind aliases
    registerAlias(comp.name, varMap, true);
    if (shortSuffix && shortSuffix !== comp.name) {
      registerAlias(shortSuffix, varMap, false);
    }
    if (comp.alias && !comp.alias.includes('.')) {
      registerAlias(comp.alias, varMap, false);
    }
    if (kind) {
      for (const alias of SERVICE_EXTRA_ALIASES[kind]) {
        registerAlias(alias, varMap, false);
      }
    }

    groups.push({
      id: `comp:${comp.name}`,
      kind: kind ? 'service' : 'component',
      serviceKind: kind,
      title: catalogItem ? catalogItem.title : comp.alias || comp.name,
      subtitle: comp.name,
      canonicalRef,
      accentColor: catalogItem?.accentColor || '#475569',
      monogram: catalogItem?.monogram || shortSuffix.slice(0, 2).toUpperCase() || 'SV',
      componentName: comp.name,
      variables: orderedVars,
    });
  }

  // 4. Dev Environment Secrets (`${{Secret.<secretName>.<KEY>}}` and shorthand `${{<secretName>.<KEY>}}`)
  for (const sec of secrets) {
    if (!sec || !sec.name || !Array.isArray(sec.keys) || sec.keys.length === 0) {
      continue;
    }
    const secVarMap = new Map<string, EnvRefVariable>();
    const orderedSecVars: EnvRefVariable[] = [];
    for (const key of sec.keys) {
      if (!key) {
        continue;
      }
      const entry: EnvVarEntry = {
        name: key,
        valueFrom: {
          secretKeyRef: {
            name: sec.name,
            key,
          },
        },
      };
      const item: EnvRefVariable = {
        key,
        token: `\${{Secret.${sec.name}.${key}}}`,
        sourceLabel: `Secret (${sec.name})`,
        entry,
        isSecret: true,
        secretRef: { name: sec.name, key },
        preview: `secretKeyRef: ${sec.name}/${key}`,
      };
      secVarMap.set(key.toLowerCase(), item);
      orderedSecVars.push(item);
    }

    if (orderedSecVars.length === 0) {
      continue;
    }

    const secKeyLower = sanitizeRefNamespace(sec.name);
    secretLookup.set(secKeyLower, secVarMap);
    // Shorthand `${{my-secret.BOT_TOKEN}}` if no sibling component claims the same name
    registerAlias(sec.name, secVarMap, false);

    groups.push({
      id: `secret:${sec.name}`,
      kind: 'secret',
      title: sec.name,
      subtitle: 'Secret',
      canonicalRef: `Secret.${sec.name}`,
      accentColor: '#d97706',
      monogram: 'SK',
      variables: orderedSecVars,
    });
  }

  return { groups, lookup, secretLookup };
}

const K8S_SECRET_NAME_RE = /^[a-z0-9](?:[-a-z0-9.]*[a-z0-9])?$/;
const K8S_SECRET_KEY_RE = /^[A-Za-z0-9._-]+$/;
const SECRET_SHORTHAND_RE =
  /^\s*(?:secret|secretKeyRef):([a-z0-9](?:[-a-z0-9.]*[a-z0-9])?)(?:\/([A-Za-z0-9._-]+))?\s*$/;

function buildAdHocSecretVariable(secName: string, keyName: string): EnvRefVariable {
  return {
    key: keyName,
    token: `\${{Secret.${secName}.${keyName}}}`,
    sourceLabel: `Secret (${secName})`,
    entry: {
      name: keyName,
      valueFrom: {
        secretKeyRef: {
          name: secName,
          key: keyName,
        },
      },
    },
    isSecret: true,
    secretRef: { name: secName, key: keyName },
    preview: `secretKeyRef: ${secName}/${keyName}`,
  };
}

export function hasEnvReferenceSyntax(value: any): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  ENV_REF_RE.lastIndex = 0;
  return ENV_REF_RE.test(value) || SECRET_SHORTHAND_RE.test(value);
}

export function countEnvReferencesInList(envList: any): number {
  if (!Array.isArray(envList)) {
    return 0;
  }
  let count = 0;
  for (const item of envList) {
    if (item && typeof item.value === 'string' && hasEnvReferenceSyntax(item.value)) {
      count++;
    }
  }
  return count;
}

function lookupRefVariable(
  expr: string,
  catalog: EnvRefCatalog,
  defaultKeyHint?: string
): { variable?: EnvRefVariable; reason?: string } {
  const trimmed = (expr || '').trim();
  if (!trimmed) {
    return { reason: 'Empty reference' };
  }

  // Form 1a: Secret.<secretName>.<KEY> or Secrets.<secretName>.<KEY>
  const secretPrefix = /^(?:secrets?)\.([^.\s]+)\.([^.\s]+)$/i.exec(trimmed);
  if (secretPrefix) {
    const [, secName, keyName] = secretPrefix;
    const secMap = catalog.secretLookup.get(sanitizeRefNamespace(secName));
    const found = secMap?.get(keyName.toLowerCase());
    if (found) {
      return { variable: found };
    }
    if (!K8S_SECRET_NAME_RE.test(secName)) {
      return { reason: `Invalid Secret name "${secName}" (use lowercase letters, numbers, and hyphens)` };
    }
    if (!K8S_SECRET_KEY_RE.test(keyName)) {
      return { reason: `Invalid Secret key "${keyName}"` };
    }
    return { variable: buildAdHocSecretVariable(secName, keyName) };
  }

  // Form 1b: Secret.<secretName> (uses env var's own name as the Secret key)
  const secretShortPrefix = /^(?:secrets?)\.([^.\s]+)$/i.exec(trimmed);
  if (secretShortPrefix) {
    const [, secName] = secretShortPrefix;
    if (!K8S_SECRET_NAME_RE.test(secName)) {
      return { reason: `Invalid Secret name "${secName}" (use lowercase letters, numbers, and hyphens)` };
    }
    const inferredKey = (defaultKeyHint || '').trim();
    if (!inferredKey || !K8S_SECRET_KEY_RE.test(inferredKey)) {
      return { reason: `Specify key as \${{Secret.${secName}.KEY}}` };
    }
    const secMap = catalog.secretLookup.get(sanitizeRefNamespace(secName));
    const found = secMap?.get(inferredKey.toLowerCase());
    return { variable: found || buildAdHocSecretVariable(secName, inferredKey) };
  }

  // Form 2: <ServiceOrComponentOrSecret>.<VAR>
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return { reason: 'Expected format: ${{Service.VAR}} or ${{Secret.name.KEY}}' };
  }
  const sourcePart = trimmed.slice(0, lastDot).trim();
  const varPart = trimmed.slice(lastDot + 1).trim();
  const sourceMap = catalog.lookup.get(sanitizeRefNamespace(sourcePart));
  if (!sourceMap) {
    return { reason: `Service or Secret "${sourcePart}" not found` };
  }
  const found = sourceMap.get(varPart.toLowerCase());
  if (!found) {
    return { reason: `Variable "${varPart}" not found on "${sourcePart}"` };
  }
  return { variable: found };
}

function sameValueFrom(a?: EnvVarEntry['valueFrom'], b?: EnvVarEntry['valueFrom']): boolean {
  if (a?.secretKeyRef && b?.secretKeyRef) {
    return a.secretKeyRef.name === b.secretKeyRef.name && a.secretKeyRef.key === b.secretKeyRef.key;
  }
  if (a?.configMapKeyRef && b?.configMapKeyRef) {
    return a.configMapKeyRef.name === b.configMapKeyRef.name && a.configMapKeyRef.key === b.configMapKeyRef.key;
  }
  return false;
}

function sanitizeEnvVarName(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/^([0-9])/, '_$1');
  return cleaned || 'REF_VALUE';
}

// resolveEnvList resolves Railway-style `${{Service.VAR}}` references and `secret:name[/key]`
// shorthand in a KubeVela env list:
// - Single exact references become native `valueFrom.secretKeyRef` (for secrets) or plain `value`.
// - Compound interpolated strings (e.g. `redis://default:${{Redis.REDIS_PASSWORD}}@${{Redis.REDIS_HOST}}:6379`)
//   substitute plain values inline and hoist any secret ref to a preceding `secretKeyRef` env var
//   referenced via Kubernetes-native `$(VAR)` expansion so zero plaintext secrets ever exist.
export function resolveEnvList(envList: any[] | undefined, catalog: EnvRefCatalog): ResolveEnvListResult {
  const input = Array.isArray(envList) ? envList : [];
  const out: EnvVarEntry[] = [];
  const items: ResolvedEnvItemMeta[] = [];
  const unresolved: UnresolvedEnvRef[] = [];
  const referencedSet = new Set<string>();
  let resolvedCount = 0;

  // Track already-emitted env vars in `out` so compound `$(VAR)` can reuse existing secretKeyRefs.
  const findExistingRefEnvName = (target: EnvVarEntry['valueFrom']): string | undefined => {
    for (const existing of out) {
      if (sameValueFrom(existing.valueFrom, target)) {
        return existing.name;
      }
    }
    return undefined;
  };

  const hasNameInOut = (name: string): boolean => out.some((e) => e.name === name);
  const reserveHelperName = (preferred: string): string => {
    const base = sanitizeEnvVarName(preferred);
    if (!hasNameInOut(base)) {
      return base;
    }
    for (let i = 2; i <= 50; i++) {
      const candidate = `${base}_${i}`;
      if (!hasNameInOut(candidate)) {
        return candidate;
      }
    }
    return `${base}_REF`;
  };

  for (const rawItem of input) {
    if (!rawItem || typeof rawItem !== 'object' || typeof rawItem.name !== 'string' || !rawItem.name.trim()) {
      continue;
    }
    const envName = rawItem.name.trim();

    // Non-string / already valueFrom entry -> pass through unchanged
    if (typeof rawItem.value !== 'string' || !hasEnvReferenceSyntax(rawItem.value)) {
      const cloned: EnvVarEntry = { ...rawItem, name: envName };
      out.push(cloned);
      items.push({
        name: envName,
        originalValue: typeof rawItem.value === 'string' ? rawItem.value : undefined,
        entry: cloned,
        resolvedFromRefs: [],
        hoistedHelpers: [],
        hasSecretRef: Boolean(cloned.valueFrom?.secretKeyRef),
        hasK8sInterpolation: false,
        hasUrlCredentialWarning: false,
      });
      continue;
    }

    const rawValue = rawItem.value;

    // Case 0: Concise `secret:<secretName>[/<key>]` or `secretKeyRef:<secretName>[/<key>]` shorthand
    const shorthandMatch = SECRET_SHORTHAND_RE.exec(rawValue);
    if (shorthandMatch) {
      const secName = shorthandMatch[1];
      const keyName = shorthandMatch[2] || envName;
      if (!K8S_SECRET_KEY_RE.test(keyName)) {
        unresolved.push({ envName, raw: rawValue.trim(), reason: `Invalid Secret key "${keyName}"` });
        const kept: EnvVarEntry = { name: envName, value: rawValue };
        out.push(kept);
        items.push({
          name: envName,
          originalValue: rawValue,
          entry: kept,
          resolvedFromRefs: [],
          hoistedHelpers: [],
          hasSecretRef: false,
          hasK8sInterpolation: false,
          hasUrlCredentialWarning: false,
        });
        continue;
      }
      resolvedCount++;
      const resolvedEntry: EnvVarEntry = {
        name: envName,
        valueFrom: {
          secretKeyRef: {
            name: secName,
            key: keyName,
          },
        },
      };
      out.push(resolvedEntry);
      items.push({
        name: envName,
        originalValue: rawValue,
        entry: resolvedEntry,
        resolvedFromRefs: [`\${{Secret.${secName}.${keyName}}}`],
        hoistedHelpers: [],
        hasSecretRef: true,
        hasK8sInterpolation: false,
        hasUrlCredentialWarning: false,
      });
      continue;
    }

    const singleMatch = ENV_REF_SINGLE_RE.exec(rawValue);

    // Case 1: Whole value is a single `${{...}}` reference
    if (singleMatch) {
      const expr = singleMatch[1];
      const { variable, reason } = lookupRefVariable(expr, catalog, envName);
      if (!variable) {
        unresolved.push({ envName, raw: rawValue.trim(), reason: reason || 'Unresolved reference' });
        const kept: EnvVarEntry = { name: envName, value: rawValue };
        out.push(kept);
        items.push({
          name: envName,
          originalValue: rawValue,
          entry: kept,
          resolvedFromRefs: [],
          hoistedHelpers: [],
          hasSecretRef: false,
          hasK8sInterpolation: false,
          hasUrlCredentialWarning: false,
        });
        continue;
      }

      if (variable.componentName) {
        referencedSet.add(variable.componentName);
      }
      resolvedCount++;

      const resolvedEntry: EnvVarEntry = variable.entry.valueFrom
        ? { name: envName, valueFrom: JSON.parse(JSON.stringify(variable.entry.valueFrom)) }
        : { name: envName, value: variable.entry.value ?? '' };

      out.push(resolvedEntry);
      items.push({
        name: envName,
        originalValue: rawValue,
        entry: resolvedEntry,
        resolvedFromRefs: [variable.token],
        hoistedHelpers: [],
        hasSecretRef: Boolean(resolvedEntry.valueFrom?.secretKeyRef),
        hasK8sInterpolation: false,
        hasUrlCredentialWarning: false,
      });
      continue;
    }

    // Case 2: Compound string with one or more `${{...}}` tokens
    let nextValue = '';
    let lastIndex = 0;
    let hasError = false;
    let usedK8sInterp = false;
    const resolvedTokens: string[] = [];
    const hoistedHelpers: string[] = [];
    const pendingHelpers: EnvVarEntry[] = [];

    ENV_REF_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ENV_REF_RE.exec(rawValue)) !== null) {
      nextValue += rawValue.slice(lastIndex, match.index);
      lastIndex = match.index + match[0].length;

      const expr = match[1];
      const { variable, reason } = lookupRefVariable(expr, catalog);
      if (!variable) {
        hasError = true;
        unresolved.push({ envName, raw: match[0], reason: reason || 'Unresolved reference' });
        nextValue += match[0];
        continue;
      }

      if (variable.componentName) {
        referencedSet.add(variable.componentName);
      }
      resolvedTokens.push(variable.token);

      if (variable.entry.valueFrom) {
        // Reuse an existing earlier env var pointing to the same Secret/ConfigMap key, or hoist one.
        let helperName =
          findExistingRefEnvName(variable.entry.valueFrom) ||
          pendingHelpers.find((h) => sameValueFrom(h.valueFrom, variable.entry.valueFrom))?.name;
        if (!helperName) {
          helperName = reserveHelperName(variable.key);
          pendingHelpers.push({
            name: helperName,
            valueFrom: JSON.parse(JSON.stringify(variable.entry.valueFrom)),
          });
          hoistedHelpers.push(helperName);
        }
        nextValue += `$(${helperName})`;
        usedK8sInterp = true;
      } else {
        nextValue += variable.entry.value ?? '';
      }
    }
    nextValue += rawValue.slice(lastIndex);

    if (!hasError && resolvedTokens.length > 0) {
      resolvedCount++;
    }

    // Emit hoisted secretKeyRef helpers BEFORE the interpolated env var (Kubernetes requires earlier definition!)
    for (const helper of pendingHelpers) {
      out.push(helper);
    }

    const finalEntry: EnvVarEntry = { name: envName, value: nextValue };
    out.push(finalEntry);
    items.push({
      name: envName,
      originalValue: rawValue,
      entry: finalEntry,
      resolvedFromRefs: resolvedTokens,
      hoistedHelpers,
      hasSecretRef: hoistedHelpers.length > 0 || usedK8sInterp,
      hasK8sInterpolation: usedK8sInterp,
      hasUrlCredentialWarning: usedK8sInterp && URL_CREDENTIAL_RE.test(nextValue),
    });
  }

  return {
    env: out,
    items,
    resolvedCount,
    referencedComponents: Array.from(referencedSet),
    unresolved,
  };
}

// resolveDotEnvWithRefs parses Railway-style `.env` text and resolves `${{...}}` references.
export function resolveDotEnvWithRefs(dotEnvText: string, catalog: EnvRefCatalog): ResolveEnvListResult {
  const parsed = parseDotEnvWithMeta(dotEnvText);
  const rawList = parsed.map((entry) => ({ name: entry.key, value: entry.value }));
  return resolveEnvList(rawList, catalog);
}

const K8S_ENV_VAR_REF_RE = /\$\(([A-Za-z_][A-Za-z0-9_.-]*)\)/g;

// ensureEnvDependencyOrder moves any env var referenced via Kubernetes `$(VAR)` ahead of
// the first entry that references it, because Kubernetes only expands earlier env entries.
function ensureEnvDependencyOrder(entries: EnvVarEntry[]): EnvVarEntry[] {
  const result = [...entries];
  let changed = true;
  let guard = 0;
  while (changed && guard < result.length * 2) {
    changed = false;
    guard++;
    for (let i = 0; i < result.length; i++) {
      const val = result[i]?.value;
      if (typeof val !== 'string' || !val.includes('$(')) {
        continue;
      }
      K8S_ENV_VAR_REF_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = K8S_ENV_VAR_REF_RE.exec(val)) !== null) {
        const depName = m[1];
        const depIdx = result.findIndex((e) => e && e.name === depName);
        if (depIdx > i) {
          const [depItem] = result.splice(depIdx, 1);
          result.splice(i, 0, depItem);
          changed = true;
          break;
        }
      }
      if (changed) {
        break;
      }
    }
  }
  return result;
}

// mergeResolvedEnvVars merges newly resolved env entries into an existing env list.
// When overwrite=true, existing entries with the same name are replaced cleanly while keeping
// any hoisted secretKeyRef dependencies ahead of entries that use `$(VAR)`.
export function mergeResolvedEnvVars(
  existing: any[] | undefined,
  additions: EnvVarEntry[],
  overwrite = false
): { merged: EnvVarEntry[]; addedCount: number; updatedCount: number } {
  const base: EnvVarEntry[] = Array.isArray(existing) ? existing.map((item) => ({ ...item })) : [];
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of additions) {
    if (!item.name) {
      continue;
    }
    const existingIdx = base.findIndex((e) => e && e.name === item.name);
    if (existingIdx >= 0) {
      if (overwrite) {
        base[existingIdx] = item;
        updatedCount++;
      }
      continue;
    }
    base.push(item);
    addedCount++;
  }

  return { merged: ensureEnvDependencyOrder(base), addedCount, updatedCount };
}
