"""把按原图识读的单层空间转换为分步实体，保留板、墙、洞口和水平剖切的空间关系。"""

from __future__ import annotations

import math
from dataclasses import dataclass

from build123d import Face, Part, Polygon, Pos, Rectangle, extrude
from measure import items
from mechanics import primitive
from plans import (
    _fuse,
    _opening_cut,
    _place_opening,
    _rect,
    _touch_extension,
    _wall_face,
    hinge_at_start,
    parse_plan,
    swing_side,
)


@dataclass
class Floor:
    """保存单层教学构件、每一步的封闭实体与同层的平面符号。"""

    stages: list
    plan: dict
    notes: list[str]


def _length(value, key: str, low: float, high: float) -> float:
    """校核层高、开洞标高等实长，避免无穷或越界尺寸进入内核。"""
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or not low <= value <= high
    ):
        raise ValueError(f"{key} 应在 {low:g} 到 {high:g} mm 之间。")
    return float(value)


def _footprint(data, exterior):
    """显式轮廓优先。仅在外围墙合成闭环时取其外皮作楼板，保留凹角。"""
    if data.get("outline") is not None:
        points = data["outline"]
        if (
            not isinstance(points, list)
            or len(points) < 3
            or any(not isinstance(p, list) or len(p) != 2 for p in points)
        ):
            raise ValueError("outline 需要至少三个二维点，沿外皮依次填写。")
        for p in points:
            for coordinate in p:
                _length(coordinate, "outline", -300000, 300000)
        # build123d 将嵌套列表展平为标量，必须逐点转为坐标元组，尤其要保留斜边的 Y 值。
        polygon = Polygon(*(tuple(point) for point in points), align=None)
        if not polygon.is_valid or polygon.area <= 0:
            raise ValueError("楼板外轮廓不能自交。")
        return polygon
    if exterior is None or len(exterior.faces()) != 1 or not exterior.faces()[0].inner_wires():
        raise ValueError("外墙没有围成闭环，请填写实际的楼板外轮廓 outline 或修正墙端。")
    return Face(exterior.faces()[0].outer_wire())


def _signs(placed, spec) -> list:
    """在水平切到的洞口内画窗框示意和有明确开向的门扇，保留空洞的几何意义。"""
    opening = placed.opening
    w = opening.width
    if opening.kind == "window":
        return [[placed.local(0, d), placed.local(w, d)] for d in (-28, 28)]
    if opening.kind not in ("door", "double_door") or not opening.swing:
        return []
    if opening.kind == "door" and not opening.hinge:
        return []
    side = swing_side(spec, placed)
    base = side * placed.thickness / 2
    leaves = (0, w) if opening.kind == "double_door" else (0 if hinge_at_start(placed) else w,)
    result = []
    for h in leaves:
        r = w / len(leaves)
        result.append([placed.local(h, base), placed.local(h, base + side * r)])
        result.append(
            [
                placed.local(
                    h + (1 if h == 0 else -1) * r * math.cos(t * math.pi / 48),
                    base + side * r * math.sin(t * math.pi / 48),
                )
                for t in range(25)
            ]
        )
    return result


def _openings(data: dict, spec, wall_height: float, cut_height: float, notes: list):
    """把每个门窗对准所属墙，校核宽度、高度和同墙洞口的三维相交。"""
    groups = {"doors": [], "windows": []}
    intervals, symbols, levels = [], [], []
    for i, opening in enumerate(spec.openings):
        raw = data["openings"][i]
        place = _place_opening(spec, i, opening)
        window = opening.kind == "window"
        key = "窗" if window else "门或洞口"
        sill = _length(raw.get("sill", 900 if window else 0), f"openings[{i}].sill", 0, wall_height)
        height = opening.height or (1500 if window else 2100)
        if "width" not in raw or opening.height is None or (window and "sill" not in raw):
            assumed = []
            if "width" not in raw:
                assumed.append(f"洞宽 {opening.width:g}")
            if opening.height is None:
                assumed.append(f"洞高 {height:g}")
            if window and "sill" not in raw:
                assumed.append(f"窗台高 {sill:g}")
            notes.append(f"第 {i + 1} 个{key}按教学假设取{'、'.join(assumed)} mm。")
        if sill + height > wall_height + 1e-6:
            raise ValueError(f"openings[{i}] 洞顶超过墙高，请核对窗台、洞高和墙高。")
        start = math.dist(place.origin, spec.walls[place.wall].start)
        end = start + opening.width
        for j, wall, a, b, low, high in intervals:
            if (
                place.wall == wall
                and min(end, b) > max(start, a) + 0.01
                and min(high, sill + height) > max(low, sill) + 0.01
            ):
                raise ValueError(f"openings[{i}] 与 openings[{j}] 在同一面墙上重叠。")
        intervals.append((i, place.wall, start, end, sill, sill + height))
        cutter = Pos(0, 0, sill) * extrude(_opening_cut(place), amount=height, dir=(0, 0, 1))
        groups["windows" if window else "doors"].append((i, cutter, opening.width * height * place.thickness))
        if sill < cut_height < sill + height:
            symbols.extend(_signs(place, spec))
        levels.append(
            {
                "at": opening.at,
                "width": opening.width,
                "kind": opening.kind,
                "sill": sill,
                "head": sill + height,
                "direction": place.direction,
            }
        )
    return groups, symbols, levels


