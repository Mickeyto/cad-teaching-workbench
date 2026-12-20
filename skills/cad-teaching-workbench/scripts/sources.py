"""只读取明确传入的本地图纸。向课件提供重绘过的页面和可定位的百分数裁切。"""

from __future__ import annotations

import base64
import math
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

MAX_SIDE = 2400
DETAIL_SIDE = 2048
MAX_PAGES = 6


def _file(directory, stem):
    """使用新文件名，避免在同一路径反复检查时覆盖用户的原图。"""
    path = directory / (stem + ".png")
    i = 1
    while path.exists() or path.is_symlink():
        i += 1
        path = directory / f"{stem}-{i}.png"
    return path


def _frame(values):
    """把按整页给定的百分数限制在有效范围内。"""
    if len(values) != 4 or not 0 <= values[0] < values[2] <= 100 or not 0 <= values[1] < values[3] <= 100:
        raise ValueError("局部位置需要左、上、右、下四个百分数，取值范围为 0 到 100。")
    return [x / 100 for x in values]


def _image(path, out, detail):
    """先校正手机方向并铺白透明底，局部从原像素裁切，保留统一的整页坐标。"""
    from PIL import Image, ImageOps

    with Image.open(path) as original:
        if original.width * original.height > 65_000_000:
            raise ValueError("原图超过 6500 万像素，请先导出较小的绘图区。")
        raw = ImageOps.exif_transpose(original).convert("RGBA")
        canvas = Image.new("RGB", raw.size, "white")
        canvas.paste(raw, mask=raw.getchannel("A"))
        if detail:
            x, y, u, v = _frame(detail)
            patch = canvas.crop(
                (
                    math.floor(x * canvas.width),
                    math.floor(y * canvas.height),
                    math.ceil(u * canvas.width),
                    math.ceil(v * canvas.height),
                )
            )
            patch.thumbnail((DETAIL_SIDE, DETAIL_SIDE), Image.Resampling.LANCZOS)
            patch.save(out["detail"])
        canvas.thumbnail((MAX_SIDE, MAX_SIDE))
        canvas.save(out["full"])
        return f"原图 {raw.width} × {raw.height} 像素，已按照片方向校正。"


def _pdf(path, folder, number, detail, files, warnings):
    """渲染指定的真实页号或前六页，直接在 PDF 坐标中高分辨率重绘局部。"""
    import pypdfium2 as pdfium
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo

    lines = []
    with pdfium.PdfDocument(str(path)) as pdf:
        if not len(pdf) or number is not None and not 1 <= number <= len(pdf):
            raise ValueError(f"PDF 共 {len(pdf)} 页，请使用从 1 开始的有效页码。")
        if len(pdf) > 1 and number is None and detail:
            raise ValueError("多页 PDF 请先通过 --pdf-page 指定要放大的原页。")
        if number is None and len(pdf) > MAX_PAGES:
            warnings.append(f"仅预览前 {MAX_PAGES} 页。可用 --pdf-page 选择其他原页。")
        selected = [number] if number else range(1, min(len(pdf), MAX_PAGES) + 1)
        for n in selected:
            page = pdf[n - 1]
            w, h = page.get_size()
            if not all(math.isfinite(s) and s > 0 for s in [w, h]):
                raise ValueError(f"第 {n} 页没有有效尺寸。")
            scale = min(MAX_SIDE / max(w, h), 3)
            info = PngInfo()
            info.add_text("cad_pdf_page", str(n))
            info.add_text("cad_pdf_mm", f"{w * 25.4 / 72:.5f} {h * 25.4 / 72:.5f}")
            target = _file(folder, f"page-{n}")
            page.render(scale=scale).to_pil().save(target, "PNG", pnginfo=info)
            files.append(target)
            layer = page.get_textpage()
            text = layer.get_text_range().strip()[:3600]
            lines.append(f"第 {n} 页，共 {len(pdf)} 页。" + (text or "无文字层，请看预览。"))
            if detail:
                x, y, u, v = _frame(detail["frame"])
                factor = min(12 * scale, MAX_SIDE / max(w * (u - x), h * (v - y)))
                if min(w * (u - x), h * (v - y)) * factor < 2:
                    raise ValueError("局部选框过小。")
                crop = (x * w, (1 - v) * h, (1 - u) * w, y * h)
                patch = page.render(scale=factor, crop=crop).to_pil()
                patch.thumbnail((DETAIL_SIDE, DETAIL_SIDE), Image.Resampling.LANCZOS)
                patch.save(detail["image"], "PNG")
            layer.close()
            page.close()
    return "\n".join(lines)


