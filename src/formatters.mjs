export function formatJson(report) {
  return JSON.stringify(report, null, 2);
}

export function formatMarkdown(report) {
  const lines = [
    `# vibe-audit Production Readiness Report`,
    "",
    `- **Directory:** \`${report.directory}\``,
    `- **Score:** **${report.score}/100** (Grade **${report.grade}** — **${report.riskTier}**)`,
    `- **Files Scanned:** ${report.filesScanned}`,
    `- **Findings:** ${report.counts.CRITICAL} Critical · ${report.counts.HIGH} High · ${report.counts.MEDIUM} Medium`,
    "",
    "## Pillar Scores",
    "",
    "| Pillar | Score |",
    "| :--- | ---: |",
    ...Object.entries(report.pillarScores).map(([pillar, score]) => `| ${pillar} | ${score}/100 |`),
    "",
  ];

  if (report.findings.length === 0) {
    lines.push("No blockers found across the 18 static checks.");
  } else {
    lines.push("## Findings", "");
    for (const f of report.findings) {
      lines.push(`### [${f.severity}] ${f.ruleId} — ${f.filePath}:${f.line}`);
      lines.push(`- **Issue:** ${f.message}`);
      if (f.evidence) lines.push(`- **Evidence:** \`${f.evidence}\``);
      lines.push(`- **Fix:** ${f.fix}`);
      lines.push("");
    }
  }

  lines.push(
    "---",
    `*Estimate stabilization scope: ${report.nextSteps.appRescueEstimator} · 48-Hour Audit: ${report.nextSteps.codebaseAudit}*`
  );
  return lines.join("\n");
}

export function formatTerminal(report, { color = process.stdout.isTTY } = {}) {
  const c = color
    ? {
        bold: (s) => `\x1b[1m${s}\x1b[0m`,
        dim: (s) => `\x1b[2m${s}\x1b[0m`,
        red: (s) => `\x1b[31m${s}\x1b[0m`,
        yellow: (s) => `\x1b[33m${s}\x1b[0m`,
        cyan: (s) => `\x1b[36m${s}\x1b[0m`,
        green: (s) => `\x1b[32m${s}\x1b[0m`,
      }
    : {
        bold: (s) => s,
        dim: (s) => s,
        red: (s) => s,
        yellow: (s) => s,
        cyan: (s) => s,
        green: (s) => s,
      };

  const tag = (sev) =>
    sev === "CRITICAL"
      ? c.red(`[${sev}]`)
      : sev === "HIGH"
        ? c.yellow(`[${sev}]`)
        : c.cyan(`[${sev}]`);

  const scoreColor =
    report.score >= 85 ? c.green : report.score >= 65 ? c.yellow : c.red;

  const out = [
    "",
    `${c.bold("vibe-audit v" + report.version)} ${c.dim("• " + report.filesScanned + " files scanned")}`,
    `Score: ${scoreColor(`${report.score}/100 (${report.grade})`)} — ${c.bold(report.riskTier)}`,
    `Findings: ${c.red(`${report.counts.CRITICAL} critical`)}, ${c.yellow(`${report.counts.HIGH} high`)}, ${c.cyan(`${report.counts.MEDIUM} medium`)}`,
    "",
  ];

  if (report.findings.length === 0) {
    out.push(c.green("✓ Clean across all 18 static production-readiness checks."));
  } else {
    for (const f of report.findings) {
      out.push(`${tag(f.severity)} ${c.bold(f.ruleId)} ${f.filePath}:${f.line}`);
      out.push(`  ${f.message}`);
      out.push(`  ${c.dim("Fix:")} ${f.fix}`);
    }
  }

  out.push(
    "",
    c.dim(`Rescue cost estimator: ${report.nextSteps.appRescueEstimator}`),
    ""
  );
  return out.join("\n");
}
