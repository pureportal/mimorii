import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const root = fileURLToPath(new URL("./src/", import.meta.url));
const outDir = fileURLToPath(new URL("./dist/", import.meta.url));
const views = ["status-overview", "incident-card", "log-explorer"];

process.env.NODE_ENV = "production";

await rm(outDir, { recursive: true, force: true });
for (const view of views) {
  await build({
    root,
    configFile: false,
    logLevel: "warn",
    plugins: [react(), viteSingleFile()],
    build: { outDir, emptyOutDir: false, rollupOptions: { input: `${root}${view}.html` } },
  });
}
