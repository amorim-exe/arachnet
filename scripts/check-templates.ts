/**
 * Checks every template in src/templates.ts:
 *  - the canvas shows no warnings for it;
 *  - every generated Node.js file is valid JavaScript.
 * With an output folder argument, also writes each generated project there
 * (e.g. to install and run its tests).
 *
 *   npm run check:templates [-- <output-folder>]
 */
import { execFileSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { templates } from "../src/templates.js";
import { computeInsights } from "../src/generators/insights.js";
import { buildProjectFiles } from "../src/generators/index.js";

const outArg = process.argv[2];
let failures = 0;

for (const tpl of templates) {
  const graph = tpl.build();
  const problems: string[] = [];

  for (const [id, insight] of computeInsights(graph.nodes, graph.edges, "en")) {
    const label = (graph.nodes.find(n => n.id === id)?.data as any)?.label;
    for (const note of insight.notes) if (note.level === "warning") problems.push(`warning on ${label}: ${note.message}`);
  }

  const files = await buildProjectFiles(graph, "node");
  const dir = outArg ? join(outArg, tpl.id) : mkdtempSync(join(tmpdir(), `arachnet-${tpl.id}-`));
  for (const [path, content] of Object.entries(files)) {
    if (path.includes("node_modules")) continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  for (const path of Object.keys(files).filter(p => p.endsWith(".js"))) {
    try {
      execFileSync(process.execPath, ["--check", join(dir, path)], { stdio: "pipe" });
    } catch (e: any) {
      problems.push(`syntax error in ${path}: ${String(e.stderr).split("\n").slice(0, 4).join(" ")}`);
    }
  }
  if (!outArg) rmSync(dir, { recursive: true, force: true });

  console.log(`${problems.length ? "FAIL" : "ok  "} ${tpl.id} (${Object.keys(files).length} files)`);
  problems.forEach(p => console.log(`     - ${p}`));
  failures += problems.length ? 1 : 0;
}

if (failures) {
  console.error(`\n${failures} template(s) failed`);
  process.exit(1);
}
