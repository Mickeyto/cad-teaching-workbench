"""根据对话中识读的工程图纸，生成带原图讲解、建模步骤和动态剖面的离线教具。"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

from runtime import ASSETS, SKILL, launch
from sources import inspect_drawing, source_pages

# 先让新生从常见的三视图与户型图入手。此表同时决定发布包内必须携带的图纸与规格。
LESSON_SHEETS = {"slot": "slot.png", "house": "house.png", "disc": "disc.png", "studio": "studio.pdf"}


def rounded(point) -> list[float]:
    """在写入轻量查看数据时保留毫米坐标的五位小数，不改变实体或规格精度。"""
    return [round(float(x), 5) for x in point]


def teaching_model(part, name: str, *, spec: dict | None = None, warnings=(), third=False, plan=None) -> dict:
    """用同一有效实体生成有向三角面和正投影。保留世界坐标，便于剖切、尺寸和点位联动。"""
    from checks import circles
    from lessons import mesh
    from orthography import views as make_views

    solids = part.solids()
    if len(solids) != 1 or not part.is_valid or solids[0].volume <= 1e-6:
        raise ValueError("请提供一个有效的单零件实体，组合件先拆件或合并相交的材料。")
    body = solids[0]
    box = body.bounding_box()
    views = make_views(body, third, plan)
    return {
        "name": name,
        "spec": spec,
        "notes": list(warnings),
        "third": third,
        "lo": rounded(box.min),
        "hi": rounded(box.max),
        "circles": circles(body),
        "volume": round(body.volume, 6),
        **mesh(body),
        "views": views,
        **({"plan": plan} if plan else {}),
    }


def from_spec(data: dict) -> tuple[dict, object]:
    """按图种构建实体、教学步骤和练习，让原图与最终投影指向相同对象。"""
    from checks import experiments, inspect_dimensions
    from lessons import attach_lesson, mechanical_stages

    if not isinstance(data, dict):
        raise TypeError("需要一个图纸规格对象。")
    if not isinstance(data.get("name"), str) or not data["name"].strip():
        raise ValueError("需要名称 name。")
    notes = data.get("teaching_notes", [])
    if not isinstance(notes, list) or not all(isinstance(n, str) for n in notes):
        raise ValueError("teaching_notes 应是由字符串组成的数组。")
    if data.get("kind") == "geometry":
        from geometry import lesson

        return lesson(data), None
    if data.get("kind") == "assembly":
        from assemblies import assembly_lesson, components_from_spec

        model, part = assembly_lesson(data, components_from_spec(data))
    elif data.get("kind") == "sheet_metal":
        from sheet_metal import material_groups, metal_stages

        if data.get("projection", "first") not in ("first", "third"):
            raise ValueError("projection 应为 first 或 third。")
        sheet, stages = metal_stages(data)
        part = stages[-1][3]
        model = teaching_model(part, data["name"], spec=data, third=data.get("projection") == "third",
                               warnings=[*notes, "展开依据给定的 K 因子，未校准具体材料、回弹和模具。"])
        model["sheet"] = sheet
        model["tags"] = material_groups(sheet, model)
    elif data.get("kind") == "floor_plan":
        from dwellings import build_floor

        floor = build_floor(data)
        stages = floor.stages
        part = stages[-1][3]
        model = teaching_model(
            part, data["name"], spec=data, plan=floor.plan, warnings=[*notes, *floor.notes]
        )
    else:
        if data.get("projection", "first") not in ("first", "third"):
            raise ValueError("projection 应为 first 或 third。")
        stages = mechanical_stages(data)
        part = stages[-1][3]
        model = teaching_model(
            part, data["name"], spec=data, third=data.get("projection") == "third", warnings=notes
        )
    if data.get("kind") != "assembly":
        attach_lesson(model, data, stages)
    if dimensions := inspect_dimensions(model, data):
        model["dimensions"] = dimensions
        for row in dimensions:
            if row["status"] == "conflict":
                model["notes"].append(f"尺寸待复核。{row['name']} 的图上读数、尺寸链或模型数值不一致。")
    for name, base, value, variant in experiments(data):
        changed, _ = from_spec(variant)
        model.setdefault("variants", []).append({"label": name, "base": base, "value": value, "model": changed})
    return model, part


def plate_spec(args: argparse.Namespace) -> dict:
    """把受限的二维轮廓交给与页面相同的算法，输出含内环的 CAD 规格。"""
    path = args.plate
    if not shutil.which("node"):
        raise ValueError("快捷轮廓命令需要 Node.js。也可由 Agent 直接按实长写 extrude 规格，使用 --spec。")
    options = {
        "name": path.stem,
        "length": args.length,
        "thickness": args.thickness,
        "threshold": args.threshold,
        "filled": args.filled,
    }
    if path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("请选择不超过 16 MB 的单轮廓图。")
    if path.suffix.lower() == ".dxf":
        data = path.read_bytes()
    elif path.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}:
        from PIL import Image, ImageOps

        with Image.open(path) as image:
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1152, 1152))
            rgba = image.convert("RGBA")
            white = Image.new("RGBA", image.size, "white")
            white.alpha_composite(rgba)
            options.update(width=image.width, height=image.height)
            data = white.tobytes()
    else:
        raise ValueError("等厚板请使用 PNG、JPEG、WebP 或平面 ASCII DXF。")
    result = subprocess.run(
        ["node", SKILL / "scripts/plate.mjs", json.dumps(options, allow_nan=False)],
        input=data,
        capture_output=True,
        check=True,
    )
    return json.loads(result.stdout)


def viewer_template() -> str:
    """读取随技能发布的离线模板，不在学生或教师的电脑上运行前端打包器。"""
    return (ASSETS / "viewer.html").read_text(encoding="utf8")


def offline_html(models: list[dict]) -> str:
    """嵌入读图数据前校验页面引用，阻止图纸文字闭合脚本标签。"""
    from lessons import validate_pages

    for model in models:
        validate_pages(model)
    payload = json.dumps(models, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    return viewer_template().replace("/* MODELS */", payload)


def read_spec(path: Path) -> dict:
    """拒绝非有限数值，避免异常尺寸被送入实体内核。"""

    def number(value: str) -> float:
        """检查输入实数是否有效。"""
        x = float(value)
        if not math.isfinite(x):
            raise ValueError("建模尺寸需要有限数值。")
        return x

    return json.loads(path.read_text(encoding="utf-8-sig"), parse_constant=number, parse_float=number)


def demo_models() -> list[dict]:
    """从真实建模步骤生成课堂样例。练习图只随明确请求的示例一起装入。"""
    paths = [ASSETS / f"{key}.json" for key in (*LESSON_SHEETS, "bearing")]
    paths += sorted((ASSETS / "examples").glob("*.json"))
    models = []
    for path in paths:
        model, _ = from_spec(read_spec(path))
        model["example"] = True
        if path.stem in LESSON_SHEETS:
            model["pages"] = source_pages(ASSETS / LESSON_SHEETS[path.stem])
        models.append(model)
    return models


def generate(args: argparse.Namespace) -> None:
    """解析二维图、建模或直接读取 STEP，将原图、分步实体和独立离线课件一起交付。"""
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    if args.inspect:
        report = inspect_drawing(args.inspect, out, args.pdf_page, args.detail)
        report["ok"] = bool(report["images"] or report["text"])
        print(json.dumps(report, ensure_ascii=False, indent=2))
        if not report["ok"]:
            raise SystemExit(2)
        return
    part = None
    if args.spec or args.plate:
        data = plate_spec(args) if args.plate else read_spec(args.spec)
        model, part = from_spec(data)
        models = [model]
    elif args.step:
        from build123d import import_step

        shape = import_step(str(args.step))
        if len(shape.solids()) > 1:
            from assemblies import assembly_lesson, components_from_step

            result, _ = assembly_lesson({"name": args.step.stem}, components_from_step(shape), imported=True)
            models = [result]
        else:
            models = [teaching_model(shape, args.step.stem)]
    else:
        models = demo_models()
    if args.source or args.plate:
        sources = args.source or [args.plate]
        if isinstance(sources, Path):
            sources = [sources]
        models[0]["pages"] = [page for path in sources for page in source_pages(path)]
    html = offline_html(models)
    if getattr(args, "cad_steps", False):
        if len(models) != 1 or not models[0].get("views"):
            raise ValueError("--cad-steps 需要一个具有实体投影的单独课件。")
        if not shutil.which("node"):
            raise ValueError("命令行生成分步 ZIP 需要 Node.js。也可在课件内的 CAD 跟画页下载。")
        payload = {k: models[0][k] for k in ("name","lo","hi","views","sheet","third") if k in models[0]}
        if models[0].get("plan"):
            payload["plan"] = True
        result = subprocess.run(
            ["node", SKILL / "scripts/cad-steps.mjs"],
            input=json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf8"),
            check=True, capture_output=True, timeout=120)
        (out / "cad-steps.zip").write_bytes(result.stdout)
    if part is not None:
        from build123d import export_step

        if models[0].get("components"):
            from assemblies import export_components

            export_components(part, out / "model.step")
        elif not export_step(part, str(out / "model.step")):
            raise ValueError("STEP 导出失败。")
        if models[0].get("sheet"):
            from sheet_metal import export_blank

            export_blank(models[0]["sheet"], out / "flat-pattern.dxf")
        destination = out / ("floor.json" if "plan" in models[0] else "part.json")
        if not args.spec or args.spec.resolve() != destination:
            destination.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf8")
        if models[0].get("dimensions"):
            (out / "dimensions.json").write_text(
                json.dumps(models[0]["dimensions"], ensure_ascii=False, indent=2), encoding="utf8"
            )
    (out / "workbench.html").write_text(html, encoding="utf8")
    if models[0].get("geometry"):
        (out / "geometry.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf8")
        print(models[0]["name"], "画法几何实验", out / "workbench.html")
        return
    if len(models) == 1:
        from poster import poster

        poster(models[0], out / "preview.png")
    for model in models:
        size = rounded(b - a for a, b in zip(model["lo"], model["hi"]))
        print(
            model["name"],
            size,
            "mm",
            len(model["faces"]),
            "个三角面",
            len(model.get("steps", [])),
            "个教学步骤",
            len(model.get("pages", [])),
            "张图纸",
            *model["notes"],
        )
    print(out / "workbench.html")


def main() -> None:
    """解析命令行参数，避免把未建模的参考图与无关示例放在一起。"""
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--inspect", type=Path, help="提取二维图纸的读图信息与预览")
    mode.add_argument("--plate", type=Path, help="单轮廓等厚板件的二维图片或 DXF")
    mode.add_argument("--spec", type=Path, help="由 Agent 读图复原的实体或楼层 JSON")
    mode.add_argument("--step", type=Path, help="STEP 零件或多实体装配")
    mode.add_argument("--demo", action="store_true", help="生成工程制图示例课堂")
    mode.add_argument("--doctor", action="store_true", help="检查当前环境能否运行")
    mode.add_argument("--setup", action="store_true", help="在工作目录 .venv/cad-classroom 中安装依赖")
    mode.add_argument("--serve", type=Path, help="只在本机预览生成的课件 HTML")
    parser.add_argument("--port", type=int, default=0, help="本机预览端口，默认动态分配")
    parser.add_argument("--source", type=Path, action="append", help="附上原图预览，可重复指定多份附件")
    parser.add_argument("--pdf-page", type=int, help="检查 PDF 时只取指定原页，页码从 1 开始")
    parser.add_argument(
        "--detail",
        type=float,
        nargs=4,
        metavar=("L", "T", "R", "B"),
        help="从原文件放大局部，按整页左上角起算的左、上、右、下百分数",
    )
    parser.add_argument("--length", type=float, help="板件在 X 方向的实际总长，单位 mm")
    parser.add_argument("--thickness", type=float, help="板件在 Z 方向的厚度，单位 mm")
    parser.add_argument("--threshold", type=int, help="黑白轮廓图灰度阈值")
    parser.add_argument("--filled", action="store_true", help="将图中实心黑色区域视作材料")
    parser.add_argument("--out", type=Path, help="独立输出目录")
    parser.add_argument("--cad-steps", action="store_true", help="同时生成分步 DXF 跟画包（需要 Node.js）")
    try:
        launch(sys.argv[1:])
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))
    args = parser.parse_args()
    if args.serve:
        from preview import serve

        try:
            serve(args.serve, args.port)
        except (OSError, ValueError) as exc:
            parser.error(str(exc))
        return
    if args.setup or args.doctor:
        parser.error("--doctor 或 --setup 请单独运行。")
    if not args.out:
        parser.error("请用 --out 指定独立输出目录。")
    if args.cad_steps and not (args.spec or args.plate or args.step):
        parser.error("--cad-steps 请搭配 --spec、--plate 或 --step。")
    if not args.inspect and (args.pdf_page is not None or args.detail is not None):
        parser.error("--pdf-page 和 --detail 仅用于 --inspect。生成课件时用 --source 指向选出的整页预览。")
    if args.source and not (args.spec or args.step):
        parser.error("--source 需与 --spec 或 --step 一起使用。")
    if args.plate and (
        not args.thickness or args.thickness <= 0 or (args.length is not None and args.length <= 0)
    ):
        parser.error("--plate 需要 --thickness，尺寸必须为正数。")
    if not args.plate and (
        args.thickness is not None or args.length is not None or args.filled or args.threshold is not None
    ):
        parser.error("轮廓参数只能与 --plate 一起使用。")
    if args.threshold is None:
        args.threshold = 210
    if not 10 <= args.threshold <= 245:
        parser.error("--threshold 应为 10 到 245 之间的整数。")
    try:
        generate(args)
    except subprocess.CalledProcessError as exc:
        parser.error(exc.stderr.decode(errors="replace") if exc.stderr else str(exc))
    except (ValueError, TypeError, OSError, RuntimeError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
