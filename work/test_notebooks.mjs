/* Fast CI validation for Jupyter notebooks in notebooks/.
 * Verifies every .ipynb file is plain ASCII, valid JSON, nbformat >= 4, and has valid cells.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import { readdirSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const NB_DIR = join(ROOT, "notebooks");

const files = readdirSync(NB_DIR).filter((f) => f.endsWith(".ipynb")).sort();
const required = [
  "01_cli_sweeps_and_residuals.ipynb",
  "02_post_quantum_verification.ipynb",
  "verify_reference.ipynb",
];
for (const name of required) {
  assert(files.includes(name), "Missing required notebook: notebooks/" + name);
}

let totalCells = 0;
for (const name of files) {
  const full = join(NB_DIR, name);
  const bytes = readFileSync(full);
  for (let i = 0; i < bytes.length; i++) {
    assert(bytes[i] <= 127, "Non-ASCII byte in notebooks/" + name + " at offset " + i);
  }
  const nb = JSON.parse(bytes.toString("utf8"));
  assert.strictEqual(typeof nb.nbformat, "number", name + ": nbformat must be number");
  assert(nb.nbformat >= 4, name + ": nbformat must be >= 4");
  assert.strictEqual(typeof nb.nbformat_minor, "number", name + ": nbformat_minor must be number");
  assert(nb.metadata && typeof nb.metadata === "object", name + ": metadata object required");
  assert(Array.isArray(nb.cells) && nb.cells.length > 0, name + ": non-empty cells array required");

  for (let c = 0; c < nb.cells.length; c++) {
    const cell = nb.cells[c];
    assert(cell && typeof cell === "object", name + " cell " + c + " must be object");
    assert(cell.cell_type === "markdown" || cell.cell_type === "code" || cell.cell_type === "raw",
      name + " cell " + c + " invalid cell_type: " + cell.cell_type);
    assert(cell.metadata && typeof cell.metadata === "object", name + " cell " + c + " metadata object required");
    assert(Array.isArray(cell.source) || typeof cell.source === "string", name + " cell " + c + " source required");
    if (cell.cell_type === "code") {
      assert(Array.isArray(cell.outputs), name + " code cell " + c + " outputs array required");
      assert("execution_count" in cell, name + " code cell " + c + " execution_count required");
    }
    totalCells += 1;
  }
}

// Files published under site/notebooks/ must be byte-identical to their notebooks/ source.
const SITE_NB_DIR = join(ROOT, "site/notebooks");
const shared = readdirSync(SITE_NB_DIR).filter((f) => readdirSync(NB_DIR).includes(f)).sort();
assert(shared.length > 0, "no shared notebook files found");
for (const name of shared) {
  const a = readFileSync(join(NB_DIR, name));
  const b = readFileSync(join(SITE_NB_DIR, name));
  assert(a.equals(b), "notebooks/" + name + " and site/notebooks/" + name + " differ");
}

console.log("PASS notebooks (" + files.length + " .ipynb files, " + totalCells + " cells, plain ASCII, " + shared.length + " shared files identical in site/notebooks)");
