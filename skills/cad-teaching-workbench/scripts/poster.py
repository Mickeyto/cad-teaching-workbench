"""交付时为不能内嵌 HTML 的对话生成并排的实体和剖切视口，使用与课件相同的三角网格。"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from runtime import ASSETS, SKILL


def _station(model: dict) -> tuple[int, float]:
    """先按课件指定位置剖切，否则取住宅的水平平面或最后一个具有剖面的教学点。"""
    if explicit := (model.get("spec") or {}).get("preview_cut"):
        return "xyz".index(explicit[0]), explicit[1]
    if model.get("plan"):
        return 2, model["plan"]["at"]
    for step in reversed(model.get("steps", [])):
        if step.get("cut"):
            axis, at = step["cut"]
            return "xyz".index(axis), at
    return 0, (model["lo"][0] + model["hi"][0]) / 2


def _caption(draw, x: int, y: int, text: str, size: int, color: str, width=1440) -> None:
    """按允许宽度缩短过长的图签，留出白边。"""
    font = ImageFont.truetype(str(ASSETS / "fonts/NotoSansCJKsc-Regular-GB2312.otf"), size)
    if draw.textlength(text, font) > width:
        text = text[:96]
        while text and draw.textlength(text + "…", font) > width:
            text = text[:-1]
        text += "…"
    draw.text((x, y), text, fill=color, font=font, anchor="lm")


def poster(model: dict, destination: Path) -> None:
    """用本地 Node 执行同一渲染器。此可选预览失败时保留独立课件和 STEP。"""
    executable = shutil.which("node")
    if not executable:
        return
    axis, station = _station(model)
    width, height = 1472, 1056
    data = {
        key: model[key] for key in ("lo", "hi", "third", "vertices", "faces", "tags", "plan", "components") if key in model
    }
    data["steps"] = [{"after": s["after"]} for s in model.get("steps", [])]
    request = {"model": data, "width": width, "height": height, "axis": axis, "station": station}
    try:
        result = subprocess.run(
            [executable, SKILL / "scripts/poster.mjs"],
            capture_output=True,
            input=json.dumps(request, allow_nan=False).encode(),
            check=True,
            timeout=35,
        )
        size = width * height * 4
        if len(result.stdout) != size * 2:
            raise ValueError("图像字节数异常")
        surface = Image.new("RGB", (1560, 774), "#f3f7fc")
        draw = ImageDraw.Draw(surface)
        draw.rectangle((0, 0, 1560, 111), fill="#ffffff")
        draw.line((0, 111, 1560, 111), fill="#d8e2ef", width=2)
        draw.line((780, 142, 780, 734), fill="#d6e0ed", width=2)
        _caption(draw, 55, 53, " ".join(str(model["name"]).split()), 43, "#19304c", 1070)
        _caption(draw, 1195, 56, "工程制图  /  入门教具", 27, "#49688b")
        for i, label in enumerate(["完整模型", f"剖切后    {'XYZ'[axis]} = {station:g} mm"]):
            view = Image.frombytes("RGBA", (width, height), result.stdout[i * size : (i + 1) * size])
            view = view.resize((width // 2, height // 2), Image.Resampling.LANCZOS)
            x = i * 780
            surface.paste(view, (x + 22, 126), view)
            _caption(draw, x + 58, 683, label, 31, "#183558" if i == 0 else "#a54b11", 650)
        bounds = " × ".join(f"{b - a:g}" for a, b in zip(model["lo"], model["hi"]))
        _caption(
            draw,
            58,
            730,
            f"外形 {bounds} mm" + ("（含楼板）" if model.get("plan") else ""),
            23,
            "#506681",
            660,
        )
        _caption(draw, 838, 730, "橙色斜线标出切到的材料，洞口保留空隙。", 23, "#506681")
        surface.save(destination, "PNG")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        print(f"附加的静态预览没有生成。{exc}", file=sys.stderr)
