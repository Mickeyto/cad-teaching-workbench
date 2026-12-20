"""等厚、等宽、平行折弯线的钣金。精确圆弧截面用于实体，K 因子用于中性层展开。"""

import math

from build123d import Edge, Face, Solid, Wire
from measure import items, number


def sheet_parameters(data):
    thickness = number(data.get("thickness"), "板厚", positive=True)
    width = number(data.get("width"), "板宽", positive=True)
    coefficient = number(data.get("k_factor"), "K 因子")
    if not 0 <= coefficient <= 1:
        raise ValueError("K 因子必须在 0 到 1 之间。")
    straights = [number(s, "切点间直段长度", positive=True)
                 for s in items(data.get("straights"), "直段", 2, 7)]
    bends = []
    current = 0
    n = len(straights) - 1
    for i, bend in enumerate(items(data.get("bends"), "折弯", n, n)):
        if not isinstance(bend, dict):
            raise ValueError("每道折弯需要角度和内半径。")
        angle = number(bend.get("angle"), "有向折弯角")
        radius = number(bend.get("radius"), "内半径", positive=True)
        if not 0.1 <= abs(angle) <= 180:
            raise ValueError("每处折弯的角度绝对值应在 0.1 到 180 度之间。")
        allowance = abs(math.radians(angle)) * (radius + coefficient * thickness)
        current += straights[i]
        bends.append({"angle": angle, "radius": radius, "length": allowance, "station": current + allowance/2})
        current += allowance
    return {"width": width, "thickness": thickness, "k": coefficient, "straights": straights, "bends": bends,
            "length": current + straights[-1]}


def folded_shape(sheet, count):
    """折弯前后保持中性层长度不变，板厚两侧使用同心圆弧。"""
    t, w = sheet["thickness"], sheet["width"]
    x = z = a = 0.
    outer, inner = [], []
    physical = 0.

    def edge_point(offset):
        return (x - offset * math.sin(a), -w/2, z + offset * math.cos(a))

    start = (edge_point(-t/2), edge_point(t/2))

    def straight(length):
        nonlocal x, z, physical
        physical += length
        ends = [edge_point(-t/2), edge_point(t/2)]
        x += length * math.cos(a)
        z += length * math.sin(a)
        outer.append(Edge.make_line(ends[0], edge_point(-t/2)))
        inner.append(Edge.make_line(edge_point(t/2), ends[1]))

    for i, step in enumerate(sheet["straights"]):
        straight(step)
        if i == len(sheet["bends"]):
            break
        bend = sheet["bends"][i]
        if i >= count:
            straight(bend["length"])
            continue
        beta = math.radians(bend["angle"])
        r = math.copysign(bend["radius"] + t/2, beta)
        physical += abs(beta*r)
        cx, cz = x - r*math.sin(a), z + r*math.cos(a)

        def pos(offset, f):
            return (cx + (r-offset)*math.sin(a+beta*f), -w/2, cz - (r-offset)*math.cos(a+beta*f))

        outer.append(Edge.make_three_point_arc(pos(-t/2, 0), pos(-t/2, .5), pos(-t/2, 1)))
        inner.append(Edge.make_three_point_arc(pos(t/2, 1), pos(t/2, .5), pos(t/2, 0)))
        x, _, z = pos(0, 1)
        a += beta

    sections = [*outer, Edge.make_line(edge_point(-t/2), edge_point(t/2)),
                *reversed(inner), Edge.make_line(start[1], start[0])]
    outline = Face(Wire(sections))
    if not outline.is_valid or not math.isclose(outline.area, t*physical, rel_tol=1e-6):
        raise ValueError("折弯后板料自交或轮廓无效，请检查直段、半径及折弯方向。")
    part = Solid.extrude(outline, (0, w, 0)).clean()
    if not part.is_valid or not math.isclose(part.volume, t*w*physical, rel_tol=1e-6):
        raise ValueError("折弯实体无效，请检查几何参数。")
    return part


def metal_stages(data):
    sheet = sheet_parameters(data)
    stages = [(1, "先看展开料", f"按中性层展开，长度约 {sheet['length']:.2f} mm。先找出每条折弯中心线。",
               folded_shape(sheet, 0))]
    for i, bend in enumerate(sheet["bends"]):
        stages.append((i + 2, f"第 {i + 1} 道折弯",
                       f"将后续板料转过 {bend['angle']:g}°，内弯半径为 {bend['radius']:g} mm。"
                       f"这一段折弯展开长约 {bend['length']:.2f} mm。",
                       folded_shape(sheet, i+1)))
    return sheet, stages


def export_blank(sheet, path):
    """毫米 1:1 展开轮廓、中心线和切点边界分层交付。"""
    import ezdxf

    doc = ezdxf.new("R2010", units=4, setup=True)
    ms = doc.modelspace()
    w, length = sheet["width"], sheet["length"]
    doc.layers.add("OUTLINE", color=7)
    doc.layers.add("TANGENT", color=8, linetype="DASHED")
    doc.layers.add("BEND_UP", color=5, linetype="CENTER")
    doc.layers.add("BEND_DOWN", color=1, linetype="CENTER")
    ms.add_lwpolyline([(0, 0), (length, 0), (length, w), (0, w)], close=True, dxfattribs={"layer": "OUTLINE"})
    for bend in sheet["bends"]:
        p, BA = bend["station"], bend["length"]
        layer = "BEND_UP" if bend["angle"] > 0 else "BEND_DOWN"
        ms.add_line((p, 0), (p, w), dxfattribs={"layer": layer})
        for x in [p-BA/2, p+BA/2]:
            ms.add_line((x, 0), (x, w), dxfattribs={"layer": "TANGENT"})
    doc.saveas(path)

def material_groups(sheet, model):
    """把成形面关联到最近的直段或弯曲段，供点选反查和局部透明观察。"""
    import numpy as np

    points = np.asarray(model["vertices"])[np.asarray(model["faces"])].mean(axis=1)[:, [0, 2]]
    distances, groups = [], []
    start = np.array([0., 0.])
    heading = 0.

    def tangent(a):
        return np.array([math.cos(a), math.sin(a)])

    for i, length in enumerate(sheet["straights"]):
        vector = tangent(heading)
        foot = start + np.clip((points - start) @ vector, 0, length)[:, None] * vector
        distances.append(np.linalg.norm(foot - points, axis=1))
        groups.append(i)
        start = start + length * vector
        if i == len(sheet["bends"]):
            break
        bend = sheet["bends"][i]
        beta = math.radians(bend["angle"])
        radius = bend["radius"] + sheet["thickness"] / 2
        sign = math.copysign(1, beta)
        angle = heading - sign*math.pi/2
        center = start - radius * tangent(angle)
        delta = points - center
        phi = (sign * (np.arctan2(delta[:, 1], delta[:, 0]) - angle)) % (2*math.pi)
        distances.append(np.where(phi <= abs(beta), abs(np.linalg.norm(delta, axis=1)-radius), np.inf))
        groups.append(i+1)
        start = center + radius * tangent(angle+beta)
        heading += beta
    return np.asarray(groups)[np.argmin(distances, axis=0)].tolist()
