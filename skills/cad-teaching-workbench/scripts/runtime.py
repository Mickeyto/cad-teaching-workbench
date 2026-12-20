"""检查解释器和 CAD 依赖，仅在显式 --setup 时安装到用户当前工作区。"""

from __future__ import annotations

import importlib
import json
import os
import shutil
import subprocess
import sys
from importlib import metadata
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
ASSETS = SKILL / "assets"
ENTRY = SKILL / "scripts/workbench.py"
ENV = Path.cwd() / ".venv/cad-classroom"
MARKER = ENV / ".cad-teaching-workbench"
REQUIREMENTS = SKILL / "scripts/requirements.txt"
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def _supported() -> bool:
    """仅选用有对应 CAD 二进制发行包的解释器系列。"""
    return (3, 11) <= sys.version_info[:2] <= (3, 14)


def _find_interpreter() -> list[str]:
    """兼容 Windows 的 py 启动器及 macOS、Linux 的版本化 Python 命令。"""
    if _supported():
        return [sys.executable]
    for n in range(14, 10, -1):
        choices = [[f"python3.{n}"]]
        if os.name == "nt":
            choices.append(["py", f"-3.{n}"])
        for cmd in choices:
            if not shutil.which(cmd[0]):
                continue
            result = subprocess.run(
                [*cmd, "-c", "import sys;sys.exit(sys.version_info[:2]!=(3," + str(n) + "))"],
                check=False,
                capture_output=True,
                timeout=15,
            )
            if result.returncode == 0:
                return cmd
    raise ValueError("请安装 Python 3.11–3.14，然后用该解释器运行 --setup。")


def _setup() -> int:
    """建立并标记专用环境，对已有且不属于本技能的目录不作更改。"""
    if ENV.parent.is_symlink() or ENV.is_symlink() or (ENV.exists() and not MARKER.is_file()):
        raise ValueError("已有的 .venv/cad-classroom 不属于此技能，请切换到一个空工作目录。")
    if not ENV.exists():
        subprocess.run([*_find_interpreter(), "-m", "venv", str(ENV)], check=True)
        MARKER.touch()
    subprocess.run(
        [str(PYTHON), "-m", "pip", "install", "--disable-pip-version-check", "-r", str(REQUIREMENTS)],
        check=True,
    )
    return subprocess.call([str(PYTHON), str(ENTRY), "--doctor"])


def _issues() -> list[str]:
    """逐条校核版本、冲突包、脚本和查看器，以明确提示缺失的安装材料。"""
    issues = []
    if not _supported():
        issues.append("需要 Python 3.11–3.14")
    for row in REQUIREMENTS.read_text(encoding="utf8").splitlines():
        rule = row.split("#", 1)[0].strip()
        if not rule:
            continue
        exact = "==" in rule
        package, want = rule.split("==" if exact else ">=")
        try:
            installed = metadata.version(package)
        except metadata.PackageNotFoundError:
            issues.append("缺少 " + rule)
            continue
        parts = want.split(".")
        current = installed.split(".")[: len(parts)]
        if (exact and installed != want) or (
            not exact
            and (not all(p.isdigit() for p in current) or tuple(map(int, current)) < tuple(map(int, parts)))
        ):
            issues.append(f"需要 {rule}，当前为 {installed}")
    try:
        metadata.version("cadquery-ocp")
        issues.append("检测到互斥的 cadquery-ocp，请在独立目录使用 --setup。")
    except metadata.PackageNotFoundError:
        pass
    for path in [
        "assets/viewer.html",
        "assets/fonts/NotoSansCJKsc-Regular-GB2312.otf",
        "scripts/mechanics.py",
        "scripts/checks.py",
        "scripts/geometry.py",
        "scripts/assemblies.py",
        "scripts/sheet_metal.py",
        "scripts/dwellings.py",
        "scripts/orthography.py",
        "scripts/plans.py",
        "scripts/sources.py",
    ]:
        if not (SKILL / path).is_file():
            issues.append("缺少 " + path + "，请安装完整的 Skill 文件夹。")
    return issues


def launch(args: list[str]) -> None:
    """优先复用现成依赖，必要时委派本技能创建的虚拟环境，保留原命令退出码。"""
    if args == ["--setup"]:
        raise SystemExit(_setup())
    if not args or {"--serve", "--help", "-h"}.intersection(args):
        return
    issues = _issues()
    if (
        issues
        and MARKER.is_file()
        and PYTHON.is_file()
        and not ENV.is_symlink()
        and not ENV.parent.is_symlink()
        and Path(sys.prefix).resolve() != ENV.resolve()
    ):
        raise SystemExit(subprocess.call([str(PYTHON), str(ENTRY), *args]))
    if args == ["--doctor"] and not issues:
        try:
            for module in (
                "dwellings",
                "ezdxf",
                "lessons",
                "mechanics",
                "orthography",
                "pypdfium2",
                "PIL.Image",
            ):
                importlib.import_module(module)
        except (ImportError, RuntimeError, OSError) as exc:
            issues.append(f"建模模块或系统动态库载入失败。{exc}")
    if args == ["--doctor"] or issues:
        print(
            json.dumps(
                {
                    "ok": not issues,
                    "python": sys.executable,
                    "portable": True,
                    "problems": issues,
                    "plate_cli": bool(shutil.which("node")),
                    "dwg": bool(shutil.which("dwg2dxf")),
                    "setup": "在工作目录运行 scripts/workbench.py --setup" if issues else None,
                },
                ensure_ascii=False,
            )
        )
        raise SystemExit(2 if issues else 0)
