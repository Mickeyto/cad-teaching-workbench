"""把教学用毫米规格变成实体序列。所有特征按图纸顺序只构建一次。"""

from __future__ import annotations

import math

from build123d import Axis, Edge, Face, Plane, Solid, Wire
from measure import axis_index, items, number, point


def _direction(i, scale=1):
    """生成指定轴向的单位向量或拉伸位移。"""
    return tuple(scale if k == i else 0 for k in range(3))


def _xyz(i, along, perpendicular):
    """将垂直于孔轴的二维点还原为三维起点。"""
    v = list(perpendicular)
    v.insert(i, along)
    return tuple(v)


def _span(raw):
    """检查有方向的起止坐标，禁止无厚度的特征。"""
    lo, hi = point(raw, field="span")
    if lo >= hi:
        raise ValueError("span 终点须大于起点。")
    return lo, hi


def _box(f):
    """按体心与实长建立矩形料块，圆角只选沿 Z 轴的四条棱。"""
    sizes = point(f.get("size"), 3, "size", positive=True)
    center = point(f.get("center", [0, 0, 0]), 3)
    corner = tuple(c - s / 2 for c, s in zip(center, sizes))
    body = Solid.make_box(*sizes, Plane(origin=corner))
    if f.get("corner_radius"):
        r = number(f["corner_radius"], "corner_radius", positive=True)
        if 2 * r >= min(sizes[:2]):
            raise ValueError("圆角半径必须小于短边的一半。")
        body = body.fillet(r, body.edges().filter_by(Axis.Z))
    return body


def _cylinder(f):
    """用轴线中点定位圆柱，保证 Y 向孔与正面投影共轴。"""
    i = axis_index(f.get("axis", "z"))
    radius = number(f.get("diameter"), "diameter", positive=True) / 2
    length = number(f.get("length"), "length", positive=True)
    p = list(point(f.get("center", [0, 0, 0]), 3))
    p[i] -= length / 2
    return Solid.make_cylinder(radius, length, Plane(origin=p, z_dir=_direction(i)))


def _boundary(profile, index, at):
    """把二维闭合折线、三点圆弧或真圆放在指定坐标平面。"""
    if isinstance(profile, dict):
        p = point(profile.get("center"), field="圆心")
        r = number(profile.get("diameter"), "圆直径", positive=True) / 2
        return Wire.make_circle(r, Plane(origin=_xyz(index, at, p), z_dir=_direction(index)))
    loop = items(profile, "轮廓", 2, 4000)
    start = prev = _xyz(index, at, point(loop[0]))
    edges = []
    for node in loop[1:]:
        if isinstance(node, dict):
            via = _xyz(index, at, point(node.get("via"), field="圆弧经过点"))
            end = _xyz(index, at, point(node.get("end"), field="圆弧终点"))
            edges.append(Edge.make_three_point_arc(prev, via, end))
        else:
            end = _xyz(index, at, point(node))
            if math.dist(prev, end) > 1e-7:
                edges.append(Edge.make_line(prev, end))
        prev = end
    if math.dist(prev, start) > 1e-7:
        edges.append(Edge.make_line(prev, start))
    if len(edges) < 2:
        raise ValueError("轮廓无法闭合。")
    return Wire(edges)


def _extrude(f):
    """按外环扣除内环后拉伸，真圆保留为精确圆柱面。"""
    plane = f.get("plane", "xy")
    if plane not in ("xy", "xz", "yz"):
        raise ValueError("plane 应为 xy、xz 或 yz。")
    i = {"xy": 2, "xz": 1, "yz": 0}[plane]
    lo, hi = _span(f.get("span"))
    outer = _boundary(f.get("profile"), i, lo)
    inner = [_boundary(p, i, lo) for p in items(f.get("cutouts", []), "cutouts")]
    face = Face(outer, inner)
    if not face.is_valid or face.area <= 0:
        raise ValueError("轮廓自交、内环越界或面积无效。")
    return Solid.extrude(face, _direction(i, hi - lo))


def _revolve(f):
    """以 [轴向位置, 半径] 表示的封闭母线构造同轴台阶、锥面和中心孔。"""
    i = axis_index(f.get("axis", "z"))
    center = point(f.get("center", [0, 0, 0]), 3)
    line = []
    for node in items(f.get("profile"), "回转轮廓", 3):
        z, r = point(node)
        if r < 0:
            raise ValueError("回转轮廓半径不能为负数。")
        v = list(center)
        v[i] += z
        v[(i + 1) % 3] += r
        line.append(tuple(v))
    face = Face(Wire.make_polygon(line, close=True))
    if not face.is_valid or face.area <= 0:
        raise ValueError("回转轮廓有交叉或没有封闭面积。")
    angle = number(f.get("angle", 360), "angle", positive=True)
    if angle > 360:
        raise ValueError("回转角不能大于 360°。")
    return Solid.revolve(face, angle, Axis(center, _direction(i)))