def _rise(base, profile, height: float) -> Part:
    """把合并过的墙柱平面沿正 Z 拉高，保证新增材料与已有实体相接。"""
    raised = extrude(profile, amount=height, dir=(0, 0, 1))
    result = base + raised
    if not result.is_valid or len(result.solids()) != 1:
        raise ValueError("墙柱与楼板未接成一个实体，请核对楼板边界、各墙端点和单位。")
    return result


def _rooms(spec) -> list:
    """将已知房名放在图中给定的注记点或房间内部，避免用外接矩形估算面积。"""
    rooms = []
    for room in spec.rooms:
        face = Polygon(*room.polygon, align=None)
        if not face.is_valid or face.area <= 0:
            raise ValueError(f"{room.name} 的房间边界自交或为空。")
        position = room.label_at or tuple(face.faces()[0].center())[:2]
        if not face.faces()[0].is_inside((*position, 0)):
            raise ValueError(f"{room.name} 需提供位于室内的 label_at。")
        rooms.append({"name": room.name, "at": position})
    return rooms


def _slab(base, thickness, holes):
    """只从楼板扣掉矩形留洞，校核每个洞的完整体积，并保留连续的板面。"""
    body = extrude(base, amount=thickness, dir=(0, 0, -1))
    for i, rect in enumerate(items(holes, "slab_openings", limit=80)):
        ring = Polygon(*_rect(rect), align=None)
        cutter = extrude(ring, amount=thickness, dir=(0, 0, -1))
        carved = body - cutter
        if not math.isclose(body.volume - carved.volume, cutter.volume, rel_tol=1e-7, abs_tol=0.01):
            raise ValueError(f"slab_openings[{i}] 越出板边或与已有留洞重叠。")
        if not carved.is_valid or len(carved.solids()) != 1:
            raise ValueError(f"slab_openings[{i}] 切断楼板。")
        body = carved
    return body


def _extended(body, elements):
    """加入已知轮廓的楼梯、阳台或矮墙，允许构件彼此搭接，检查合并结果连通。"""
    additions = []
    for i, f in enumerate(items(elements, "extras", 1, 150)):
        if (
            not isinstance(f, dict)
            or f.get("op", "add") != "add"
            or f.get("type") not in ("box", "cylinder", "extrude")
        ):
            raise ValueError(f"extras[{i}] 请用 box、cylinder 或 extrude 添加构件。")
        shape = primitive(f)
        if not shape.is_valid or len(shape.solids()) != 1:
            raise ValueError(f"extras[{i}] 需要一个封闭的实体。")
        additions.append(shape)
    result = body.fuse(*additions).clean()
    if not result.is_valid or len(result.solids()) != 1 or result.volume <= body.volume:
        raise ValueError("extras 的楼梯、阳台或矮墙需要与楼板或墙体连成一个有效实体。")
    return result


