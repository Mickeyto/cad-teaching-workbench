"""用墙的局部坐标构造建筑教学平面。每个洞口属于唯一一段墙。"""

from __future__ import annotations

import math
from dataclasses import dataclass

from build123d import Polygon
from measure import items, number, point

CARDINAL = {"east": (1, 0), "west": (-1, 0), "north": (0, 1), "south": (0, -1)}


@dataclass(frozen=True)
class Wall:
    """保存墙体中心线，沿起点至终点为局部横轴，图上逆时针转九十度为正侧。"""

    start: tuple
    end: tuple
    thickness: float
    kind: str

    @property
    def length(self):
        """以中心线长度校验洞口净距。"""
        return math.dist(self.start, self.end)

    @property
    def vector(self):
        """返回由墙起点指向终点的单位向量。"""
        return tuple((b - a) / self.length for a, b in zip(self.start, self.end))

    def offsets(self, p):
        """返回点到起点的纵向距离和到中心线的有向垂距。"""
        ux, uy = self.vector
        x, y = (a - b for a, b in zip(p, self.start))
        return x * ux + y * uy, y * ux - x * uy


@dataclass(frozen=True)
class Opening:
    """记录单个门窗的平面位置、外形和可选的开启方向。"""

    kind: str
    at: tuple
    width: float
    height: float | None
    hinge: str | None
    swing: str | None


@dataclass(frozen=True)
class Placed:
    """把门窗净宽、门扇图例及开洞刀具统一到局部坐标。"""

    wall: int
    opening: Opening
    origin: tuple
    thickness: float
    direction: tuple

    def local(self, u, v):
        """按放置的单位向量把沿墙和垂墙的偏移换回平面点。"""
        return translate(self.origin, self.direction, u, v)


@dataclass(frozen=True)
class Column:
    """矩形柱以中心和两个边长定位。"""

    at: tuple
    size: tuple


@dataclass(frozen=True)
class Room:
    """存放房间的边界和可选文字中心点。"""

    name: str
    polygon: list
    label_at: tuple | None


@dataclass
class Layout:
    """归集同一层的墙段、门窗和注记，家具的几何由单独的局部构件表示。"""

    walls: list
    openings: list
    columns: list
    rooms: list
    furniture: bool


def translate(p, d, u, v):
    """在局部正交平面上平移距离 u、v。"""
    return p[0] + u * d[0] - v * d[1], p[1] + u * d[1] + v * d[0]


def _rect(r):
    """从两个对角点得到四个按边界次序排列的角点。"""
    x, y, u, v = point(r, 4, "rect")
    if min(u - x, v - y) <= 0:
        raise ValueError("rect 采用左下与右上坐标。")
    return [(x, y), (u, y), (u, v), (x, v)]


def _rows(data, key):
    """限制同类元素的个数，定位参数类型错误。"""
    fields = items(data.get(key, []), key)
    if not all(isinstance(x, dict) for x in fields):
        raise ValueError(f"{key} 每项需要是对象。")
    return fields


