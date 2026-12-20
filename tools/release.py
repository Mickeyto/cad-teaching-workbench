"""把独立 Skill 按明确的文件清单生成可直接解压安装的归档，排除用户配置和工作文件。"""

from __future__ import annotations

import argparse
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "skills/cad-teaching-workbench"
FILES = {
    "": ["SKILL.md"],
    "agents": ["openai.yaml"],
    "references": ["teaching.md"],
    "assets": [
        "viewer.html",
        "bearing.json",
        "house.json",
        "house.png",
        "disc.json",
        "disc.png",
        "slot.json",
        "slot.png",
        "studio.json",
        "studio.pdf",
    ],
    "assets/examples": [
        "sleeve_assembly.json",
        "u_channel.json",
        "box_culvert.json",
        "flange.json",
        "mortise.json",
        "pocket_block.json",
        "reducer.json",
        "stepped_shaft.json",
        "l_bracket.json",
        "stairs.json",
        "landing.json",
    ],
    "assets/fonts": ["NotoSansCJKsc-Regular-GB2312.otf", "OFL.txt", "SOURCE.md"],
    "scripts": [
        "cad-steps.mjs",
        "assemblies.py",
        "sheet_metal.py",
        "checks.py",
        "geometry.py",
        "dwellings.py",
        "lessons.py",
        "measure.py",
        "mechanics.py",
        "orthography.py",
        "plans.py",
        "plate.mjs",
        "poster.mjs",
        "poster.py",
        "preview.py",
        "requirements.txt",
        "runtime.py",
        "sources.py",
        "workbench.py",
    ],
}


def entries():
    """列出运行时文件，拒绝链接、缺失文件或逃逸出技能目录的路径。"""
    for folder, files in FILES.items():
        for name in files:
            path = SKILL / folder / name
            if path.resolve() != path or not path.is_file():
                raise ValueError(f"缺少独立文件或路径包含软链接。{path}")
            yield path


def package(output: Path) -> Path:
    """固定归档顺序、时间戳和文件权限，保证同一版本可重复构建。"""
    output.mkdir(parents=True, exist_ok=True)
    target = output / (SKILL.name + ".zip")
    files = list(entries())
    with zipfile.ZipFile(target, "w") as z:
        for source in sorted(files):
            entry = zipfile.ZipInfo(source.relative_to(SKILL.parent).as_posix())
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, source.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    print(package(parser.parse_args().out))
