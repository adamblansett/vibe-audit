import fs from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  "dist",
  "build",
  "out",
  "coverage",
  ".turbo",
  ".vercel",
  "__pycache__",
  ".venv",
  "venv",
  "fixtures",
  "__fixtures__",
]);

const SKIP_FILENAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
]);

const SOURCE_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".sql",
  ".json",
  ".py",
  ".yml",
  ".yaml",
]);

const MAX_FILE_BYTES = 512 * 1024;
const PILLAR_PENALTY = { CRITICAL: 25, HIGH: 12, MEDIUM: 5 };

export const FIX_RECIPES = {
  "SUPA-001": {
    title: "Enable Row-Level Security on every Supabase table",
    fix: "Run `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;` immediately after `CREATE TABLE`, then add explicit `SELECT`/`INSERT`/`UPDATE`/`DELETE` policies scoped to `auth.uid()`.",
    reference: "https://adamblansett.com/blog/supabase-rls-mistakes-in-lovable-apps/",
  },
  "SUPA-002": {
    title: "Replace permissive USING (true) / WITH CHECK (true) RLS policies",
    fix: "Scope policies to tenant membership or row ownership (`auth.uid() = user_id` or `EXISTS (SELECT 1 FROM organization_members m WHERE m.org_id = table.org_id AND m.user_id = auth.uid())`).",
    reference: "https://adamblansett.com/blog/supabase-rls-mistakes-in-lovable-apps/",
  },
  "SUPA-003": {
    title: "Add WITH CHECK clauses to INSERT and UPDATE RLS policies",
    fix: "Every `FOR INSERT` policy needs `WITH CHECK (...)` and every `FOR UPDATE` policy needs both `USING (...)` and `WITH CHECK (...)` so users cannot reassign rows to another org.",
    reference: "https://adamblansett.com/blog/supabase-rls-mistakes-in-lovable-apps/",
  },
  "SUPA-004": {
    title: "Remove SUPABASE_SERVICE_ROLE_KEY from client-exposed code",
    fix: "Never reference `SUPABASE_SERVICE_ROLE_KEY` under `NEXT_PUBLIC_`, `VITE_`, `EXPO_PUBLIC_`, or browser files (`'use client'`). Move admin queries to server-only route handlers.",
    reference: "https://adamblansett.com/blog/supabase-rls-mistakes-in-lovable-apps/",
  },
  "SEC-001": {
    title: "Rotate and extract hardcoded API keys and cloud credentials",
    fix: "Revoke the leaked key immediately, move secrets to server environment variables, and purge git history if already pushed.",
    reference: "https://adamblansett.com/audit/",
  },
  "SEC-002": {
    title: "Remove committed .env files containing real values",
    fix: "Add `.env` and `.env*.local` to `.gitignore`, untrack with `git rm --cached .env`, rotate exposed values, and keep only placeholder keys in `.env.example`.",
    reference: "https://adamblansett.com/audit/",
  },
  "SEC-003": {
    title: "Restrict CORS origin when credentials are enabled",
    fix: "Replace wildcard Access-Control-Allow-Origin `*` with an explicit allowlist of trusted origins when credentials mode is enabled.",
    reference: "https://adamblansett.com/audit/",
  },
  "SEC-004": {
    title: "Sanitize HTML passed to dangerouslySetInnerHTML",
    fix: "Sanitize untrusted strings with DOMPurify (`DOMPurify.sanitize(html)`) or render structured React components instead.",
    reference: "https://adamblansett.com/audit/",
  },
  "SEC-005": {
    title: "Eliminate shell string interpolation in child_process exec",
    fix: "Replace `exec(\`...${input}...\`)` with `execFile(cmd, [arg1, arg2])` or `spawn` with an argument array.",
    reference: "https://adamblansett.com/audit/",
  },
  "SEC-006": {
    title: "Validate outbound fetch() URLs against an explicit host allowlist (SSRF)",
    fix: "Parse user-supplied URLs with `new URL(...)`, reject private/loopback/link-local hosts, and enforce an explicit HTTPS hostname allowlist before calling `fetch()`.",
    reference: "https://adamblansett.com/audit/",
  },
  "AUTH-001": {
    title: "Enforce authentication and authorization in mutating Route Handlers",
    fix: "Call your session/auth verifier (`getServerSession`, `auth()`, `supabase.auth.getUser()`, or verified HMAC/API key check) at the top of every `POST`/`PUT`/`PATCH`/`DELETE` handler and return `401`/`403` before mutating state.",
    reference: "https://adamblansett.com/rescue/",
  },
  "PAY-001": {
    title: "Verify Stripe webhook HMAC signatures on raw request bytes",
    fix: "Read raw text/buffer (`await req.text()` / `express.raw`) and call `stripe.webhooks.constructEvent(rawBody, sig, webhookSecret)` + deduplicate `event.id`.",
    reference: "https://adamblansett.com/rescue/",
  },
  "PAY-002": {
    title: "Never unlock paid entitlements solely from checkout redirect handlers",
    fix: "Wait for verified `checkout.session.completed` / `invoice.paid` webhooks (or verify session settlement idempotently server-side before mutating DB plan state).",
    reference: "https://adamblansett.com/rescue/",
  },
  "REL-001": {
    title: "Stop silently swallowing errors in empty catch blocks",
    fix: "Log contextual errors (with PII redacted) or return explicit failure states instead of empty error-swallowing catch blocks.",
    reference: "https://adamblansett.com/audit/",
  },
  "REL-002": {
    title: "Add explicit timeouts to backend fetch() calls",
    fix: "Pass `signal: AbortSignal.timeout(15_000)` or a custom `AbortController` to every server-side `fetch()` call.",
    reference: "https://adamblansett.com/audit/",
  },
  "OPS-001": {
    title: "Remove ignoreBuildErrors and ignoreDuringBuilds from next.config",
    fix: "Delete `typescript: { ignoreBuildErrors: true }` and `eslint: { ignoreDuringBuilds: true }` so broken types never deploy to production.",
    reference: "https://adamblansett.com/blog/how-much-does-it-cost-to-fix-a-lovable-cursor-or-bolt-mvp/",
  },
  "OPS-002": {
    title: "Enable strict mode in tsconfig.json",
    fix: 'Set `"strict": true` in `tsconfig.json` compilerOptions to catch null/undefined bugs before runtime.',
    reference: "https://adamblansett.com/rescue/",
  },
  "OPS-003": {
    title: "Add automated tests for critical auth, payment, and persistence flows",
    fix: "Add unit/integration test files (`*.test.ts` or `*.spec.ts`) covering auth boundaries, RLS/RBAC, and billing webhooks.",
    reference: "https://adamblansett.com/audit/",
  },
  "OPS-004": {
    title: "Add CI workflow enforcing typecheck, lint, test, and build",
    fix: "Add `.github/workflows/ci.yml` running `typecheck`, `lint`, `test`, and `build` on every pull request.",
    reference: "https://adamblansett.com/audit/",
  },
  "OPS-005": {
    title: "Document required runtime variables in .env.example",
    fix: "Commit a `.env.example` file listing every required environment variable key with empty/placeholder values.",
    reference: "https://adamblansett.com/audit/",
  },
};

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function isTestFile(relPath) {
  return /(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|test_[^/]+\.py$/i.test(
    relPath
  );
}

function getLineNumber(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function makeFinding(ruleId, severity, pillar, filePath, line, message, evidence = "") {
  const recipe = FIX_RECIPES[ruleId];
  return {
    ruleId,
    severity,
    pillar,
    filePath,
    line,
    message,
    evidence: evidence.trim().slice(0, 140),
    fix: recipe?.fix || "",
  };
}

function collectFiles(rootDir) {
  const files = [];
  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
        continue;
      }
      if (!entry.isFile() || SKIP_FILENAMES.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = toPosix(path.relative(rootDir, fullPath));
      const ext = path.extname(entry.name).toLowerCase();
      if (SOURCE_EXTENSIONS.has(ext) || entry.name.startsWith(".env") || entry.name === ".gitignore") {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size <= MAX_FILE_BYTES) {
            files.push({ fullPath, relPath, ext, name: entry.name });
          }
        } catch {
          // Ignore unreadable file
        }
      }
    }
  }
  walk(rootDir);
  return files;
}

