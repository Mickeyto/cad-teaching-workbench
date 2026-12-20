import earcut, {deviation} from 'three/src/extras/lib/earcut.js';

/** 计算有向面积，识别外环与内环方向。 */
function area(points) {
    return points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length];
        return sum + p[0] * q[1] - p[1] * q[0];
    }, 0) / 2;
}

/** 计算轮廓在指定方向上的边界。 */
export function extent(points, axis) {
    const coords = points.map(p => p[axis]);
    return [Math.min(...coords), Math.max(...coords)];
}

/** 判定一个内环起点是否被另一环包含，交点由独立线段检查处理。 */
function contains(loop, [x, y]) {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const [a, b] = loop[i], [c, d] = loop[j];
        if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
    }
    return inside;
}

/** 计算第三点位于有向线段的哪一侧。 */
function side(a, b, p) {
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

/** 拒绝相切、自交、嵌套孤岛、多视图和开放线段，避免三角化自动修补成错误板件。 */
export function validate(loops) {
    if (!loops.length) throw Error('没有找到轮廓，请调整阈值或选择清晰的单视图。');
    if (loops.length > 80 || loops.flat().length > 3200) throw Error('图形过于复杂，请裁出单个零件轮廓，或交给技能读图。');
    for (const loop of loops) {
        if (loop.length < 3 || !loop.flat().every(Number.isFinite) || Math.abs(area(loop)) < 1e-7) {
            throw Error('轮廓退化或自交，请检查尺寸和边线。');
        }
    }
    loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    const edges = [];
    loops.forEach((loop, index) => {
        if (index && (!contains(loops[0], loop[0]) || loops.slice(1, index).some(l => contains(l, loop[0])))) {
            throw Error('检测到分离图形或多层嵌套。请只保留一个外轮廓和内部通孔。');
        }
        if ((area(loop) > 0) !== (index === 0)) loop.reverse();
        loop.forEach((a, i) => {
            const b = loop[(i + 1) % loop.length];
            if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) throw Error('轮廓中有重复顶点。');
            for (const [c, d] of edges) {
                if (c === b || d === a) continue;
                if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0])
                    || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
                if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) {
                    throw Error('轮廓有交点或接触，请检查孔位与边线。');
                }
            }
            edges.push([a, b]);
        });
    });
    return loops;
}

/** 对像素边界做折线简化，以迭代代替深递归。 */
function simplify(points) {
    const keep = new Set([0]), end = points.length;
    points.push(points[0]);
    const stack = [[0, end]];
    while (stack.length) {
        const [start, last] = stack.pop();
        const a = points[start], b = points[last];
        const dx = b[0] - a[0], dy = b[1] - a[1], denom = dx * dx + dy * dy || 1;
        let maxError = 1.45, split;
        for (let i = start + 1; i < last; i++) {
            const x = points[i][0] - a[0], y = points[i][1] - a[1];
            const t = Math.min(1, Math.max(0, (dx * x + dy * y) / denom));
            const error = (x - t * dx) ** 2 + (y - t * dy) ** 2;
            if (error > maxError) {
                maxError = error;
                split = i;
            }
        }
        if (split !== undefined) {
            keep.add(split);
            stack.push([start, split], [split, last]);
        }
    }
    return points.filter((_, i) => keep.has(i));
}

/** 仅将径向残差在像素容差内的环拟合成圆，线稿模式按笔画中心估算半径。 */
function roundProfile(ring, inside) {
    const [x0, x1] = extent(ring, 0), [y0, y1] = extent(ring, 1);
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    const radius = (x1 - x0 + y1 - y0) / 4;
    if (radius < 6 || Math.abs(x1 - x0 - y1 + y0) > 2) return null;
    /** 检查全圈半径，防止把方槽、开口孔或椭圆当作圆孔。 */
    const fits = (path, r) => path.every(p => Math.abs(Math.hypot(p[0] - x, p[1] - y) - r) < Math.max(1.7, r * 0.007));
    if (!fits(ring, radius)) return null;
    let r = radius;
    if (inside) {
        const [a, b] = extent(inside, 0);
        if (!fits(inside, (b - a) / 2)) return null;
        r = (radius + (b - a) / 2) / 2;
    }
    const points = Array.from({length: 96}, (_, i) => [x + r * Math.cos(i * Math.PI / 48), y + r * Math.sin(i * Math.PI / 48)]);
    points.circle = {center: [x, y], diameter: r * 2};
    return points;
}

