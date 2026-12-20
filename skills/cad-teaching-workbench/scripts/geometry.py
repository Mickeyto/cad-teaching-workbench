"""将纯画法几何题作为可操作的条件集，保留多解，不伪造唯一零件。"""

from math import dist, radians, tan
from itertools import product

from measure import items, number, point


def inverse(data):
    """前视高度与俯视占地以 3 列、2 排为上限。若有侧视轮廓，同时检查可解性。"""
    front = items(data.get("front"), "主视轮廓", 1, 3)
    top = items(data.get("top"), "俯视占地", 1, 2)
    left = data.get("left")
    if left is not None:
        items(left, "左视轮廓", len(top), len(top))
    if any(type(x) is not int or x not in range(4) for x in front + (left or [])) or not any(front):
        raise ValueError("主、左视轮廓请给 0 到 3 之间的整数高度。")
    for row in top:
        items(row, "俯视图每一行", len(front), len(front))
        if any(type(x) is not int or x not in (0, 1) for x in row):
            raise ValueError("俯视占地用 0 和 1 表示。")
    ranges = [range(1, front[x] + 1) if v else (0,) for row in top for x, v in enumerate(row)]
    n = len(front)
    for cells in product(*ranges):
        if [max(cells[i::n]) for i in range(n)] == front and (
            left is None or [max(cells[i:i+n]) for i in range(0, len(cells), n)] == left
        ):
            return {"front": front, "top": top, "left": left}
    raise ValueError("在贴地叠放约束下，已知轮廓无解。请检查左右方向和高度。")


def lesson(data):
    exercise = data.get("exercise")
    if exercise == "space":
        points = [point(p, 3, "点坐标") for p in items(data.get("points"), "A、B、C", 3, 3)]
        if dist(*points[:2]) < 1e-7:
            raise ValueError("A 和 B 重合，无法求线段方向。")
        settings = {"points": points}
    elif exercise == "inverse":
        settings = inverse(data)
    elif exercise in {"sectionCurve", "intersection"}:
        radius = number(data.get("radius"), "竖柱半径", positive=True)
        offset = number(data.get("offset", 0), "偏移")
        settings = {"radius": radius, "offset": offset}
        if exercise == "sectionCurve":
            height = number(data.get("height"), "圆柱高度", positive=True)
            tilt = number(data.get("tilt", 0), "倾角")
            if abs(tilt) >= 90 or abs(offset) + radius * abs(tan(radians(tilt))) > height / 2:
                raise ValueError("当前只演示完整椭圆或圆，截面不能越过上下端面。")
            settings.update(height=height, tilt=tilt)
        else:
            other = number(data.get("second_radius"), "横柱半径", positive=True)
            settings["second_radius"] = other
    else:
        raise ValueError("请指定 space、sectionCurve、intersection 或 inverse。")
    return {"name": data["name"], "geometry": {"exercise": exercise, **settings},
            "notes": data.get("teaching_notes", []), "spec": data}
