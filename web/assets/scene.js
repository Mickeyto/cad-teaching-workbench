/** 正交相机与软件深度缓冲。教室电脑未开启 WebGL 时仍可离线旋转和剖切。 */
export const angles = {
    iso: [0.64, 0.49], front: [0, 0], left: [-Math.PI / 2, 0],
    top: [0, Math.PI / 2], right: [Math.PI / 2, 0],
};

/** 建立右、上、朝观察者三个单位向量，与 CAD 引擎的投影约定保持一致。 */
export function basis([az, el]) {
    const c = Math.cos(az), s = Math.sin(az), v = Math.cos(el), u = Math.sin(el);
    return [[c, s, 0], [-s * u, c * u, v], [s * v, -c * v, u]];
}

/** 计算向量点积，用于光照和坐标变换。 */
export function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** 从外向的三角形顶点恢复单位法线，用于遮挡、棱线与截面判定。 */
export function normal(a, b, c) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];
    const n = [y * w - z * v, z * u - x * w, x * v - y * u];
    const length = Math.hypot(...n) || 1;
    return n.map(t => t / length);
}

/** 为每个模型缓存法线与几何中心。 */
export function prepare(model) {
    model.center = model.lo.map((l, i) => (l + model.hi[i]) / 2);
    model.size = model.hi.map((h, i) => h - model.lo[i]);
    model.normals = model.faces.map(([a, b, c]) => normal(model.vertices[a], model.vertices[b], model.vertices[c]));
    return model;
}

const preparedSteps = new WeakMap();

/** 中间实体沿用完整实体的坐标框，进退步骤时保持比例不变。 */
export function stageBody(model, index) {
    const step=model.steps?.[index];
    if(step?.assemblyCount && index+1<model.components.length) {
        if(!preparedSteps.has(step)){
            const meta=model.components[index];
            const count=meta.facesUntil;
            const stage={...model,vertices:model.vertices.slice(0,meta.verticesUntil),faces:model.faces.slice(0,count),
                normals:model.normals.slice(0,count),tags:model.tags.slice(0,count),reference:model};
            preparedSteps.set(step,stage);
        }
        return preparedSteps.get(step);
    }
    const raw = model.steps?.[index]?.mesh;
    if (!raw) return model;
    if (!preparedSteps.has(raw)) {
        const value = prepare({...raw, lo:raw.lo||model.lo, hi:raw.hi||model.hi, plan: model.plan});
        if(!raw.lo)value.reference = model;
        preparedSteps.set(raw, value);
    }
    return preparedSteps.get(raw);
}

/** 利用可见面的深度缓冲反查教学步骤，不把屏幕坐标当作原图点位。 */
export function pickStep(model, frame, x, y) {
    const i = Math.round(x * (frame.w - 1)), j = Math.round(y * (frame.h - 1));
    if (i < 0 || i >= frame.w || j < 0 || j >= frame.h) return undefined;
    return model.tags?.[frame.ids[j * frame.w + i] - 1];
}

/** 以模型或投影板的边界拟合正交相机，保证三维点与平面投影使用同一把尺。 */
export function camera(model, orbit, w, h, zoom, fit = null) {
    const axes = basis(orbit);
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    /** 采用相同的正交基投影成品边界和选中阶段。 */
    function transform(point) {
        const p = point.map((v, i) => v - model.center[i]);
        return [dot(axes[0], p), dot(axes[1], p), dot(axes[2], p)];
    }
    const coords = model.vertices.map(transform);
    const bounds = fit ? fit.map(transform) : model.reference ? model.reference.vertices.map(transform) : coords;
    for (const [x, y] of bounds) {
        left = Math.min(x, left);
        right = Math.max(x, right);
        bottom = Math.min(y, bottom);
        top = Math.max(y, top);
    }
    const scale = Math.min(w / (right - left), h / (top - bottom)) * zoom;
    const ox = (w - (left + right) * scale) / 2, oy = (h + (top + bottom) * scale) / 2;
    for (const p of coords) {
        p[0] = ox + p[0] * scale;
        p[1] = oy - p[1] * scale;
        p[2] *= scale;
    }
    return {axes, scale, ox, oy, coords};
}

/** 把世界坐标点投至屏幕，供投影板、辅助线和模型选点共用。 */
export function screen(model, cam, point) {
    const v = point.map((value, i) => value - model.center[i]);
    return [cam.ox + dot(v, cam.axes[0]) * cam.scale, cam.oy - dot(v, cam.axes[1]) * cam.scale,
        dot(v, cam.axes[2]) * cam.scale];
}

