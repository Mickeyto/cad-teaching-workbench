"""用实际几何的中间状态解释图上特征。每个教学点都可以对应原图位置、一种观察方向和一处剖面。"""

from __future__ import annotations

import math

import numpy as np
from build123d import GeomType
from measure import items
from mechanics import build_steps
from OCP.BRep import BRep_Tool
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_IN
from OCP.TopLoc import TopLoc_Location


def mesh(body) -> dict:
    """保存闭合的有向三角网格，统一采用最终模型的世界坐标系。"""
    box = body.bounding_box()
    if not body.is_valid or body.volume <= 1e-6 or not body.solids():
        raise ValueError("中间步骤没有形成有效实体，请检查加料顺序和切除范围。")
    vertices, faces = body.tessellate(max(max(box.size) / 3000, 0.001), 0.075)
    if not faces:
        raise ValueError("无法生成有向三角面。")
    return {"vertices": [[round(float(x), 5) for x in p] for p in vertices], "faces": faces}


def _face_origins(shape, geometry, history: list) -> list[int]:
    """沿面法线在历次实体内外各采样一次，为三维点选和分步着色找出表面产生的阶段。"""
    if not history:
        return [0] * len(geometry["faces"])
    triangles = np.asarray(geometry["vertices"])[geometry["faces"]]
    vectors = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    sizes = np.linalg.norm(vectors, axis=1)
    centers = triangles.mean(axis=1)

    def classify(face, index: int) -> int:
        """从成品回溯到该面首次连续存在的步骤，曲面采样点先贴回精确几何。"""
        if sizes[index] <= 1e-12:
            return len(history)
        center = centers[index]
        if face.geom_type != GeomType.PLANE:
            center = np.asarray(tuple(face.closest_points(tuple(center))[0]))
        shift = vectors[index] / sizes[index] * 0.001
        inside, outside = gp_Pnt(*(center - shift)), gp_Pnt(*(center + shift))
        for i in range(len(history) - 1, -1, -1):
            test = history[i]
            test.Perform(inside, 1e-6)
            if test.State() != TopAbs_IN:
                return i + 1
            test.Perform(outside, 1e-6)
            if test.State() == TopAbs_IN:
                return i + 1
        return 0

    tags = []
    for face in shape.faces():
        poly = BRep_Tool.Triangulation_s(face.wrapped, TopLoc_Location())
        if poly is None:
            raise ValueError("有表面未生成三角网格，无法关联教学步骤，请检查细小特征。")
        count = poly.NbTriangles()
        if count < 1:
            continue
        start = len(tags)
        if face.geom_type == GeomType.PLANE and count <= 64:
            tags.extend([classify(face, k) for k in range(start, start + count)])
        else:
            # 圆柱面等曲面属于同一个连续特征，选面积最大的三角面避开缝边。
            best = start + int(np.argmax(sizes[start : start + count]))
            tags.extend([classify(face, best)] * count)
    if len(tags) != len(triangles):
        raise ValueError("网格与实体的面索引不一致，无法关联教学步骤。")
    return tags


def _explain(feature):
    """为没有指定讲解的机械特征生成与观察方向匹配的提示。"""
    kind = feature["type"]
    if kind == "hole":
        through = feature.get("through", True)
        name = ("分段孔" if feature.get("span") else "通孔") if through else "盲孔"
        prompt = f"沿 {feature.get('axis', 'z').upper()} 轴看 {len(feature['positions'])} 个直径 {feature['diameter']:g} mm 的孔。"
        prompt += "从侧面找出被遮挡的孔壁。" if through else f"直段深 {feature['depth']:g} mm。切开找出孔底。"
        return feature.get("name") or name, prompt
    title, tip = {
        "box": ("块体", "对照正面和上面的矩形，分别读出长度、高度和宽度。"),
        "cylinder": ("圆柱", "从轴向看圆，从侧面看矩形。"),
        "extrude": ("拉伸轮廓", "先看轮廓，再沿垂直方向比较拉伸厚度。"),
        "revolve": ("回转体", "比较沿轴线不同位置的半径，找出对应的台阶和斜面。"),
        "fillet": ("圆角", "对照上一步的尖角，找出圆弧在哪里与两面相切。"),
        "chamfer": ("倒角", "比较原来的尖角与切除后形成的小斜面。"),
    }[kind]
    if feature.get("op") == "cut":
        tip = "与上一步对照。切掉的材料留下了哪些新表面？"
    return feature.get("name") or title, tip


def _guide(data: dict) -> list:
    """限制点位和历程数量，避免把无关页面或任意脚本字段传给视图。"""
    guide = data.get("guide", [])
    if not isinstance(guide, list) or not all(isinstance(step, dict) for step in guide):
        raise ValueError("guide 应为包含教学点对象的数组。")
    if len(guide) > 14:
        raise ValueError("请将 guide 合并为 14 个以内的主要观察步骤。")
    return guide


def _waypoints(features, guide) -> list[int]:
    """机械课件允许合并多个小特征，始终保留最终完整几何。"""
    count = len(features)
    if guide:
        points = [s.get("after", i + 1) for i, s in enumerate(guide)]
        if (
            any(type(k) is not int or k < 1 or k > count for k in points)
            or points != sorted(set(points))
            or points[-1] != count
        ):
            raise ValueError(f"机械 guide.after 应按特征个数递增，最后一步须为 {count}。")
        return points
    if count <= 8:
        return list(range(1, count + 1))
    return [math.ceil(i * count / 8) for i in range(1, 9)]


