"""装配实体保留独立拓扑与部件索引，投影则按整个装配一次消隐。"""

from build123d import Compound, Location
from checks import circles, label
from lessons import attach_lesson, mesh
from measure import items, point
from mechanics import build_steps
from orthography import views


def components_from_spec(data):
    """局部特征先完成实体运算，再用相同装配坐标系放置。"""
    parts = []
    for i, item in enumerate(items(data.get("components"), "components", 2, 36), 1):
        if not isinstance(item, dict):
            raise ValueError(f"第 {i} 个部件需要名称和特征。")
        name = label(item.get("name"))
        features = items(item.get("features"), "features", 1)
        _, body = next(build_steps(features, [len(features)]))
        origin = point(item.get("origin", [0, 0, 0]), 3, "装配基点")
        angles = point(item.get("rotation", [0, 0, 0]), 3, "旋转角")
        placed = body.moved(Location(origin, angles))
        parts.append((name, placed, item.get("explode")))
    return parts


def components_from_step(shape):
    """保留 STEP 在装配空间中的位置。没有名称时给稳定的序号。"""
    def leaf_names(item, inherited=""):
        name = getattr(item, "label", "") or inherited
        if item.children:
            for child in item.children:
                yield from leaf_names(child, name)
        else:
            for _ in item.solids():
                yield name

    names = list(leaf_names(shape))
    solids = shape.solids()
    parts = []
    for i, solid in enumerate(solids):
        name = getattr(solid, "label", "") or (names[i] if len(names) == len(solids) else "")
        if not name or name.upper() in {"SOLID", "COMPOUND"}:
            name = f"零件 {i + 1:02d}"
        parts.append((str(name)[:100], solid, None))
    return parts


def export_components(compound, path):
    """用 STEP 字符串转义写入部件名，避免 CAD 库以西欧字符集转写中文。"""
    from build123d import export_step

    parts = [(child, child.label, f"CAD_COMPONENT_{i:03d}") for i, child in enumerate(compound.children)]
    try:
        for child, _, key in parts:
            child.label = key
        if not export_step(compound, str(path)):
            raise ValueError("装配 STEP 导出失败。")
    finally:
        for child, name, _ in parts:
            child.label = name
    raw = path.read_bytes()
    for _, name, key in parts:
        value = name.encode("utf-16-be").hex().upper().encode("ascii")
        raw = raw.replace(b"'" + key.encode("ascii") + b"'", b"'\\X2\\" + value + b"\\X0\\'")
    path.write_bytes(raw)


def _check_interference(parts):
    boxes = []
    for i, (name, body, _) in enumerate(parts):
        if not body.is_valid or len(body.solids()) != 1 or body.volume <= 1e-6:
            raise ValueError(f"装配部件 {name} 需要一个有效实体。")
        box = body.bounding_box()
        for j, other in enumerate(boxes):
            if any(min(u, v) - max(x, y) <= 1e-6
                   for u, v, x, y in zip(box.max, other.max, box.min, other.min)):
                continue
            common = body.intersect(parts[j][1])
            shared = sum(s.volume for s in common or [] if hasattr(s, "volume"))
            if shared > 1e-6:
                raise ValueError(f"{parts[j][0]} 与 {name} 发生实体干涉，重叠约 {shared:.4g} mm³。")
        boxes.append(box)
    return boxes


def assembly_lesson(data, parts, *, imported=False):
    """爆炸方向独立于装配位置，禁止以相交后布尔融合的结果替换多个部件。"""
    items(parts, "装配部件", 2, 36)
    boxes = _check_interference(parts)
    for name, part, _ in parts:
        part.label = name
    compound = Compound(children=[s for _, s, _ in parts])
    if not compound.is_valid:
        raise ValueError("装配体拓扑无效。")
    if data.get("projection", "first") not in ("first", "third"):
        raise ValueError("projection 应为 first 或 third。")
    third = data.get("projection") == "third"
    box = compound.bounding_box()
    notes = [*data.get("teaching_notes", []), "部件分开显示用于读图。爆炸方向不代表经过验证的装拆路径。"]
    model = {"name": data["name"], "spec": None if imported else data, "notes": notes,
             "lo": list(box.min), "hi": list(box.max), "volume": round(compound.volume, 6),
             "third": third, "vertices": [], "faces": [], "tags": [], "components": [], "circles": [],
             "views": views(compound, third, None)}
    stages = []
    reference = boxes[0].center()
    for i, (name, body, explode) in enumerate(parts):
        if explode is None:
            difference = list(boxes[i].center() - reference)
            axis = max(range(3), key=lambda j: abs(difference[j]))
            if max(map(abs, difference)) < 1e-7:
                axis = 2
            explode = [0., 0., 0.]
            if i:
                explode[axis] = (1 if difference[axis] >= 0 else -1) * max(box.size) * (0.6 + 0.35 * i)
        explode = point(explode, 3, "爆炸位移")
        geometry = mesh(body)
        start = len(model["vertices"])
        model["vertices"].extend(geometry["vertices"])
        model["faces"].extend([[start + int(k) for k in face] for face in geometry["faces"]])
        model["tags"].extend([i] * len(geometry["faces"]))
        model["circles"].extend(circles(body))
        model["components"].append({"name": name, "explode": list(explode), "volume": round(body.volume, 5),
                                    "size": list(boxes[i].size), "verticesUntil": len(model["vertices"]),
                                    "facesUntil": len(model["faces"])})
        stages.append((i + 1, name, f"第 {i + 1} 件。观察{name}与相邻实体的接触、间隙和遮挡。", body))
    if not any(any(p["explode"]) for p in model["components"]):
        raise ValueError("请至少给一个部件非零的爆炸位移。")
    attach_lesson(model, data, stages)
    return model, compound
