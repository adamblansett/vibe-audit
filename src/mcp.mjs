import readline from "node:readline";
import { FIX_RECIPES, auditSupabaseSqlText, scanRepository } from "./scanner.mjs";
import { formatMarkdown } from "./formatters.mjs";

const SERVER_INFO = { name: "vibe-audit", version: "1.0.0" };
const PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "audit_repository",
    description:
      "Scan a local codebase directory for Supabase RLS leaks, exposed service_role keys, hardcoded secrets, unverified Stripe webhooks, missing tests/CI, and production blockers.",
    inputSchema: {
      type: "object",
      properties: {
        directory: {
          type: "string",
          description: "Path to the repository to audit (defaults to current working directory).",
        },
        format: {
          type: "string",
          enum: ["markdown", "json"],
          description: "Output format (defaults to markdown).",
        },
      },
    },
  },
  {
    name: "audit_supabase_sql",
    description:
      "Inspect a SQL migration or schema snippet for missing ENABLE ROW LEVEL SECURITY, permissive USING (true) rules, and INSERT/UPDATE policies missing WITH CHECK.",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "Raw SQL schema or migration contents to analyze.",
        },
        fileName: {
          type: "string",
          description: "Optional virtual filename for line references.",
        },
      },
      required: ["sql"],
    },
  },
  {
    name: "get_fix_recipe",
    description:
      "Retrieve the step-by-step remediation recipe for any vibe-audit rule ID (e.g. SUPA-001, SUPA-004, PAY-001, SEC-001, OPS-001).",
    inputSchema: {
      type: "object",
      properties: {
        ruleId: {
          type: "string",
          description: "Rule identifier such as SUPA-001, PAY-001, or OPS-001.",
        },
      },
      required: ["ruleId"],
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleRequest(req) {
  const { id, method, params } = req;

  if (method === "notifications/initialized" || method === "$/cancelRequest") {
    return;
  }

  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    });
  }

  if (method === "ping") {
    return send({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};

    try {
      if (toolName === "audit_repository") {
        const report = scanRepository(args.directory || ".");
        const text =
          args.format === "json" ? JSON.stringify(report, null, 2) : formatMarkdown(report);
        return send({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text }] },
        });
      }

      if (toolName === "audit_supabase_sql") {
        if (typeof args.sql !== "string" || !args.sql.trim()) {
          throw new Error("Missing non-empty 'sql' argument.");
        }
        const findings = auditSupabaseSqlText(args.sql, args.fileName || "migration.sql");
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ count: findings.length, findings }, null, 2) }],
          },
        });
      }

      if (toolName === "get_fix_recipe") {
        const key = String(args.ruleId || "").trim().toUpperCase();
        const recipe = FIX_RECIPES[key];
        if (!recipe) {
          return send({
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [{ type: "text", text: `Unknown ruleId '${key}'. Valid IDs: ${Object.keys(FIX_RECIPES).join(", ")}` }],
            },
          });
        }
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify({ ruleId: key, ...recipe }, null, 2) }],
          },
        });
      }

      return send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
    } catch (err) {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
        },
      });
    }
  }

  if (id !== undefined) {
    return send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

export function startMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      handleRequest(req);
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` },
      });
    }
  });
}
