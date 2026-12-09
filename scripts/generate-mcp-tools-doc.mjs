import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const snapshot = JSON.parse(await readFile(new URL("openapi/mimorii.tools.json", root), "utf8"));

function summary(description) {
  const sentence = /^.*?\.(?=\s|$)/.exec(description)?.[0] ?? description.split("\n")[0];
  return sentence.replaceAll("|", "\\|");
}

function access(tool) {
  if (tool.annotations?.readOnlyHint) return "Read";
  if (tool.annotations?.destructiveHint) return "Write, destructive";
  return "Write";
}

const lines = [
  "# Mimorii MCP tools",
  "",
  "Generated from `openapi/mimorii.tools.json` by `pnpm run docs:mcp`. The list shows what a client with `mcp:read` and `mcp:write` sees.",
  "",
  "## Tools",
  "",
  "| Tool | Title | Access | Description |",
  "| --- | --- | --- | --- |",
  ...snapshot.tools.map(
    (tool) =>
      `| \`${tool.name}\` | ${tool.title} | ${access(tool)} | ${summary(tool.description)} |`
  ),
  "",
  "## Views",
  "",
  ...snapshot.views.map((view) => `- \`${view.uri}\``),
  "",
  "## Events",
  "",
  "| Event | Description |",
  "| --- | --- |",
  ...snapshot.events.map((event) => `| \`${event.type}\` | ${summary(event.description)} |`),
  "",
];

await writeFile(new URL("docs/mcp-tools.md", root), lines.join("\n"));
