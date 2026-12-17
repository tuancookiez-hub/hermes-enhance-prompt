"""Copy every instruction from prompts.py into desktop/plugin.js.

Run from the repo root after editing prompts.py:  python tools/sync_prompts.py
tests/test_voices.py fails while the two copies differ.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START, END = "/* prompts:start */", "/* prompts:end */"


def main() -> None:
    spec = importlib.util.spec_from_file_location("enhance_prompts_sync", ROOT / "prompts.py")
    assert spec and spec.loader
    prompts = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prompts)

    js_path = ROOT / "desktop" / "plugin.js"
    source = js_path.read_text(encoding="utf-8")
    head, rest = source.split(START, 1)
    _, tail = rest.split(END, 1)
    block = "const PROMPTS = " + json.dumps(prompts.desktop_prompts(), ensure_ascii=False, indent=2) + ";"
    js_path.write_text(f"{head}{START}\n{block}\n{END}{tail}", encoding="utf-8", newline="")
    print("synced", js_path.relative_to(ROOT))


if __name__ == "__main__":
    main()
