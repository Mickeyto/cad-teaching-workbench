"""从实体提取尺寸证据，逐项比较图纸标注。重建实验仅修改已有数值字段。"""

from __future__ import annotations

from copy import deepcopy
from math import isclose, isfinite, pi
import re

from measure import items, number


def cad_dimension(item):
    """保留原单位。可解析的覆写数字与几何量取对照，公差、比例及复合文字交由读图者确认。"""
    text = item.dxf.get("text", "")
    dim_type = int(item.dxf.dimtype) & 15
    row = {"handle": item.dxf.handle, "type": dim_type, "text": text, "status": "review"}
    try:
        measured = float(item.get_measurement())
    except (ValueError, TypeError, ArithmeticError, NotImplementedError, AttributeError):
        return row
    if not isfinite(measured):
        return row
    row["measured"] = measured
    if dim_type not in {0, 1, 3, 4}:
        return row
    if text in {"", "<>"}:
        row["status"] = "automatic"
        return row
    match = re.fullmatch(r"\s*(?:%%c|[Ø⌀ΦR])?\s*([+-]?\d+(?:\.\d+)?)\s*(?:mm)?\s*", text, re.I)
    if match:
        row["override"] = float(match[1])
        if not isfinite(row["override"]):
            del row["override"]
            return row
        if abs(row["override"] - measured) > 1e-5:
            row["status"] = "different"
    return row


def circles(body):
    """完整圆边来自内核，避免把倒角、圆弧或离散网格误判成可测孔径。"""
    from build123d import GeomType

    result = []
    for edge in body.edges():
        if edge.geom_type == GeomType.CIRCLE and isclose(edge.length, 2 * pi * edge.radius, rel_tol=1e-6):
            circle = edge.geom_adaptor().Circle()
            d = circle.Axis().Direction()
            result.append({
                "center": [round(float(x), 6) for x in edge.arc_center],
                "axis": [round(float(x), 8) for x in (d.X(), d.Y(), d.Z())],
                "radius": round(float(edge.radius), 6),
            })
    return result


# 仅限规格内的几何字段，不解析脚本或 Python 表达式。
_FIELDS = {"features", "components", "width", "thickness", "bends", "straights", "k_factor",
           "wall_height", "slab_thickness", "cut_height", "axes", "exterior_wall",
           "walls", "openings", "columns", "slab_openings", "extras", "outline", "sheet_metal"}


def _locate(data, path):
    if not isinstance(path, str) or len(path) > 120 or path.split(".")[0] not in _FIELDS:
        raise ValueError(f"需要明确的几何参数路径，收到 {path!r}。")
    node = data
    try:
        for key in path.split("."):
            parent = node
            if isinstance(parent, list) and key.isdecimal():
                key = int(key)
            elif not isinstance(parent, dict) or key in {"name", "guide", "questions"}:
                raise KeyError(key)
            node = parent[key]
    except (IndexError, KeyError, TypeError, ValueError) as exc:
        raise ValueError(f"规格里没有参数 {path}。") from exc
    number(node, path)
    return parent, key


def parameter(data, path):
    parent, key = _locate(data, path)
    return parent[key]


def label(value):
    if not isinstance(value, str) or not 0 < len(value.strip()) <= 100:
        raise ValueError("尺寸名称需要 1 到 100 字的文字。")
    return value.strip()


def inspect_dimensions(model, data):
    """将独立读出的图上数值与模型外形、参数或尺寸链比对，保留估读和存疑状态。"""
    rows = []
    for dim in items(data.get("dimension_checks", []), "dimension_checks", limit=120):
        if not isinstance(dim, dict):
            raise ValueError("dimension_checks 的每一项需要是对象。")
        name = label(dim.get("name"))
        kind = dim.get("source", "marked")
        if kind not in ("marked", "estimated", "assumed", "unclear"):
            raise ValueError(f"{name} 的 source 应为 marked、estimated、assumed 或 unclear。")
        target = dim.get("target")
        if not isinstance(target, str):
            raise ValueError(f"{name} 需要设置比对目标 target。")
        axis = {"size.x": 0, "size.y": 1, "size.z": 2}.get(target)
        actual = model["hi"][axis] - model["lo"][axis] if axis is not None else parameter(data, target)
        tol = number(dim.get("tolerance", 0.01), "公差")
        if tol < 0:
            raise ValueError("公差不能为负数。")
        value = None if kind == "unclear" and dim.get("value") is None else number(dim.get("value"), name)
        chain = [number(x, "尺寸链") for x in items(dim.get("chain", []), "chain", limit=40)]
        conflict = (value is not None and abs(actual - value) > tol + 1e-7) or (
            bool(chain) and abs(sum(chain) - (actual if value is None else value)) > tol + 1e-7)
        rows.append({"name": name, "actual": round(actual, 6), "value": value, "target": target,
                     "source": kind, "chain": chain, "tolerance": tol,
                     "status": "conflict" if conflict else "ok" if kind == "marked" else "review"})
    return rows


def experiments(data):
    """逐组生成独立的参数实验规格，不把原图答案和旧读数附在变体上。"""
    for exp in items(data.get("experiments", []), "experiments", limit=3):
        if not isinstance(exp, dict):
            raise ValueError("experiments 的每一项需要是对象。")
        name = label(exp.get("name"))
        paths = items(exp.get("targets"), "targets", 1, 20)
        base = parameter(data, paths[0])
        if any(parameter(data, path) != base for path in paths[1:]):
            raise ValueError(f"{name} 需要修改初值相同的一组参数。")
        values = [number(x, name) for x in items(exp.get("values"), "values", 1, 4)]
        if len(set([base, *values])) != len(values) + 1:
            raise ValueError(f"{name} 的试值应与原值不同且不能重复。")
        for value in values:
            copy = deepcopy({k: v for k, v in data.items() if k not in {
                "experiments", "dimension_checks", "guide", "questions", "preview_cut", "teaching_notes",
                "dimensions", "reference_dimensions", "centerlines"}})
            for path in paths:
                parent, key = _locate(copy, path)
                parent[key] = value
            copy["name"] = f"{data['name']} · {name} {value:g}"
            copy["teaching_notes"] = [f"尺寸实验。{name} 从 {base:g} 调至 {value:g}，与原图分开观察。"]
            yield name, base, value, copy