def build_floor(data: dict) -> Floor:
    """从墙、楼板、柱和门窗逐步合并、切除，使用同一实体求真实的建筑水平剖面。"""
    spec = parse_plan(data)
    height = _length(data.get("wall_height", 2800), "wall_height", 300, 30000)
    slab = _length(data.get("slab_thickness", 120), "slab_thickness", 10, 1500)
    cut = _length(data.get("cut_height", min(1200, height / 2)), "cut_height", 1, height - 1)
    notes = ["本层以室内地面为 0。门窗按洞口建模，平面图上的门扇和窗框是示意符号。上方敞开便于看清房间。"]
    for key, label, value in (("wall_height", "墙高", height), ("slab_thickness", "楼板厚", slab)):
        if key not in data:
            notes.append(f"图中未提供{label}，教学假设为 {value:g} mm。")
    if spec.furniture:
        notes.append("furniture 字段内容仅按原图对照。要表现高度，可将有尺寸的构件写入 extras。")
    if any(w.kind == "glass" for w in spec.walls):
        notes.append("玻璃隔断按其位置和厚度做不透明示意。")
    if data.get("exterior_wall") is not None and "thickness" not in data["exterior_wall"]:
        notes.append("矩形外墙默认厚 240 mm，请按实图复核。")
    offset = 4 if data.get("exterior_wall") is not None else 0
    for i, raw in enumerate(data.get("walls") or []):
        if raw.get("height") is not None and raw["height"] != height:
            raise ValueError("本层墙体统一使用 wall_height，局部矮墙请用 extras 添加。")
        if "thickness" not in raw:
            notes.append(f"自定义墙段 {i + 1} 的厚度默认 {spec.walls[i + offset].thickness:g} mm。")
    walls = spec.walls
    outer, inner = [], []
    for i, w in enumerate(walls):
        face = _wall_face(w, _touch_extension(walls, i, w.start), _touch_extension(walls, i, w.end))
        (outer if w.kind == "exterior" else inner).append(face)
    envelope = _fuse(outer)
    base = _footprint(data, envelope)
    if "outline" not in data:
        notes.append("楼板边界按封闭外墙的外皮生成。")
    part = _slab(base, slab, data.get("slab_openings", []))
    stages = [
        ("slab", "先认地面范围", "把图纸平放。图上左右是开间方向，上下是进深方向。先看脚下这一层楼板。", part)
    ]
    if envelope is not None:
        part = _rise(part, envelope, height)
        stages.append(
            (
                "exterior",
                "沿外圈立起墙",
                f"沿最外圈的两条平行线走一圈。两线之间是墙厚，墙向上立起 {height:g} mm。",
                part,
            )
        )
    inner.extend(Pos(*c.at) * Rectangle(*c.size) for c in spec.columns)
    if inner:
        part = _rise(part, _fuse(inner), height)
        stages.append(
            ("inside", "看内部怎样分隔", "找出墙的转角和丁字交接。沿内墙走一遍，看看哪些空间被隔开。", part)
        )
    groups, symbols, levels = _openings(data, spec, height, cut, notes)
    for key, title, message in (
        (
            "doors",
            "找出人能走过的洞口",
            "看墙上的缺口。门洞从地面开起，上方通常还留着一段墙。圆弧表示平开门转过的范围。",
        ),
        (
            "windows",
            "比较窗与门的下沿",
            "转到正面看窗洞，窗台下方通常还有墙。水平切过窗洞，就能在平面图里看到缺口。",
        ),
    ):
        if not groups[key]:
            continue
        for i, cutter, expected in groups[key]:
            result = part - cutter
            if not math.isclose(part.volume - result.volume, expected, rel_tol=1e-5, abs_tol=0.01):
                raise ValueError(f"openings[{i}] 未完整切穿本墙或切到了相邻墙柱，请检查转角、位置与重叠。")
            if not result.is_valid or len(result.solids()) != 1:
                raise ValueError(f"openings[{i}] 使模型断开，请核对门窗范围。")
            part = result
        stages.append((key, title, message, part))
    elements = items(data.get("extras", []), "extras", limit=150)
    if elements:
        part = _extended(part, elements)
        stages.append(
            (
                "details",
                "对照局部构件",
                "与上一步对照，找出新增的细部。换到侧面，观察它们在地面以上还是以下。",
                part,
            )
        )
    plan = {
        "at": cut,
        "wallHeight": height,
        "slab": slab,
        "extended": bool(elements),
        "symbols": symbols,
        "rooms": _rooms(spec),
        "openings": levels,
    }
    return Floor(stages, plan, notes)