def parse_plan(data):
    """解析矩形轴网或独立墙段；两种表示均保留实际厚度和房间净边界。"""
    walls, openings, rooms, columns = [], [], [], []
    shell = data.get("exterior_wall")
    if shell is not None:
        axes = data.get("axes", {})
        if not isinstance(axes, dict) or not isinstance(shell, dict):
            raise ValueError("axes 和 exterior_wall 需要是对象。")
        size = [
            sum(number(s, f"axes.{key}", positive=True) for s in items(axes.get(key), "轴距", 1))
            for key in ("x", "y")
        ]
        t = number(shell.get("thickness", 240), "外墙厚", positive=True)
        if min(size) <= t:
            raise ValueError("外墙厚度不能超过最短轴距总长。")
        pts = _rect([0, 0, *size])
        walls.extend(Wall(a, b, t, "exterior") for a, b in zip(pts, pts[1:] + pts[:1]))
    for row in _rows(data, "walls"):
        kind = row.get("type", "interior")
        if kind not in ("exterior", "interior", "glass", "partition"):
            raise ValueError("墙体 type 请选择 exterior、interior、partition 或 glass。")
        base = 240 if kind == "exterior" else 120
        wall = Wall(
            point(row.get("from")),
            point(row.get("to")),
            number(row.get("thickness", base), "墙厚", positive=True),
            kind,
        )
        if wall.length < 0.01:
            raise ValueError("墙的起点和终点须不同。")
        walls.append(wall)
    if not walls and not data.get("outline"):
        raise ValueError("请指定外墙或楼板外皮 outline。")
    for row in _rows(data, "openings"):
        kind = row.get("type", "door")
        sizes = {"door": 900, "window": 1500, "opening": 900, "sliding_door": 1800, "double_door": 1500}
        if kind not in sizes:
            raise ValueError("无法识别门窗类型。")
        width = number(row.get("width", sizes[kind]), "净宽", positive=True)
        height = number(row["height"], "洞高", positive=True) if "height" in row else None
        openings.append(
            Opening(kind, point(row.get("at")), width, height, row.get("hinge"), row.get("swing"))
        )
    for row in _rows(data, "rooms"):
        name = row.get("name")
        if not isinstance(name, str) or not name.strip():
            raise ValueError("房间缺少名称。")
        pts = (
            _rect(row["rect"])
            if "rect" in row
            else [point(p) for p in items(row.get("polygon"), "polygon", 3)]
        )
        rooms.append(Room(name, pts, point(row["label_at"]) if "label_at" in row else None))
    raw = data.get("columns", [])
    if isinstance(raw, dict):
        size = point(raw.get("size"), field="柱截面", positive=True)
        columns = [Column(point(p), size) for p in items(raw.get("at"), "柱中心", 1)]
    else:
        columns = [
            Column(point(c.get("at")), point(c.get("size"), field="柱截面", positive=True))
            for c in _rows(data, "columns")
        ]
    return Layout(walls, openings, columns, rooms, bool(data.get("furniture")))


def _touch_extension(walls, index, p):
    """中心线在另一个墙端转角相接时延至墙外皮，丁字交接在主墙中心处结束。"""
    current = walls[index]
    values = [0]
    for j, w in enumerate(walls):
        if j == index or min(math.dist(w.start, p), math.dist(w.end, p)) > 1e-5:
            continue
        s, t = current.vector
        u, v = w.vector
        if abs(s * v - t * u) > 0.001:
            values.append(w.thickness / 2)
    return max(values)


def _wall_face(w, a, b):
    """按真实墙轴向及端部延伸量构造墙体脚印。"""
    h = w.thickness / 2
    return Polygon(
        *(
            translate(w.start, w.vector, x, y)
            for x, y in [(-a, -h), (w.length + b, -h), (w.length + b, h), (-a, h)]
        ),
        align=None,
    )


def _fuse(faces):
    """在拉高之前合并同层区域，重合部分不重复计入体积。"""
    if not faces:
        return None
    result = faces[0]
    for profile in faces[1:]:
        result = result + profile
    return result


def _place_opening(spec, index, opening):
    """用中心线共线条件和两侧剩余墙长验证门窗的唯一宿主。"""
    options = []
    half = opening.width / 2
    for j, wall in enumerate(spec.walls):
        u, v = wall.offsets(opening.at)
        if abs(v) < 1e-4 and u >= half - 1e-5 and u + half <= wall.length + 1e-5:
            p = translate(wall.start, wall.vector, u - half, 0)
            options.append(Placed(j, opening, p, wall.thickness, wall.vector))
    if len(options) != 1:
        raise ValueError(f"openings[{index}] 的洞口需要完整落在唯一一段墙上。")
    return options[0]


def _opening_cut(placed):
    """刀具略超墙厚，调用方用切除体积复核相邻构件没有被误切。"""
    w, h = placed.opening.width, placed.thickness / 2 + 0.05
    return Polygon(*(placed.local(x, y) for x, y in [(0, -h), (w, -h), (w, h), (0, h)]), align=None)


def _side(direction, key):
    """验证方位描述能确定铰接端或门扇转向。"""
    if key not in CARDINAL:
        raise ValueError("方位请用 east、west、north 或 south。")
    dot = sum(a * b for a, b in zip(direction, CARDINAL[key]))
    if abs(dot) < 1e-6:
        raise ValueError("指定方向与墙体位置不符。")
    return 1 if dot > 0 else -1


def hinge_at_start(placed):
    """把图面方位换算为局部的铰接端。"""
    return _side(placed.direction, placed.opening.hinge) < 0


def swing_side(spec, placed):
    """按墙体左法向推导门扇开启方向。"""
    u, v = spec.walls[placed.wall].vector
    return _side((-v, u), placed.opening.swing)