/** 光栅化每个三角面，按像素的真实三维位置裁掉靠观察者一侧的材料。 */
function rasterize(model, cam, w, h, cut, behind = null) {
    const depth = new Float32Array(w * h).fill(-Infinity);
    const ids = new Int32Array(w * h);
    const axis = cut?.axis ?? 0;
    const n = cut?.normal;
    const limit = cut ? (cut.at - (n ? dot(model.center, n) : model.center[axis])) * cam.scale : 0;
    const [vx, vy, vz] = cam.axes.map(row => n ? dot(row, n) : row[axis]);
    for (let i = 0; i < model.faces.length; i++) {
        const f = model.faces[i];
        const a = cam.coords[f[0]], b = cam.coords[f[1]], c = cam.coords[f[2]];
        const dx = b[0] - a[0], dy = b[1] - a[1], ex = c[0] - a[0], ey = c[1] - a[1];
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-8 || (!cut && !behind && det > 0)) continue;
        const minX = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0])));
        const maxX = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0])));
        const minY = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1])));
        const maxY = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1])));
        const dz = b[2] - a[2], ez = c[2] - a[2];
        const id = det > 0 && !behind ? -i - 1 : i + 1;
        for (let y = minY; y <= maxY; y++) {
            const py = y - a[1], offset = y * w;
            for (let x = minX; x <= maxX; x++) {
                const px = x - a[0];
                const u = (px * ey - py * ex) / det, v = (py * dx - px * dy) / det;
                if (u < -1e-8 || v < -1e-8 || u + v > 1.00000001) continue;
                const d = a[2] + u * dz + v * ez;
                const j = offset + x;
                if (d <= depth[j] || (behind && d >= behind[j] - 1e-3)) continue;
                if (cut && cut.sign * ((x - cam.ox) * vx + (cam.oy - y) * vy + d * vz - limit) > 1e-7) continue;
                depth[j] = d;
                ids[j] = id;
            }
        }
    }
    // 对有向闭合实体，剖后首个交点是背面意味着射线由材料内部出发。通孔中首交点为空或为正面。
    if (cut && !behind) {
        for (let i = 0; i < ids.length; i++) {
            if (ids[i] >= 0) continue;
            if (cut.sign * vz > 1e-7) {
                depth[i] = (limit - (i % w - cam.ox) * vx - (cam.oy - Math.floor(i / w)) * vy) / vz;
                ids[i] = -1;
            } else {
                ids[i] = 0;
            }
        }
    }
    return {ids, depth};
}

/** 以相机为基准设置漫反射、柔光与轮廓高光，保持旋转后孔壁层次可读。 */
function steel(n, axes) {
    const x = dot(n, axes[0]), y = dot(n, axes[1]), z = dot(n, axes[2]);
    const diffuse = Math.max(0, -0.46 * x + 0.75 * y + 0.46 * z);
    const highlight = Math.pow(Math.max(0, -0.27 * x + 0.5 * y + 0.82 * z), 18);
    const bounce = Math.max(0, x * 0.82 + z * 0.45 + y * 0.2);
    const rim = Math.pow(Math.max(0, 1 - z), 4);
    const light = diffuse * 0.85 + 0.28 * bounce + 0.12 * rim;
    return [29 + 113 * light + highlight * 45, 63 + 125 * light + highlight * 26, 107 + 117 * light + highlight * 15];
}

/** 用同一束光区分地板、墙、洞口和当前讲解的面，孔内侧在转动后仍有明暗层次。 */
function shade(model, normal, i, axes, selected) {
    const steelColor = steel(normal, axes), group = model.tags?.[i];
    const tint = selected !== undefined && selected === group;
    const palette=model.tints || (model.components ? componentColors : null);
    if (!tint && !model.plan && !palette) return steelColor;
    const material = tint ? [251, 155, 68] : palette ? palette[group%palette.length] : [[204, 183, 150], [176, 202, 221], [137, 175, 203],
        [215, 184, 148], [115, 187, 193], [193, 162, 119]][['slab','exterior','inside','doors','windows','details'].indexOf(
            (model.reference || model).steps?.[group]?.after)] || [181, 202, 219];
    const softness = 0.3 + steelColor[1] / 220;
    return material.map((v, j) => v * softness + (j === 2 ? 15 : 7));
}

export const componentColors=[[93,148,213],[72,177,174],[234,177,89],[167,142,201],[203,132,124],[123,166,106],[140,164,190]];

/** 检测表面折角和深度突变，抑制共面三角边以及圆柱表面的镶嵌线。 */
function boundary(i, j, ids, depth, normals) {
    const a = ids[i], b = ids[j];
    if (a === b) return false;
    if (!(b > 0 && a > 0)) return true;
    return Math.abs(depth[i] - depth[j]) > 7 || dot(normals[a - 1], normals[b - 1]) < 0.92;
}