def mechanical_stages(data):
    """将几何快照和导读检查点一一配对。"""
    features = items(data.get("features"), "features", 1)
    points = _waypoints(features, _guide(data))
    stages = []
    for n, shape in build_steps(features, points):
        title, tip = _explain(features[n - 1])
        stages.append((n, title, tip, shape))
    return stages


def _check_pin(step: dict) -> None:
    """原图定位点为整页左上起算的百分数，裁切框仅改变浏览区域。"""
    frame = step.get("frame", [0, 0, 100, 100])
    pin = step.get("pin")
    for value, length, key in [(frame, 4, "frame"), (pin, 2, "pin")]:
        if key == "pin" and value is None:
            continue
        if (
            not isinstance(value, list)
            or len(value) != length
            or not all(type(v) in (float, int) and 0 <= v <= 100 for v in value)
        ):
            raise ValueError(f"{key} 需要 {length} 个范围为 0 到 100 的百分比数值。")
    l, t, r, b = frame
    if min(r - l, b - t) <= 0 or (pin and not (l <= pin[0] <= r and t <= pin[1] <= b)):
        raise ValueError("原图定位点应在有效的 frame 区域内。")
    if type(step.get("page", 1)) is not int or step.get("page", 1) < 1:
        raise ValueError("page 从 1 开始，按实际嵌入的预览图顺序计数。")


def _check_text(value, name: str) -> str:
    """确保讲解、题干和选项是非空文本，以纯文本交给浏览器。"""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{name} 需要非空文字。")
    return value.strip()


def _check_cut(cut, model: dict) -> None:
    """导读和答题验证共用同一个切面约定，不允许切到模型边界以外。"""
    if cut is None:
        return
    if not isinstance(cut, list) or len(cut) != 2 or cut[0] not in ("x", "y", "z"):
        raise ValueError('剖切位置示例为 ["z", 1200]。')
    axis = "xyz".index(cut[0])
    if type(cut[1]) not in (int, float) or not model["lo"][axis] < cut[1] < model["hi"][axis]:
        raise ValueError("教学剖面必须在模型的外形范围内。")


def _questions(data: dict, model: dict) -> list:
    """校验单选题、自然数答案编号以及作答后用于验证的可选剖面。"""
    questions = data.get("questions", [])
    if not isinstance(questions, list):
        raise TypeError("questions 需要数组。")
    for q in questions:
        if (
            not isinstance(q, dict)
            or not isinstance(q.get("options"), list)
            or not 2 <= len(q["options"]) <= 4
        ):
            raise ValueError("每道练习需要 2 至 4 个选项。")
        if type(q.get("answer")) is not int or not 1 <= q["answer"] <= len(q["options"]):
            raise ValueError("answer 需要填写正确选项的序号，从 1 开始。")
        for line in [q.get("ask"), q.get("why"), *q["options"]]:
            _check_text(line, "题目、解释、选项")
        _check_cut(q.get("cut"), model)
        if "slice" in q and (not isinstance(q["slice"], bool) or not q.get("cut")):
            raise ValueError("练习的 slice 必须是布尔值，且需指定 cut。")
    return questions


def attach_lesson(model: dict, data: dict, stages: list) -> None:
    """把图片标记、提示和剖切坐标绑定到对应阶段，末步直接复用全模型。"""
    _check_cut(data.get("preview_cut"), model)
    guide = _guide(data)
    keys = [item[0] for item in stages]
    provided = {s.get("after", i + 1): s for i, s in enumerate(guide)}
    if len(provided) != len(guide) or not set(provided).issubset(keys):
        raise ValueError(f"guide.after 重复或没有对应的建模阶段，有效值为 {keys}。")
    steps = []
    history = []
    for index, (key, title, text, shape) in enumerate(stages):
        step = provided.get(key, {})
        _check_pin(step)
        view = step.get("view", "top" if "plan" in model else "front")
        if view not in model["views"]:
            raise ValueError(f"guide.view 请选择 {', '.join(model['views'])}。")
        _check_cut(step.get("cut"), model)
        item = {
            "after": key,
            "title": _check_text(step.get("title", title), "title"),
            "text": _check_text(step.get("text", text), "text"),
            "view": view,
            **{k: step[k] for k in ("pin", "page", "frame", "cut") if k in step},
        }
        if model.get("components"):
            item["assemblyCount"] = index + 1
        elif model.get("sheet"):
            if index + 1 < len(stages):
                box = shape.bounding_box()
                item["mesh"] = {**mesh(shape), "lo": list(box.min), "hi": list(box.max)}
        elif index + 1 < len(stages):
            item["mesh"] = mesh(shape)
            item["mesh"]["tags"] = _face_origins(shape, item["mesh"], history)
            history.append(BRepClass3d_SolidClassifier(shape.wrapped))
        else:
            model["tags"] = _face_origins(shape.solids()[0], model, history)
        steps.append(item)
    model.update(steps=steps, questions=_questions(data, model))


def validate_pages(model: dict) -> None:
    """阻止把定位点贴到不存在的原图上。"""
    pages = model.get("pages") or []
    for step in model.get("steps", []):
        if any(k in step for k in ("page", "pin", "frame")) and step.get("page", 1) > len(pages):
            raise ValueError("教学标记没有对应图片，请指定 --source，或删除无原图的 page、pin 与 frame。")
