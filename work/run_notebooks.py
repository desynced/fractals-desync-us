#!/usr/bin/env python3
"""Execute every Python code cell of every notebook in notebooks/ cleanly (P16).
Uses MPLBACKEND=Agg so Matplotlib plotting cells execute without a display.
Fails immediately on any exception or assertion error.
Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
"""
import json
import os
import pathlib
import sys

os.environ.setdefault("MPLBACKEND", "Agg")

ROOT = pathlib.Path(__file__).resolve().parent.parent
NB_DIR = ROOT / "notebooks"


def execute_notebook(nb_path: pathlib.Path) -> int:
    data = json.loads(nb_path.read_text(encoding="utf-8"))
    cells = data.get("cells", [])
    ns = {"__name__": "__main__", "__file__": str(nb_path)}
    executed = 0
    for idx, cell in enumerate(cells):
        if cell.get("cell_type") != "code":
            continue
        src = "".join(cell.get("source", []))
        if not src.strip():
            continue
        code = compile(src, f"{nb_path.name}:cell[{idx}]", "exec")
        exec(code, ns, ns)
        executed += 1
    return executed


def main() -> int:
    notebooks = sorted(NB_DIR.glob("*.ipynb"))
    if not notebooks:
        print("FAIL: no notebooks found in", NB_DIR)
        return 1
    total_cells = 0
    for nb in notebooks:
        count = execute_notebook(nb)
        total_cells += count
        print(f"PASS notebook {nb.name}: executed {count} code cell(s) cleanly")
    print(f"PASS all {len(notebooks)} notebook(s) ({total_cells} code cells executed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
