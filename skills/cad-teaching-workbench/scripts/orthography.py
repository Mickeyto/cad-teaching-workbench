"""基于 build123d 正交消隐的教学投影，保留真实圆弧和模型绝对坐标。"""

from __future__ import annotations

import math
from collections import defaultdict

from build123d import GeomType, Keep, Plane, Vertex
from OCP.BRepTools import BRepTools_WireExplorer

VIEWS = {
    "front": ((0, -1, 0), (0, 0, 1)),
    "top": ((0, 0, 1), (0, 1, 0)),
    "left": ((-1, 0, 0), (0, 0, 1)),
    "right": ((1, 0, 0), (0, 0, 1)),
}
EPS = 1e-5


def _xy(point):
    """将内核的三维点序列化到视口的二维坐标。"""
    return [round(point.X, 5), round(point.Y, 5)]


def _entity(edge):
    """区分直线、圆弧和自由曲线，退化为直线的圆边按线段处理。"""
    p, q = _xy(edge.start_point()), _xy(edge.end_point())
    if edge.geom_type == GeomType.CIRCLE:
        c = _xy(edge.arc_center)
        radius = edge.radius
        extent = math.degrees(edge.length / radius)
        if extent > 360 - EPS:
            return [*c, round(radius, 5), 0, 360]
        start = edge.start_point()
        v = start - edge.arc_center
        tangent = edge.tangent_at(0)
        if v.X * tangent.Y - v.Y * tangent.X < 0:
            start = edge.end_point()
        theta = math.degrees(math.atan2(start.Y - edge.arc_center.Y, start.X - edge.arc_center.X)) % 360
        return [*c, round(radius, 5), round(theta, 5), round(extent, 5)]
    if edge.geom_type == GeomType.LINE or abs(edge.length - math.dist(p, q)) < 3 * EPS:
        return [p, q]
    return [_xy(v) for v in edge.positions(deflection=max(0.002, edge.length / 4000))]


def _union(ranges):
    """合并同一支持线上的重合、相邻线段，避免板厚两端产生双重描边。"""
    result = []
    for lo, hi in sorted(ranges):
        if result and result[-1][1] + 2 * EPS >= lo:
            result[-1] = (result[-1][0], max(hi, result[-1][1]))
        elif hi - lo > EPS:
            result.append((lo, hi))
    return result


def _uncovered(hidden, visible):
    """在重合区段只保留可见线，虚线限于未被实线覆盖的长度。"""
    for lo, hi in _union(hidden):
        for start, end in visible:
            if end <= lo + EPS:
                continue
            if start >= hi - EPS:
                break
            if start > lo + EPS:
                yield lo, start
            lo = max(lo, end)
        if hi > lo + EPS:
            yield lo, hi


def _drawing(shape, view, show_hidden):
    """独立处理各观察方向，隐线和可见线以二维支撑直线或圆分组。"""
    front, back = shape.project_to_viewport(*VIEWS[view], look_at=(0, 0, 0))
    drawing = {"visible": [], "hidden": []}
    groups = defaultdict(lambda: [[], []])
    arcs = defaultdict(lambda: [[], []])
    seen = set()
    for index, edges in enumerate([front, back if show_hidden else []]):
        for edge in edges:
            if edge.length <= EPS:
                continue
            data = _entity(edge)
            if not isinstance(data[0], list):
                x, y, r, start, span = data
                intervals = arcs[(x, y, r)][index]
                intervals.append((start, min(start + span, 360)))
                if start + span > 360 + EPS:
                    intervals.append((0, start + span - 360))
            elif len(data) == 2:
                (a, b), (c, d) = sorted(data)
                size = math.hypot(c - a, d - b)
                if size <= EPS:
                    continue
                u, v = (c - a) / size, (d - b) / size
                key = (round(u, 10), round(v, 10), round(-a * v + b * u, 5))
                groups[key][index].append((a * u + b * v, c * u + d * v))
            else:
                marker = min(repr(data), repr(data[::-1]))
                if marker not in seen:
                    drawing["hidden" if index else "visible"].append(data)
                    seen.add(marker)
    for (u, v, h), (vlines, hlines) in groups.items():
        known = _union(vlines)
        for group, intervals in [("visible", known), ("hidden", _uncovered(hlines, known))]:
            for a, b in intervals:
                drawing[group].append([[round(t * u - h * v, 5), round(t * v + h * u, 5)] for t in (a, b)])
    for (x, y, r), (solid, dashed) in arcs.items():
        known = _union(solid)
        for group, intervals in [("visible", known), ("hidden", _uncovered(dashed, known))]:
            for a, b in intervals:
                drawing[group].append([x, y, r, round(a, 5), round(b - a, 5)])
    if not drawing["visible"]:
        raise ValueError(f"{view} 方向未投影出实体。")
    return drawing


def _loop(wire):
    """沿封闭外轮廓或内环顺序采样，供 SVG 使用奇偶规则表达实心与孔隙。"""
    edges = wire.edges()
    if any(e.geom_type != GeomType.LINE for e in edges):
        return [_xy(p) for p in wire.positions(deflection=0.15)]
    # 布尔剖切后的顶点枚举顺序不保证相邻。按实际连通的边逐个取起点，避免填充跨过房间。
    walker = BRepTools_WireExplorer(wire.wrapped)
    points = []
    while walker.More():
        points.append(_xy(Vertex(walker.CurrentVertex())))
        walker.Next()
    if len(points) != len(edges):
        raise ValueError("未能遍历完整的水平剖面边界，请检查墙柱交接或调整切面高度。")
    return points


def _cut_floor(body, plan):
    """切除教学平面上方的部分，逐面提取剖到的墙柱区域。"""
    level = plan["at"]
    cropped = body.split(Plane.XY.offset(level), keep=Keep.BOTTOM)
    if not cropped:
        raise ValueError("请把水平切面移至墙、柱之间。")
    regions = []
    for face in cropped.faces():
        box = face.bounding_box()
        if abs(box.min.Z - level) < EPS and abs(box.max.Z - level) < EPS and face.normal_at().Z > 0.99:
            regions.append([_loop(w) for w in [face.outer_wire(), *face.inner_wires()]])
    if not regions:
        raise ValueError("水平切面未剖到墙或柱。")
    plan["materials"] = regions
    return cropped


def views(body, third: bool, plan: dict | None):
    """机械件按第一或第三角生成三视图，房屋以指定标高的水平剖面和立面为准。"""
    result = {}
    for view in ["front", "top", "right" if third else "left"]:
        obj = _cut_floor(body, plan) if plan and view == "top" else body
        result[view] = _drawing(obj, view, not plan)
    return result