/** 为截面填充平行斜线，剖视保留后面的可见边，断面只显示切到的材料。 */
export function renderPixels(model, orbit, w, h, {cut, mode = 'solid', zoom = 0.8, ratio = 1, selected, fit,
    opacity = 1, transparentGroup} = {}) {
    const cam = camera(model, orbit, w, h, zoom, fit);
    const {ids, depth} = rasterize(model, cam, w, h, cut);
    const pixels = new Uint8ClampedArray(w * h * 4);
    const colors = model.normals.map((n, i) => shade(model, n, i, cam.axes, selected));
    const isDrawing = mode !== 'solid';
    const ink = isDrawing ? [26, 47, 73] : [26, 56, 92];
    const step = Math.max(1, Math.round(ratio * (isDrawing ? 0.88 : 0.55)));
    const far = Math.round(6 * ratio);
    // 逐层剥离最近表面，保留真实的内腔轮廓。测量仍命中最靠前的表面。
    const layers = [];
    if (opacity < 1 && !isDrawing) {
        for (let k = 0; k < 3; k++) {
            const layer = rasterize(model, cam, w, h, cut, layers.at(-1)?.depth ?? depth);
            layers.push(layer);
            if (!layer.ids.some(Boolean)) break;
        }
    }
    if (mode === 'slice') {
        for (let i = 0; i < ids.length; i++) {
            if (ids[i] > 0) ids[i] = 0;
        }
    }
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        if (!id) continue;
        const x = i % w, y = Math.floor(i / w);
        let rgb, light = 1;
        if (boundary(i, i - step, ids, depth, model.normals) || boundary(i, i + step, ids, depth, model.normals)
            || boundary(i, i - w * step, ids, depth, model.normals) || boundary(i, i + w * step, ids, depth, model.normals)) {
            rgb = ink;
        } else if (id < 0) {
            const hatch = (x + y) % Math.round(8 * ratio) < 1.15 * ratio;
            rgb = hatch ? [172, 77, 20] : isDrawing ? [255, 237, 211] : [255, 178, 94];
        } else if (isDrawing) {
            rgb = [255, 255, 255];
        } else {
            rgb = colors[id - 1];
            const d = depth[i];
            const close = Math.max(depth[i + far] ?? d, depth[i - far] ?? d,
                depth[i + far * w] ?? d, depth[i - far * w] ?? d) - d;
            light = 1.065 - 0.145 * y / h - 0.12 * Math.min(1, Math.max(0, (close / far - 1.3) / 3));
            // 方格体按两片三角形为一个方形面，只画单元格边缘。
            if (model.gridFaces && (Math.floor((ids[i-step]-1)/2)!==Math.floor((id-1)/2)
                || Math.floor((ids[i-w*step]-1)/2)!==Math.floor((id-1)/2))) rgb=[195,219,247];
        }
        const k = i * 4;
        pixels[k] = rgb[0] * light;
        pixels[k + 1] = rgb[1] * light;
        pixels[k + 2] = rgb[2] * light;
        pixels[k + 3] = 255;
        if (layers.length && id > 0 && rgb !== ink &&
            (transparentGroup === undefined || model.tags?.[id - 1] === transparentGroup)) {
            let amount = 1 - opacity;
            for (let j = 0; j < 3; j++) pixels[k+j] *= opacity;
            for (const layer of layers) {
                const back = layer.ids[i];
                if (!back) break;
                const edge = boundary(i, i-step, layer.ids, layer.depth, model.normals) ||
                    boundary(i, i+step, layer.ids, layer.depth, model.normals) ||
                    boundary(i, i-w*step, layer.ids, layer.depth, model.normals) ||
                    boundary(i, i+w*step, layer.ids, layer.depth, model.normals);
                const solid = transparentGroup !== undefined && model.tags?.[back - 1] !== transparentGroup;
                const weight = amount * (edge || solid ? 1 : 0.27);
                const color = edge ? ink : colors[back - 1];
                for (let j = 0; j < 3; j++) pixels[k+j] += color[j] * weight;
                amount -= weight;
                if (amount < 0.001) break;
            }
            const alpha = 1 - amount;
            for (let j = 0; j < 3; j++) pixels[k+j] /= alpha || 1;
            pixels[k+3] = alpha * 255;
        }
    }
    return {pixels, ids, depth, cam, w, h, ratio};
}

/** 交互时降低像素开销，静止后超采样恢复线条质量。 */
export function show(canvas, model, orbit, options, fast = false) {
    const {clientWidth: width, clientHeight: height} = canvas;
    if (!width || !height) return null;
    const cap = options.opacity < 1 ? (fast ? 140000 : 1060000) : (fast ? 300000 : 2500000);
    const ratio = Math.min(fast ? 0.85 : 2.4, Math.sqrt(cap / (width * height)));
    const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    const result = renderPixels(model, orbit, w, h, {...options, ratio});
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    canvas.getContext('2d').putImageData(new ImageData(result.pixels, w, h), 0, 0);
    return result;
}

/** 将画布点击反算为模型上的实点，空白位置返回空值。 */
export function pick(model, frame, x, y) {
    const {cam, depth, ids, w, h} = frame;
    const i = Math.round(x * (w - 1)), j = Math.round(y * (h - 1));
    if (i < 0 || j < 0 || i >= w || j >= h || !ids[j * w + i]) return null;
    const v = [i - cam.ox, cam.oy - j, depth[j * w + i]];
    return model.center.map((c, k) => c + (v[0] * cam.axes[0][k] + v[1] * cam.axes[1][k] + v[2] * cam.axes[2][k]) / cam.scale);
}

/** 将已选三维点重新映射到旋转后的画布，标记被遮挡的点。 */
export function marker(model, frame, point) {
    const {cam, w, depth, ids, h} = frame;
    const [x, y, z] = screen(model, cam, point);
    const i = Math.round(y) * w + Math.round(x);
    return {x: x / w, y: y / h, hidden: !ids[i] || depth[i] - z > 2};
}
