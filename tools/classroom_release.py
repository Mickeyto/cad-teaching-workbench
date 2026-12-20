"""从刚打好的技能包生成配套课件，避免使用工作树中的未打包模块。"""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

from release import ROOT, SKILL, package


def build(out):
    out = out.resolve()
    archive = package(out)
    with tempfile.TemporaryDirectory() as directory:
        with zipfile.ZipFile(archive) as source:
            if source.testzip():
                raise ValueError("归档校验失败。")
            source.extractall(directory)
        entry = Path(directory) / SKILL.name / "scripts/workbench.py"
        subprocess.run([sys.executable, "-B", str(entry), "--demo", "--out", str(out)], cwd=directory, check=True)
    page = out / "workbench.html"
    html = page.read_text(encoding="utf8")
    if re.search(r"<(?:script|link)\b[^>]*(?:src|href)=", html) or "/* MODELS */" in html:
        raise ValueError("课件仍引用外部脚本或模板。")
    lessons = json.loads(re.search(r'<script id="data" type="application/json">(.*?)</script>', html)[1])
    expected = {json.loads(f.read_text(encoding="utf8"))["name"] for f in (SKILL / "assets").rglob("*.json")}
    if {model["name"] for model in lessons} != expected:
        raise ValueError("示例与安装包不一致。")
    sums = "".join(hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.name + "\n" for p in (archive, page))
    (out / "SHA256SUMS.txt").write_text(sums, encoding="ascii")
    print(f"已检查 {len(lessons)} 个课件。\n{sums}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    build(parser.parse_args().out)