/** 追踪二值图的有向边。线稿按每道闭合笔画配对，黑色实心剪影保留白色孔环。 */
export function trace({width: w, height: h, data}, threshold, filled) {
    const stride = w + 2, mask = new Uint8Array(stride * (h + 2));
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const k = (y * w + x) * 4;
            mask[(y + 1) * stride + x + 1] = data[k] * 0.299 + data[k + 1] * 0.587 + data[k + 2] * 0.114 < threshold;
        }
    }
    // 斜线的相邻像素可能仅角点相接，补齐四连通路径，避免同一点有两个后继。
    for (let p = stride; p < mask.length - stride - 1; p++) {
        if (mask[p] && mask[p + stride + 1] && !mask[p + 1] && !mask[p + stride]) mask[p + 1] = 1;
        if (mask[p + 1] && mask[p + stride] && !mask[p] && !mask[p + stride + 1]) mask[p] = 1;
    }
    const next = new Map();
    for (let i = stride; i < mask.length - stride; i++) {
        if (!mask[i]) continue;
        if (!mask[i - stride]) next.set(i, i + 1);
        if (!mask[i + 1]) next.set(i + 1, i + 1 + stride);
        if (!mask[i + stride]) next.set(i + 1 + stride, i + stride);
        if (!mask[i - 1]) next.set(i + stride, i);
        if (next.size > 100000) throw Error('细节过多，请裁剪并去掉尺寸文字。');
    }
    const outlines = [], insideStroke = [];
    for (const start of next.keys()) {
        const ring = [];
        let p = start;
        while (next.has(p)) {
            ring.push([p % stride - 1, 1 - Math.floor(p / stride)]);
            const q = next.get(p);
            next.delete(p);
            p = q;
        }
        if (start !== p || ring.length < 12) continue;
        const signed = area(ring);
        if (Math.abs(signed) < Math.max(12, w * h / 70000)) continue;
        if (Math.abs(signed) >= w * h * 0.995) throw Error('图像几乎全黑，请保留轮廓周围的白边。');
        if (ring.length > 20000) throw Error('轮廓太复杂，请去掉尺寸标注，裁出单个零件。');
        if (!filled && signed > 0) insideStroke.push(ring);
        else outlines.push(ring);
        if (outlines.length > 80 || insideStroke.length > 80) throw Error('轮廓太多，请裁出单个零件。');
    }
    if (!filled && outlines.length !== insideStroke.length) {
        throw Error('检测到未闭合的描边，请修补断线。如果图形是实心的，请切换到黑色实心剪影。');
    }
    outlines.sort((a, b) => Math.abs(area(a)) - Math.abs(area(b)));
    return validate(outlines.map(ring => {
        const i = insideStroke.findIndex(stroke => contains(ring, stroke[0]));
        if (!filled && i < 0) throw Error('无法配对内外描边，请核对轮廓闭合性。');
        const inner = filled ? null : insideStroke.splice(i, 1)[0];
        return roundProfile(ring, inner) || simplify(ring);
    }));
}

/** 两个 DXF 端点在原始图纸单位内是否重合。 */
function same(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
}