export function auditSupabaseSqlText(sqlText, filePath = "schema.sql") {
  const findings = [];
  const enableMatches = [...sqlText.matchAll(/ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?([`"a-zA-Z0-9_.]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)];
  const rlsEnabledTables = new Set(enableMatches.map((m) => m[1].replace(/[`"]/g, "").toLowerCase()));

  const createTableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"a-zA-Z0-9_.]+)\s*\(/gi;
  let m;
  while ((m = createTableRegex.exec(sqlText)) !== null) {
    const rawName = m[1].replace(/[`"]/g, "").toLowerCase();
    const shortName = rawName.includes(".") ? rawName.split(".").pop() : rawName;
    const hasRls =
      rlsEnabledTables.has(rawName) ||
      rlsEnabledTables.has(`public.${shortName}`) ||
      rlsEnabledTables.has(shortName);
    if (!hasRls) {
      findings.push(
        makeFinding(
          "SUPA-001",
          "CRITICAL",
          "Database",
          filePath,
          getLineNumber(sqlText, m.index),
          `Table '${m[1]}' created without ENABLE ROW LEVEL SECURITY.`,
          m[0]
        )
      );
    }
  }

  const permissiveRegex = /CREATE\s+POLICY\s+[^;]*?(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/gi;
  while ((m = permissiveRegex.exec(sqlText)) !== null) {
    findings.push(
      makeFinding(
        "SUPA-002",
        "CRITICAL",
        "Database",
        filePath,
        getLineNumber(sqlText, m.index),
        "Permissive RLS policy allows unrestricted access via `(true)`.",
        m[0].replace(/\s+/g, " ")
      )
    );
  }

  const policyRegex = /CREATE\s+POLICY\s+["'`]?([^"'`\s]+)["'`]?\s+ON\s+([a-zA-Z0-9_.]+)\s+FOR\s+(INSERT|UPDATE|ALL)([\s\S]*?);/gi;
  while ((m = policyRegex.exec(sqlText)) !== null) {
    const op = m[3].toUpperCase();
    const body = m[4];
    if (!/WITH\s+CHECK\s*\(/i.test(body)) {
      findings.push(
        makeFinding(
          "SUPA-003",
          "HIGH",
          "Database",
          filePath,
          getLineNumber(sqlText, m.index),
          `Policy '${m[1]}' on '${m[2]}' (${op}) omits a WITH CHECK clause.`,
          m[0].slice(0, 110).replace(/\s+/g, " ")
        )
      );
    }
  }

  return findings;
}

function scanSourceContent(relPath, content) {
  const findings = [];
  const isClientFile =
    /^src\/(app|pages|components)\//.test(relPath) && !/\/api\//.test(relPath) ||
    /["']use client["']/.test(content.slice(0, 300));
  const isServerCode =
    /\/api\/|server|route\.[jt]s$|functions\/|backend\//i.test(relPath) && !isClientFile;

  // SUPA-004: service role in client code or NEXT_PUBLIC_/VITE_
  const serviceRoleClientRegex =
    /(?:NEXT_PUBLIC_|VITE_|EXPO_PUBLIC_)[A-Z0-9_]*SERVICE_ROLE[A-Z0-9_]*|supabase\.createClient\([^)]*service_role/gi;
  let m;
  while ((m = serviceRoleClientRegex.exec(content)) !== null) {
    findings.push(
      makeFinding(
        "SUPA-004",
        "CRITICAL",
        "Security",
        relPath,
        getLineNumber(content, m.index),
        "Supabase service_role key referenced in client-exposed variable or bundle.",
        m[0]
      )
    );
  }
  if (isClientFile && /SUPABASE_SERVICE_ROLE_KEY/.test(content)) {
    const idx = content.indexOf("SUPABASE_SERVICE_ROLE_KEY");
    findings.push(
      makeFinding(
        "SUPA-004",
        "CRITICAL",
        "Security",
        relPath,
        getLineNumber(content, idx),
        "SUPABASE_SERVICE_ROLE_KEY referenced inside client-side module.",
        "SUPABASE_SERVICE_ROLE_KEY"
      )
    );
  }

  // SEC-001: live secret prefixes (skip obvious test/placeholder tokens)
  const secretRegex = /\b(sk_live_[0-9a-zA-Z]{16,}|sk-ant-api03-[0-9a-zA-Z_-]{20,}|sk-proj-[0-9a-zA-Z_-]{20,}|ghp_[0-9a-zA-Z]{24,}|AKIA[0-9A-Z]{16})\b/g;
  while ((m = secretRegex.exec(content)) !== null) {
    const token = m[1];
    if (/example|dummy|placeholder|your_|xxxx|12345/i.test(token)) continue;
    findings.push(
      makeFinding(
        "SEC-001",
        "CRITICAL",
        "Security",
        relPath,
        getLineNumber(content, m.index),
        "Possible hardcoded live credential detected in source file.",
        `${token.slice(0, 10)}...`
      )
    );
  }

  // SEC-003: CORS wildcard paired with credentials: true
  if (
    (/origin\s*:\s*["'`]\*["'`]/.test(content) ||
      /Access-Control-Allow-Origin["']?\s*,\s*["'`]\*["'`]/.test(content)) &&
    /credentials\s*:\s*true|Access-Control-Allow-Credentials["']?\s*,\s*["'`]true["'`]/i.test(content)
  ) {
    const idx = content.search(/origin\s*:|Access-Control-Allow-Origin/);
    findings.push(
      makeFinding(
        "SEC-003",
        "HIGH",
        "Security",
        relPath,
        getLineNumber(content, Math.max(0, idx)),
        "Wildcard CORS (`*`) combined with `credentials: true`.",
        "CORS wildcard + credentials"
      )
    );
  }

  // SEC-004: dangerouslySetInnerHTML without DOMPurify/sanitize
  const dangerousHtmlRegex = /dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:/g;
  while ((m = dangerousHtmlRegex.exec(content)) !== null) {
    if (!/DOMPurify|sanitizeHtml|sanitize\(/i.test(content)) {
      findings.push(
        makeFinding(
          "SEC-004",
          "HIGH",
          "Security",
          relPath,
          getLineNumber(content, m.index),
          "`dangerouslySetInnerHTML` used without visible sanitization.",
          m[0]
        )
      );
    }
  }

  // SEC-005: exec/execSync with template interpolation
  const execRegex = /\b(?:exec|execSync)\s*\(\s*`[^`]*\$\{[^}]+\}[^`]*`/g;
  while ((m = execRegex.exec(content)) !== null) {
    findings.push(
      makeFinding(
        "SEC-005",
        "CRITICAL",
        "Security",
        relPath,
        getLineNumber(content, m.index),
        "Command injection risk: template-interpolated shell `exec()` call.",
        m[0]
      )
    );
  }

  // SEC-006: server-side fetch() using unvalidated request/user URL
  if (isServerCode) {
    const ssrfRegex =
      /\bfetch\s*\(\s*(?:`[^`]*\$\{[^}]*(?:url|target|endpoint|href|redirect|callback|req\.|body\.|params\.|searchParams)[^}]*\}[^`]*`|(?:url|targetUrl|endpointUrl|req\.[^\s,)]+|body\.[^\s,)]+|params\.[^\s,)]+))/gi;
    while ((m = ssrfRegex.exec(content)) !== null) {
      if (!/ALLOWED_HOSTS|allowlist|isAllowedUrl|assertSafeUrl/i.test(content)) {
        findings.push(
          makeFinding(
            "SEC-006",
            "HIGH",
            "Security",
            relPath,
            getLineNumber(content, m.index),
            "Potential SSRF: server-side `fetch()` passes request-derived URL without host allowlist validation.",
            m[0].slice(0, 80)
          )
        );
      }
    }
  }

  // AUTH-001: mutating Next.js App Router route handler missing auth/session/webhook verification
  if (
    /(?:^|\/)app\/api\/.+\/route\.[jt]sx?$/i.test(relPath) &&
    !/\/(?:health|ready|live|auth|login|signup|register)\//i.test(relPath) &&
    /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(content) &&
    !/constructEvent|getServerSession|supabase\.auth\.getUser|\bauth\s*\(|verifySession|requireAuth|authenticate|x-api-key|authorization|cookies\s*\(|getSession/i.test(
      content
    )
  ) {
    const idx = content.search(/export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/);
    findings.push(
      makeFinding(
        "AUTH-001",
        "HIGH",
        "Security",
        relPath,
        getLineNumber(content, Math.max(0, idx)),
        "Mutating Next.js Route Handler has no visible session, auth, or webhook signature check.",
        "Missing auth guard in mutating route handler"
      )
    );
  }

  // PAY-001: Stripe webhook handler missing constructEvent
  if (
    (/stripe/i.test(content) || /stripe/i.test(relPath)) &&
    /(checkout\.session\.completed|customer\.subscription\.|invoice\.paid|stripe-signature)/i.test(content) &&
    !/constructEvent(?:Async)?\s*\(/.test(content)
  ) {
    const idx = content.search(/stripe-signature|checkout\.session\.completed|customer\.subscription\.|invoice\.paid/i);
    findings.push(
      makeFinding(
        "PAY-001",
        "CRITICAL",
        "Payments",
        relPath,
        getLineNumber(content, Math.max(0, idx)),
        "Stripe webhook logic detected without `stripe.webhooks.constructEvent()` signature verification.",
        "Missing Stripe constructEvent verification"
      )
    );
  }

  // PAY-002: checkout success page/handler mutating paid state directly on GET
  if (
    /success/i.test(relPath) &&
    /session_id/.test(content) &&
    /\.(update|upsert|insert)\s*\(/.test(content) &&
    !/constructEvent/.test(content)
  ) {
    const idx = content.indexOf("session_id");
    findings.push(
      makeFinding(
        "PAY-002",
        "HIGH",
        "Payments",
        relPath,
        getLineNumber(content, Math.max(0, idx)),
        "Success redirect handler appears to mutate database entitlements outside verified webhooks.",
        "Checkout success redirect DB write"
      )
    );
  }

  // REL-001: empty catch blocks (match real syntax, ignore strings/backticks)
  const emptyCatchRegex = /(?:^|[\s})])catch\s*(?:\([^)]*\))?\s*\{\s*\}/gm;
  while ((m = emptyCatchRegex.exec(content)) !== null) {
    findings.push(
      makeFinding(
        "REL-001",
        "MEDIUM",
        "Reliability",
        relPath,
        getLineNumber(content, m.index),
        "Empty catch block silently swallows runtime errors.",
        m[0]
      )
    );
  }

  // REL-002: server-side fetch without AbortController/signal
  if (isServerCode) {
    const fetchRegex = /\bfetch\s*\(/g;
    while ((m = fetchRegex.exec(content)) !== null) {
      const windowSlice = content.slice(m.index, m.index + 320);
      if (!/signal|AbortController|AbortSignal\.timeout/i.test(windowSlice) && !/AbortSignal\.timeout|new AbortController/.test(content)) {
        findings.push(
          makeFinding(
            "REL-002",
            "MEDIUM",
            "Reliability",
            relPath,
            getLineNumber(content, m.index),
            "Server-side `fetch()` without explicit timeout or AbortSignal.",
            windowSlice.split("\n")[0]
          )
        );
      }
    }
  }

  // OPS-001: Next.js ignoreBuildErrors / ignoreDuringBuilds
  if (/next\.config\./i.test(relPath)) {
    const ignoreRegex = /(ignoreBuildErrors|ignoreDuringBuilds)\s*:\s*true/g;
    while ((m = ignoreRegex.exec(content)) !== null) {
      findings.push(
        makeFinding(
          "OPS-001",
          "HIGH",
          "Ops",
          relPath,
          getLineNumber(content, m.index),
          `Next.js config enables \`${m[1]}: true\`, masking broken builds.`,
          m[0]
        )
      );
    }
  }

  return findings;
}

function computeScores(findings) {
  const pillarTotals = {
    Security: 100,
    Database: 100,
    Payments: 100,
    Reliability: 100,
    Ops: 100,
  };
  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0 };

  for (const f of findings) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
    const penalty = PILLAR_PENALTY[f.severity] || 4;
    if (f.pillar in pillarTotals) {
      pillarTotals[f.pillar] = Math.max(0, pillarTotals[f.pillar] - penalty);
    }
  }

  let score = Math.round(
    pillarTotals.Security * 0.3 +
      pillarTotals.Database * 0.25 +
      pillarTotals.Payments * 0.15 +
      pillarTotals.Reliability * 0.15 +
      pillarTotals.Ops * 0.15
  );
  if (counts.CRITICAL > 0) {
    score = Math.min(score, Math.max(15, 64 - (counts.CRITICAL - 1) * 7));
  }

  const grade =
    score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 55 ? "D" : "F";
  const riskTier =
    counts.CRITICAL > 0 || score < 65
      ? "HIGH RISK — HOLD DEPLOY"
      : counts.HIGH > 0 || score < 85
        ? "NEEDS HARDENING"
        : "PRODUCTION-READY";

  return { score, grade, riskTier, pillarScores: pillarTotals, counts };
}

export function scanRepository(targetDir = ".") {
  const rootDir = path.resolve(targetDir);
  if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
    throw new Error(`Target directory does not exist: ${rootDir}`);
  }

  const files = collectFiles(rootDir);
  const findings = [];
  let hasTests = false;
  let hasCi = false;
  let hasEnvExample = false;
  let usesEnvVars = false;
  let gitignoreContent = "";

  for (const f of files) {
    if (f.relPath === ".gitignore") {
      gitignoreContent = fs.readFileSync(f.fullPath, "utf8");
    }
    if (isTestFile(f.relPath)) hasTests = true;
    if (/^\.github\/workflows\/.+\.ya?ml$/i.test(f.relPath)) hasCi = true;
    if (/^\.env\.example$/i.test(f.name) || /^\.env\.template$/i.test(f.name)) {
      hasEnvExample = true;
    }
  }

  for (const f of files) {
    if (f.name.startsWith(".env") && !/example|template|sample/i.test(f.name)) {
      const envText = fs.readFileSync(f.fullPath, "utf8");
      const hasSecretValue = /(?:KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL)\s*=\s*[^\s#]{10,}/i.test(envText);
      const isIgnored = /(^|\r?\n)\.env(\*|\..+)?(\r?\n|$)/.test(gitignoreContent);
      if (hasSecretValue && !isIgnored) {
        findings.push(
          makeFinding(
            "SEC-002",
            "CRITICAL",
            "Security",
            f.relPath,
            1,
            `Environment file '${f.relPath}' contains secret values without matching .gitignore rule.`,
            f.relPath
          )
        );
      }
      continue;
    }

    if (f.relPath === "tsconfig.json") {
      try {
        const tsconfigText = fs.readFileSync(f.fullPath, "utf8");
        if (!/"strict"\s*:\s*true/.test(tsconfigText)) {
          findings.push(
            makeFinding(
              "OPS-002",
              "MEDIUM",
              "Ops",
              f.relPath,
              1,
              '`tsconfig.json` does not set `"strict": true`.',
              '"strict": true missing'
            )
          );
        }
      } catch {
        // Ignore parse issue
      }
      continue;
    }

    if (isTestFile(f.relPath)) continue;

    const content = fs.readFileSync(f.fullPath, "utf8");
    if (/(?<![`"'A-Za-z0-9_])(?:process\.env|import\.meta\.env)\.[A-Z][A-Z0-9_]*/.test(content)) {
      usesEnvVars = true;
    }

    if (f.ext === ".sql") {
      findings.push(...auditSupabaseSqlText(content, f.relPath));
    } else if ([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"].includes(f.ext)) {
      findings.push(...scanSourceContent(f.relPath, content));
    }
  }

  if (!hasTests) {
    findings.push(
      makeFinding(
        "OPS-003",
        "HIGH",
        "Ops",
        "package.json",
        1,
        "No automated test files (`*.test.*` / `*.spec.*`) detected in repository.",
        "0 test files found"
      )
    );
  }
  if (!hasCi) {
    findings.push(
      makeFinding(
        "OPS-004",
        "MEDIUM",
        "Ops",
        ".github/workflows/",
        1,
        "No GitHub Actions CI workflow detected.",
        "Missing .github/workflows/*.yml"
      )
    );
  }
  if (usesEnvVars && !hasEnvExample) {
    findings.push(
      makeFinding(
        "OPS-005",
        "MEDIUM",
        "Ops",
        ".env.example",
        1,
        "Repository reads environment variables without documenting keys in `.env.example`.",
        "Missing .env.example"
      )
    );
  }

  const severityOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  findings.sort(
    (a, b) =>
      severityOrder[a.severity] - severityOrder[b.severity] ||
      a.filePath.localeCompare(b.filePath) ||
      a.line - b.line
  );

  const scoring = computeScores(findings);
  return {
    tool: "vibe-audit",
    version: "1.1.0",
    directory: rootDir,
    filesScanned: files.length,
    ...scoring,
    findings,
    nextSteps: {
      appRescueEstimator: "https://adamblansett.com/tools/app-rescue-estimator/",
      codebaseAudit: "https://adamblansett.com/audit/",
    },
  };
}
