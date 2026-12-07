import { writeFile } from "node:fs/promises";
import { mimoriiDocument } from "../contract/index.js";

const target = process.argv[2];
if (!target) throw new Error("Usage: node dist/openapi/generate.js <output file>");
await writeFile(target, `${JSON.stringify(await mimoriiDocument(), null, 2)}\n`);