def _finish(body, f):
    """用平行轴、中心所在坐标或棱边上的点选取需要倒角、圆角的棱。"""
    edges = body.edges()
    if f.get("axis") is not None:
        edges = edges.filter_by([Axis.X, Axis.Y, Axis.Z][axis_index(f["axis"])])
    if "at" in f:
        pins = [point(p, 3) for p in items(f["at"], "at", 1)]
        selected = []
        for p in pins:
            matches = [e for e in edges if e.distance_to(p) < 1e-5]
            if len(matches) != 1:
                raise ValueError("请用棱边内点精确选边，避免端点。")
            if matches[0] not in selected:
                selected.append(matches[0])
        edges = selected
    if not edges:
        raise ValueError("没有选中要加工的棱。")
    if f["type"] == "fillet":
        return body.fillet(number(f.get("radius"), "radius", positive=True), edges)
    return body.chamfer(number(f.get("length"), "length", positive=True), None, edges)


def _drill(body, f):
    """逐孔切除并校验实际体积变化，盲孔深度按直段计算，钻尖角可单独指定。"""
    i = axis_index(f.get("axis", "z"))
    r = number(f.get("diameter"), "diameter", positive=True) / 2
    points = [point(p, field="孔心") for p in items(f.get("positions"), "positions", 1)]
    if len(points) != len(set(points)):
        raise ValueError("重复孔位，请核对孔心。")
    box = body.bounding_box()
    low, high = tuple(box.min)[i], tuple(box.max)[i]
    through = f.get("through", True)
    if type(through) is not bool or (not through and f.get("span")):
        raise ValueError("through 需要布尔值，盲孔请用 depth 指定直段。")
    tip = 0
    sign = 1
    if through:
        lo, hi = _span(f["span"]) if f.get("span") is not None else (low - 1, high + 1)
    else:
        if f.get("from", "+") not in ("+", "-"):
            raise ValueError("盲孔 from 只能为 + 或 -。")
        sign = -1 if f.get("from", "+") == "+" else 1
        depth = number(f.get("depth"), "depth", positive=True)
        angle = number(f.get("tip_angle", 118), "tip_angle", positive=True)
        if angle > 180:
            raise ValueError("钻尖角应在 0 到 180 度之间。")
        tip = 0 if angle == 180 else r / math.tan(math.radians(angle / 2))
        start = number(f.get("start", high if sign < 0 else low), "start")
        lo, hi = sorted([start, start + sign * depth])
        if lo < low - 1e-5 or hi > high + 1e-5 or (lo - tip <= low if sign < 0 else hi + tip >= high):
            raise ValueError("盲孔穿出外形，请复核孔深、钻尖角或起点。")
    for j, p in enumerate(points, 1):
        cutter = Solid.make_cylinder(r, hi - lo, Plane(origin=_xyz(i, lo, p), z_dir=_direction(i)))
        if tip:
            end = _xyz(i, lo if sign < 0 else hi, p)
            cutter = cutter.fuse(Solid.make_cone(r, 0, tip, Plane(origin=end, z_dir=_direction(i, sign))))
        next_body = body.cut(cutter).clean()
        if body.volume - next_body.volume < 1e-7:
            raise ValueError(f"第 {j} 孔未切到材料，请检查孔心和深度。")
        if not through:
            surface = hi if sign < 0 else lo
            test = surface + sign * (depth + tip + 1e-4)
            if not any(s.is_inside(_xyz(i, test, p)) for s in next_body.solids()):
                raise ValueError(f"第 {j} 孔穿透了局部材料，无法作为盲孔。")
        body = next_body
    return body


def primitive(f):
    """按共同的世界坐标建立一个封闭体，供机械特征与建筑局部构件复用。"""
    kind = f.get("type")
    builders = {"box": _box, "cylinder": _cylinder, "extrude": _extrude, "revolve": _revolve}
    if kind not in builders:
        raise ValueError(f"不支持该特征 {kind}，可用平面轮廓拉伸或回转表达。")
    return builders[kind](f)


def _apply(current, f):
    """把一个有顺序的特征应用到工件，拒绝切空和没有实际变化的步骤。"""
    kind = f.get("type")
    if kind in ("hole", "fillet", "chamfer"):
        if current is None:
            raise ValueError("先建立实体，再钻孔或加工棱边。")
        return _drill(current, f) if kind == "hole" else _finish(current, f)
    tool = primitive(f)
    operation = f.get("op", "add")
    if operation == "add":
        return tool if current is None else current.fuse(tool).clean()
    if operation != "cut" or current is None:
        raise ValueError("op 只接受 add 或 cut，首个特征应加料。")
    result = current.cut(tool).clean()
    if current.volume - result.volume < 1e-7:
        raise ValueError("刀具未切到材料。")
    return result


def build_steps(features, checkpoints):
    """按顺序生成教学快照，组合步骤中的暂时分离件必须在下一个检查点前连成整体。"""
    body = None
    for i, f in enumerate(features, 1):
        if not isinstance(f, dict):
            raise TypeError(f"第 {i} 个特征应为对象。")
        try:
            body = _apply(body, f)
            if body is None or not body.is_valid or body.volume <= 1e-6:
                raise ValueError("当前步骤没有有效的实体。")
            if i in checkpoints:
                solids = body.solids()
                if len(solids) != 1:
                    raise ValueError("教学检查点需要一个连通实体。请先合并相接构件，或按部件单独出图。")
                yield i, solids[0]
        except (ValueError, RuntimeError, TypeError, AttributeError, IndexError) as exc:
            raise ValueError(f"第 {i} 个特征 {f.get('name', '')}。{exc}") from exc
