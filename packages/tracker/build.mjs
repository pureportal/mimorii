import { fileURLToPath } from "node:url";
import { build } from "vite";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));

await build({
  configFile: false,
  logLevel: "warn",
  build: {
    outDir: file("./dist/"),
    emptyOutDir: true,
    target: "es2022",
    lib: {
      entry: file("./src/script.ts"),
      formats: ["iife"],
      name: "mimoriiTracker",
      fileName: () => "script.js",
    },
  },
});