def _cad(path, target, dimensions):
    """仅预览模型空间，提取标注和实体类型，不展开外部图片。DWG 转换在临时目录完成。"""
    import ezdxf
    from ezdxf.addons.drawing.config import Configuration, ImagePolicy
    from ezdxf.addons.drawing.matplotlib import qsave
    from checks import cad_dimension

    with tempfile.TemporaryDirectory() as d:
        if path.suffix.lower() == ".dwg":
            tool = shutil.which("dwg2dxf")
            if not tool:
                raise ValueError("请安装 LibreDWG 的 dwg2dxf，或把同一图纸导出为 DXF、PDF。")
            output = Path(d) / "plan.dxf"
            subprocess.run(
                [tool, "-o", str(output), str(path.resolve())],
                cwd=d,
                capture_output=True,
                check=True,
                timeout=90,
            )
            path = output
        doc = ezdxf.readfile(path)
        ms = doc.modelspace()
        types = Counter(e.dxftype() for e in ms)
        if not types:
            raise ValueError("模型空间为空，请确认图纸是否位于布局。")
        text = []
        for item in ms:
            if item.dxftype() in {"TEXT", "MTEXT", "ATTRIB"} and len(text) < 140:
                text.append(item.plain_text())
            elif item.dxftype() == "DIMENSION":
                row = cad_dimension(item)
                dimensions.append(row)
                if len(text) < 140:
                    text.append(f"标注 {row['text']} 量测 {row.get('measured', '待核')}")
                if len(dimensions) >= 500:
                    break
        qsave(
            ms,
            target,
            bg="#ffffff",
            fg="#121d2e",
            dpi=190,
            config=Configuration(image_policy=ImagePolicy.IGNORE),
        )
        return f"模型空间，$INSUNITS = {doc.units}。{dict(types)}\n" + "\n".join(text)[:4000]


def inspect_drawing(path: Path, out: Path, pdf_page=None, detail=None) -> dict:
    """给每个整页分配独立的页号，局部图只供读数，不替换原图或加入导出页列表。"""
    from PIL import Image

    out.mkdir(parents=True, exist_ok=True)
    ext = path.suffix.lower()
    files, warnings, dimensions = [], [], []
    part = None
    if detail is not None:
        _frame(detail)
        part = {"frame": detail, "image": str(_file(out, "detail"))}
    if pdf_page is not None and ext != ".pdf":
        raise ValueError("--pdf-page 只用于 PDF。")
    if ext == ".pdf":
        kind = "pdf"
        text = _pdf(path, out, pdf_page, part, files, warnings)
    elif ext in {".png", ".jpg", ".jpeg", ".webp"}:
        kind = "image"
        files.append(_file(out, "image"))
        text = _image(path, {"full": files[0], "detail": part and part["image"]}, detail)
    elif ext in {".dwg", ".dxf"}:
        if part:
            raise ValueError("局部重绘只适用于 PDF 或图片。")
        kind = ext[1:]
        files.append(_file(out, "drawing"))
        text = _cad(path, files[0], dimensions)
        if any(row["status"] == "different" for row in dimensions):
            warnings.append("有手写标注与几何量测值不同，请核实比例、单位、取整和文字覆写。")
        if len(dimensions) == 500:
            warnings.append("只列出前 500 条尺寸标注。")
    else:
        raise ValueError("请选择 PNG、JPEG、WebP、PDF、DXF 或 DWG。")
    report = {
        "text": text,
        "measurements": dimensions,
        "images": list(map(str, files)),
        "warnings": warnings,
        "pages": [],
        "kinds": [kind] * len(files),
    }
    for i, f in enumerate(files, 1):
        with Image.open(f) as im:
            report["pages"].append(
                {"page": i, "size": list(im.size), "pdf_page": im.info.get("cad_pdf_page")}
            )
    if part:
        with Image.open(part["image"]) as im:
            part["size"] = list(im.size)
        w, h = report["pages"][0]["size"]
        x, y, u, v = _frame(detail)
        part["box_in_preview"] = [math.floor(x * w), math.floor(y * h), math.ceil(u * w), math.ceil(v * h)]
        report["detail"] = part
    return report


def source_pages(path: Path) -> list[str]:
    """只嵌入重绘的 PNG 像素，不把元数据、绘图文件或本机路径写到 HTML。"""
    with tempfile.TemporaryDirectory() as temp:
        report = inspect_drawing(path, Path(temp))
        if report["warnings"]:
            print("\n".join(report["warnings"]), file=sys.stderr)
        return [
            "data:image/png;base64," + base64.b64encode(Path(p).read_bytes()).decode("ascii")
            for p in report["images"]
        ]
