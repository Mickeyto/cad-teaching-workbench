"""统一校验教学规格中的长度、点和方向，拦截缺失值与不可用的数值。"""

import math


def number(raw, field="坐标", *, positive=False):
    """排除真假值、非有限值和超过几何内核合理范围的规格。"""
    if type(raw) not in (int, float) or abs(raw) > 1e7 or not math.isfinite(raw) or (positive and raw <= 0):
        raise ValueError(f"{field} 需要" + ("正数" if positive else "有限数值") + "，单位 mm。")
    return float(raw)


def point(raw, dims=2, field="坐标", *, positive=False):
    """验证固定维数后转成元组，避免绘图库把嵌套列表错误地展开。"""
    if not isinstance(raw, (list, tuple)) or len(raw) != dims:
        raise ValueError(f"{field} 需要 {dims} 个数。")
    return tuple(number(v, field, positive=positive) for v in raw)


def items(raw, label, minimum=0, limit=500):
    """对几何参数的重复项约束类型和数目。"""
    if not isinstance(raw, list) or not minimum <= len(raw) <= limit:
        raise ValueError(f"{label} 需要 {minimum} 到 {limit} 个元素。")
    return raw


def axis_index(raw):
    """核对主轴方向并转换为 XYZ 次序的索引。"""
    if raw not in ("x", "y", "z"):
        raise ValueError("axis 应为 x、y 或 z。")
    return "xyz".index(raw)
