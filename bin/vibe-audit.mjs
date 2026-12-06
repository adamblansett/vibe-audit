#!/usr/bin/env node
import { scanRepository } from "../src/scanner.mjs";
import { formatJson, formatMarkdown, formatTerminal } from "../src/formatters.mjs";
import { startMcpServer } from "../src/mcp.mjs";

const args = process.argv.slice(2);

if (args.includes("--mcp")) {
  startMcpServer();
} else if (args.includes("--version") || args.includes("-v")) {
  console.log("vibe-audit 1.1.0");
} else if (args.includes("--help") || args.includes("-h")) {
  console.log(`vibe-audit v1.1.0 — Production readiness scanner for AI-built apps

Usage:
  npx github:adamblansett/vibe-audit [directory] [options]

Options:
  --json                 Output structured JSON report
  --markdown             Output Markdown report
  --no-color             Disable ANSI terminal colors
  --fail-on <level>      Exit 1 if findings meet/exceed: critical | high | medium
  --mcp                  Start zero-dependency stdio MCP server
  -h, --help             Show this help message
  -v, --version          Show version`);
} else {
  let targetDir = ".";
  let outputMode = "terminal";
  let noColor = args.includes("--no-color");
  let failOn = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") outputMode = "json";
    else if (a === "--markdown") outputMode = "markdown";
    else if (a === "--no-color") noColor = true;
    else if (a === "--fail-on" && args[i + 1]) failOn = args[++i].toLowerCase();
    else if (!a.startsWith("-")) targetDir = a;
  }

  try {
    const report = scanRepository(targetDir);
    if (outputMode === "json") console.log(formatJson(report));
    else if (outputMode === "markdown") console.log(formatMarkdown(report));
    else console.log(formatTerminal(report, { color: !noColor && process.stdout.isTTY }));

    if (failOn) {
      const rank = { critical: 3, high: 2, medium: 1 };
      const threshold = rank[failOn] || 3;
      const shouldFail =
        (report.counts.CRITICAL > 0 && threshold <= 3) ||
        (report.counts.HIGH > 0 && threshold <= 2) ||
        (report.counts.MEDIUM > 0 && threshold <= 1);
      if (shouldFail) process.exit(1);
    }
  } catch (err) {
    console.error(`vibe-audit error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }
}
