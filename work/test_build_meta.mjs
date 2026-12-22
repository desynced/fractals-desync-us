/* Build-meta and asset-version agreement check. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "work", "stamp_build_meta.mjs");
const out = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
process.stdout.write(out.stdout || "");
process.stderr.write(out.stderr || "");
if (out.status !== 0) process.exit(out.status || 1);
