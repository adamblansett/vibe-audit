![vibe-audit banner](assets/banner.png)

# vibe-audit

[![npm version](https://img.shields.io/npm/v/@adamblansett/vibe-audit.svg)](https://www.npmjs.com/package/@adamblansett/vibe-audit)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-active-brightgreen)](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.adamblansett/vibe-audit)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Zero-dependency CLI and MCP server that audits Next.js, Vite, Supabase, and Stripe repos for RLS leaks, exposed secrets, unverified webhooks, SSRF/auth gaps, and production blockers in `< 2` seconds.**

Built for **Lovable**, **Cursor**, **Bolt.new**, **Replit**, and **v0** codebases before you launch or connect real customer billing.

> **Important Security Audit Disclaimer (Not a Security or Compliance Certification):**
> `vibe-audit` is an automated static-analysis CLI and MCP server provided **"as is"**, without warranty of any kind, under the MIT License. Scans for RLS leaks, secrets, and webhook checks **do not guarantee complete vulnerability detection, regulatory compliance, or production readiness**; independently validate findings and fixes before production deployment.
> **AI & Automated Output Notice:** AI models and automated tools can make mistakes—outputs may be inaccurate, incomplete, outdated, or hallucinated and do not constitute financial, investment, accounting, tax, legal, or other professional advice. Always verify results independently with a qualified professional before acting or relying on them.
> **No Liability (Use at Your Own Risk):** Neither the author nor any contributors shall be held liable for any direct, indirect, incidental, consequential, financial, or other damages, losses, penalties, or decisions arising from the use of or reliance on this software or its outputs.

---

## Run in 3 Seconds (Zero Install, Zero API Keys)

```bash
npx github:adamblansett/vibe-audit
```

Or audit a specific directory in JSON / Markdown:

```bash
npx github:adamblansett/vibe-audit ./my-app --markdown
npx github:adamblansett/vibe-audit ./my-app --json --fail-on high
```

### Example Terminal Scorecard

```text
vibe-audit v1.0.0 • 42 files scanned
Score: 54/100 (F) — HIGH RISK — HOLD DEPLOY
Findings: 3 critical, 2 high, 2 medium

[CRITICAL] SUPA-001 supabase/migrations/001_init.sql:4
  Table 'public.invoices' created without ENABLE ROW LEVEL SECURITY.
  Fix: Run `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;` immediately after `CREATE TABLE`...

[CRITICAL] SUPA-004 src/lib/supabase.ts:3
  Supabase service_role key referenced in client-exposed variable or bundle.
  Fix: Never reference `SUPABASE_SERVICE_ROLE_KEY` under `NEXT_PUBLIC_`, `VITE_`, or browser files...

[CRITICAL] PAY-001 src/app/api/stripe/webhook/route.ts:8
  Stripe webhook logic detected without `stripe.webhooks.constructEvent()` signature verification.
```

---

## Use as an MCP Server Inside Claude Code, Cursor, or Codex

Zero runtime dependencies means your coding agent starts it cleanly over `stdio`:

```json
{
  "mcpServers": {
    "vibe-audit": {
      "command": "npx",
      "args": ["-y", "--package=github:adamblansett/vibe-audit", "vibe-audit-mcp"]
    }
  }
}
```

### Exposed MCP Tools

| Tool | Description |
| :--- | :--- |
| **`audit_repository`** | Scans a local directory across all 18 production checks and returns a weighted scorecard (`0–100`), exact `filePath:line` evidence, and copy-paste fixes |
| **`audit_supabase_sql`** | Checks raw SQL schemas/migrations for missing `ENABLE ROW LEVEL SECURITY`, `USING (true)` policies, and missing `WITH CHECK` clauses |
| **`get_fix_recipe`** | Returns exact step-by-step remediation guidance for any rule ID (`SUPA-001`..`OPS-005`) |

---

## Checks (20 Deterministic Rules)

| Category | Rule IDs | What It Catches |
| :--- | :--- | :--- |
| **Supabase & Postgres** | `SUPA-001` – `SUPA-004` | Tables without `ENABLE ROW LEVEL SECURITY`, `USING (true)` policies, `INSERT`/`UPDATE` missing `WITH CHECK`, client-exposed `SERVICE_ROLE_KEY` |
| **Security & Auth** | `SEC-001` – `SEC-006`, `AUTH-001` | Live API keys, uncommitted `.env` secrets, CORS `*` + `credentials: true`, unsanitized `dangerouslySetInnerHTML`, interpolated `exec()`, server `fetch()` SSRF, unauthenticated mutating Route Handlers |
| **Stripe & Payments** | `PAY-001` – `PAY-002` | Webhooks missing `stripe.webhooks.constructEvent()`, `/success` redirect DB writes without webhook verification |
| **Reliability & Ops** | `REL-001` – `OPS-005` | Empty `catch {}` blocks, backend `fetch()` missing timeouts, Next.js `ignoreBuildErrors: true`, missing `strict: true`, missing tests/CI/`.env.example` |

---

## Companion Tools & Production Rescue

- **Deep Static/Config CLI:** [`adamblansett/ai-app-production-auditor`](https://github.com/adamblansett/ai-app-production-auditor) — TypeScript AST & config auditor (`URL001`, `ENV001`, `CFG005` Docker/CORS, `AI001`–`AI003`) that pairs with `vibe-audit`'s fast zero-dep MCP + Supabase RLS / Stripe checks.
- **Agent Guardrail Skills:** [`adamblansett/production-skills`](https://github.com/adamblansett/production-skills) (`npx skills add adamblansett/production-skills`)
- **App Rescue Cost & Risk Estimator:** [adamblansett.com/tools/app-rescue-estimator](https://adamblansett.com/tools/app-rescue-estimator/)

## Need a Full 48-Hour Production Readiness Audit?

Pair `vibe-audit`'s automated static scan with an exhaustive, human-led architecture, database, auth, and payment stabilization review:

- **Self-Serve Audit Portal:** [https://audit.adamblansett.com/](https://audit.adamblansett.com/)
- **Fixed-Fee Architecture & Security Stabilization:** [48-Hour Codebase Audit](https://adamblansett.com/audit/) · [AI-Built App Rescue](https://adamblansett.com/rescue/)

MIT © 2026 [Adam Blansett](https://adamblansett.com)
