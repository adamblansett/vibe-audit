import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { auditSupabaseSqlText, scanRepository } from "../src/scanner.mjs";
import { formatMarkdown } from "../src/formatters.mjs";

function makeTempProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-audit-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, "utf8");
  }
  return dir;
}

test("detects Supabase RLS bugs, exposed service role, Stripe webhook issues, and Next config bypasses", () => {
  const dir = makeTempProject({
    "supabase/migrations/001.sql": `
      CREATE TABLE public.invoices (
        id uuid primary key,
        org_id uuid not null
      );
      CREATE TABLE public.profiles (
        id uuid primary key
      );
      ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "allow_all" ON public.profiles FOR SELECT USING (true);
      CREATE POLICY "insert_profile" ON public.profiles FOR INSERT ON public.profiles;
    `,
    "src/app/page.tsx": `
      "use client";
      const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;
      export default function Page() { return key; }
    `,
    "src/app/api/stripe/route.ts": `
      export async function POST(req) {
        const event = await req.json();
        if (event.type === "checkout.session.completed") {
          await fetch("https://example.com/hook");
        }
        try { doWork(); } catch (e) {}
        return Response.json({ ok: true });
      }
    `,
    "next.config.mjs": `export default { typescript: { ignoreBuildErrors: true } };`,
    "tsconfig.json": `{ "compilerOptions": { "strict": false } }`,
  });

  try {
    const report = scanRepository(dir);
    const rules = new Set(report.findings.map((f) => f.ruleId));
    assert.ok(rules.has("SUPA-001"), "expected SUPA-001 for invoices without RLS");
    assert.ok(rules.has("SUPA-002"), "expected SUPA-002 for USING (true)");
    assert.ok(rules.has("SUPA-004"), "expected SUPA-004 for client service_role");
    assert.ok(rules.has("PAY-001"), "expected PAY-001 for unverified Stripe webhook");
    assert.ok(rules.has("REL-001"), "expected REL-001 for empty catch");
    assert.ok(rules.has("REL-002"), "expected REL-002 for un-timeouted server fetch");
    assert.ok(rules.has("SEC-006") === false);
    assert.ok(rules.has("OPS-001"), "expected OPS-001 for ignoreBuildErrors");
    assert.ok(rules.has("OPS-002"), "expected OPS-002 for non-strict tsconfig");
    assert.ok(rules.has("OPS-003"), "expected OPS-003 for missing tests");
    assert.ok(rules.has("OPS-004"), "expected OPS-004 for missing CI");
    assert.ok(rules.has("OPS-005"), "expected OPS-005 for missing .env.example");
    assert.ok(report.score < 65, `expected low score, got ${report.score}`);

    const md = formatMarkdown(report);
    assert.ok(md.includes("SUPA-001") && md.includes("adamblansett.com"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("auditSupabaseSqlText flags missing WITH CHECK on INSERT/UPDATE policies", () => {
  const findings = auditSupabaseSqlText(`
    CREATE TABLE public.items (id uuid primary key);
    ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "insert_items" ON public.items FOR INSERT WITH CHECK (true);
    CREATE POLICY "update_items" ON public.items FOR UPDATE USING (auth.uid() = id);
  `);
  const rules = findings.map((f) => f.ruleId);
  assert.ok(rules.includes("SUPA-002"));
  assert.ok(rules.includes("SUPA-003"));
});

test("clean production-hardened repo scores >= 95 with zero critical/high findings", () => {
  const dir = makeTempProject({
    ".gitignore": "node_modules\n.env\n",
    ".env.example": "DATABASE_URL=\nSTRIPE_WEBHOOK_SECRET=\n",
    "tsconfig.json": `{ "compilerOptions": { "strict": true } }`,
    ".github/workflows/ci.yml": "name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n",
    "src/app/api/webhook/route.ts": `
      export async function POST(req) {
        const sig = req.headers.get("stripe-signature");
        const event = stripe.webhooks.constructEvent(await req.text(), sig, process.env.STRIPE_WEBHOOK_SECRET);
        await fetch("https://example.com", { signal: AbortSignal.timeout(5000) });
        return Response.json({ id: event.id });
      }
    `,
    "supabase/schema.sql": `
      CREATE TABLE public.docs (id uuid primary key, user_id uuid not null);
      ALTER TABLE public.docs ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "owner_select" ON public.docs FOR SELECT USING (user_id = auth.uid());
    `,
    "test/app.test.ts": `import assert from "node:assert"; assert.ok(true);`,
  });

  try {
    const report = scanRepository(dir);
    assert.equal(report.counts.CRITICAL, 0);
    assert.equal(report.counts.HIGH, 0);
    assert.ok(report.score >= 95, `expected score >= 95, got ${report.score}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("vibe-audit scores itself cleanly with zero findings", () => {
  const report = scanRepository(path.resolve(process.cwd()));
  assert.equal(report.findings.length, 0, JSON.stringify(report.findings, null, 2));
  assert.equal(report.score, 100);
});

test("MCP stdio server handles initialize, tools/list, and tools/call", async () => {
  const child = spawn(process.execPath, [path.resolve(process.cwd(), "bin/vibe-audit-mcp.mjs")], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  const responses = [];
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const parts = buffer.split(/\r?\n/);
    buffer = parts.pop() || "";
    for (const line of parts) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`);

  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "audit_supabase_sql",
      arguments: { sql: "CREATE TABLE public.notes (id uuid primary key);" },
    },
  });
  send({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "get_fix_recipe", arguments: { ruleId: "SUPA-001" } },
  });

  const deadline = Date.now() + 5000;
  while (responses.length < 4 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 30));
  }
  child.kill();

  assert.equal(responses.length, 4);
  assert.equal(responses[0].result.serverInfo.name, "vibe-audit");
  assert.equal(responses[1].result.tools.length, 3);
  const sqlRes = JSON.parse(responses[2].result.content[0].text);
  assert.equal(sqlRes.count, 1);
  assert.equal(sqlRes.findings[0].ruleId, "SUPA-001");
  const recipeRes = JSON.parse(responses[3].result.content[0].text);
  assert.equal(recipeRes.ruleId, "SUPA-001");
});

test("detects SEC-006 SSRF fetch and AUTH-001 unauthenticated mutating Route Handlers", () => {
  const dir = makeTempProject({
    ".gitignore": "node_modules\n.env\n",
    ".env.example": "DATABASE_URL=\n",
    "tsconfig.json": `{ "compilerOptions": { "strict": true } }`,
    ".github/workflows/ci.yml": "name: CI\non: [push]\n",
    "test/sample.test.ts": `import assert from "node:assert"; assert.ok(true);`,
    "src/app/api/proxy/route.ts": `
      export async function POST(req) {
        const body = await req.json();
        const res = await fetch(body.targetUrl, { signal: AbortSignal.timeout(5000) });
        return Response.json({ status: res.status });
      }
    `,
  });

  try {
    const report = scanRepository(dir);
    const rules = new Set(report.findings.map((f) => f.ruleId));
    assert.ok(rules.has("SEC-006"), "expected SEC-006 for unvalidated user URL fetch");
    assert.ok(rules.has("AUTH-001"), "expected AUTH-001 for unauthenticated POST route");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