/** 仅接收平面 ASCII DXF 轮廓，按 INSUNITS 给出毫米宽度建议。 */
export function dxf(text) {
    const lines = text.trim().split(/\r?\n/).map(s => s.trim());
    let type, fields, inside = false, factor = null;
    const loops = [], segments = [];
    /** 读取当前实体的一项必要数值。 */
    function value(key, index = 0) {
        const raw = fields[key]?.[index];
        if (!raw || !Number.isFinite(Number(raw))) throw Error('DXF 的几何数据不完整。');
        return Number(raw);
    }
    /** 将每个图元还原为一条完整曲线或待拼接路径。 */
    function flush() {
        if (!type) return;
        if ([30, 31, 38, 39, 42, 210, 220].some(key => fields[key]?.some(Number))
            || (fields[230] && value(230) !== 1)) {
            throw Error('仅支持 XY 平面轮廓，请将带凸度的多段线炸开成直线和圆弧。');
        }
        if (!['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE'].includes(type)) {
            throw Error('包含 ' + type.slice(0, 24) + '，请导出无标注的单个闭合轮廓或用技能读图。');
        }
        const x = value(10), y = value(20);
        if (type === 'LINE') segments.push([[x, y], [value(11), value(21)]]);
        if (type === 'LWPOLYLINE') {
            const ring = fields[10].map((_, i) => [value(10, i), value(20, i)]);
            if (same(ring[0], ring.at(-1))) {
                ring.pop();
                loops.push(ring);
            } else if (Number(fields[70]?.[0]) & 1) loops.push(ring);
            else segments.push(ring);
        }
        if (type === 'CIRCLE' || type === 'ARC') {
            const r = value(40), full = type === 'CIRCLE';
            const start = full ? 0 : value(50);
            const delta = full ? 360 : ((value(51) - start) % 360 + 360) % 360;
            if (r <= 0 || !delta) throw Error('圆或圆弧的尺寸无效。');
            const count = Math.max(2, Math.ceil(delta / 3.75));
            const ring = Array.from({length: count + (full ? 0 : 1)}, (_, i) => {
                const t = (start + delta * i / count) * Math.PI / 180;
                return [x + r * Math.cos(t), y + r * Math.sin(t)];
            });
            if (full) {
                ring.circle = {center: [x, y], diameter: 2 * r};
                loops.push(ring);
            } else segments.push(ring);
        }
        if (segments.length + loops.length > 1500) throw Error('图元过多，请单独导出轮廓图层。');
    }
    for (let i = 0; i < lines.length - 1; i += 2) {
        const code = lines[i], item = lines[i + 1];
        if (!inside) {
            if (item === '$INSUNITS' && lines[i + 2] === '70') {
                factor = ({1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000})[Number(lines[i + 3])] || null;
            }
            if (code === '2' && item === 'ENTITIES') inside = true;
        } else if (code === '0') {
            flush();
            if (item === 'ENDSEC') break;
            type = item;
            fields = Object.create(null);
        } else if (fields) (fields[code] ??= []).push(item);
    }
    while (segments.length) {
        const path = segments.pop();
        while (!same(path[0], path.at(-1))) {
            const index = segments.findIndex(p => same(p[0], path.at(-1)) || same(p.at(-1), path.at(-1)));
            if (index < 0) throw Error('线段未闭合，请连接端点并清除中心线和尺寸线。');
            const [edge] = segments.splice(index, 1);
            if (!same(edge[0], path.at(-1))) edge.reverse();
            path.push(...edge.slice(1));
        }
        path.pop();
        loops.push(path);
    }
    if (!inside) throw Error('未找到 ASCII DXF 实体段，请另存为文本 DXF。');
    return {loops: validate(loops), factor};
}

/** 等厚板侧投影。按投影方向查找最前面的棱，通孔投影只留虚线。 */
function profileView(loops, axis, sign, height) {
    const [min, max] = extent(loops[0], axis).map(x => x * sign).sort((a, b) => a - b);
    const visible = [[[min, 0], [max, 0], [max, height], [min, height], [min, 0]]], hidden = [];
    const lines = new Map();
    for (const loop of loops) {
        for (let i = 0; i < loop.length; i++) {
            const a = loop[(i + loop.length - 1) % loop.length], p = loop[i], b = loop[(i + 1) % loop.length];
            const delta = Math.abs(Math.atan2(side(a, p, b), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])));
            if (delta < 0.32 && (p[axis] - a[axis]) * (p[axis] - b[axis]) <= 0) continue;
            const u = p[axis], other = 1 - axis, x = Number((u * sign).toFixed(6));
            if (x < min + 1e-5 || x > max - 1e-5) continue;
            const occluded = loop !== loops[0] || loop.some((v, j) => {
                const q = loop[(j + 1) % loop.length];
                if ((q[axis] - u) * (v[axis] - u) > 0 || q[axis] === v[axis]) return false;
                return v[other] + (u - v[axis]) * (q[other] - v[other]) / (q[axis] - v[axis]) < p[other] - 1e-6;
            });
            lines.set(x, lines.get(x) || !occluded);
        }
    }
    for (const [x, seen] of lines) (seen ? visible : hidden).push([[x, 0], [x, height]]);
    return {visible, hidden};
}

/** 由确认过的外环和通孔建立等厚有向闭合网格，保留可回到 CAD 内核的拉伸规格。 */
export function plate(name, raw, width, thickness, raster) {
    if (![width, thickness].every(n => Number.isFinite(n) && n > 0 && n <= 100000)) throw Error('请输入有效的正数尺寸。');
    const [left, right] = extent(raw[0], 0), [bottom, top] = extent(raw[0], 1);
    const scale = width / (right - left), depth = (top - bottom) * scale;
    if (!Number.isFinite(depth) || depth < 0.001 || depth > 100000) throw Error('请检查图形比例和宽度。');
    /** 平移至零件中心并统一换算为毫米。 */
    const convert = ([x, y]) => [(x - (left + right) / 2) * scale, (y - (bottom + top) / 2) * scale];
    const loops = raw.map(loop => loop.map(convert));
    const profiles = raw.map((l, i) => l.circle ? {center: convert(l.circle.center), diameter: l.circle.diameter * scale} : loops[i]);
    const points = loops.flat(), count = points.length, faces = [], holes = [];
    let offset = 0;
    for (const loop of loops) {
        if (offset) holes.push(offset);
        for (let i = 0; i < loop.length; i++) {
            const a = offset + i, b = offset + (i + 1) % loop.length;
            faces.push([a, b, b + count], [a, b + count, a + count]);
        }
        offset += loop.length;
    }
    const coords = points.flat(), triangles = earcut(coords, holes, 2);
    if (!triangles.length || deviation(coords, holes, 2, triangles) > 1e-6) throw Error('端面三角化失败，请检查闭合性和通孔。');
    for (let i = 0; i < triangles.length; i += 3) {
        const [a, b, c] = triangles.slice(i, i + 3);
        faces.push([c, b, a], [a + count, b + count, c + count]);
    }
    const notes = [raster ? '按图片外轮廓估算，已用输入的总长定标。内环均按通孔处理。' :
        '等厚拉伸，内环按通孔处理。显示网格与非整圆弧使用折线近似。'];
    return {
        name, notes, vertices: [0, thickness].flatMap(z => points.map(p => [...p, z])), faces,
        lo: [-width / 2, -depth / 2, 0], hi: [width / 2, depth / 2, thickness],
        views: {top: {visible: profiles.map(p => p.center ? [...p.center, p.diameter / 2, 0, 360] : [...p, p[0]]), hidden: []},
            front: profileView(loops, 0, 1, thickness), left: profileView(loops, 1, -1, thickness)},
        spec: {name, teaching_notes: notes, features: [{type: 'extrude', plane: 'xy', span: [0, thickness],
            profile: profiles[0], cutouts: profiles.slice(1)}]},
    };
}
