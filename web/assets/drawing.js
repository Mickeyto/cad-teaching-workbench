/** 三视图与剖切位置图共用同一组工程坐标。SVG 片段仅接收数值及内部枚举。 */
export const names = {front: '主视图', left: '左视图', right: '右视图', top: '俯视图', iso: '轴测图'};
export const directions = {front: '从前向后', left: '从左向右', right: '从右向左', top: '从上向下'};
export const viewAxes = {front: [0, 2], left: [1, 2], right: [1, 2], top: [0, 1]};

/** 建筑水平剖切与机械俯视的观察方向相同，图形含义不同。 */
export function viewName(model, view) {
    return model.plan ? ({front: '正立面图', left: '左立面图', top: '平面图', iso: '轴测图'})[view] : names[view];
}

/** 格式化标注与坐标读数，隐藏多余尾零。 */
export function mm(value) {
    return String(Number(value.toFixed(2)));
}

/** 获得指定正投影的宽高。 */
function sizeOf(model, view) {
    return viewAxes[view].map(i => model.size[i]);
}

/** 将三维点变换至以模型中心为基准的图纸坐标，左视图的横轴朝负 Y。 */
export function projectPoint(model, view, point) {
    const [i, j] = viewAxes[view];
    return [(point[i] - model.center[i]) * (view === 'left' ? -1 : 1), point[j] - model.center[j]];
}

/** 将投影视图内的直线、折线、真圆及圆弧绘制成 SVG 几何图元。 */
function entity(item) {
    if (Array.isArray(item[0])) return '<polyline points="' + item.join(' ') + '"/>';
    const [x, y, r, start, span] = item;
    if (span >= 359.99999) return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
    /** 由中心角换算圆弧端点。 */
    const at = a => [x + r * Math.cos(a * Math.PI / 180), y + r * Math.sin(a * Math.PI / 180)];
    return '<path d="M' + at(start) + ' A' + [r, r, 0, Number(span > 180), 1, ...at(start + span)] + '"/>';
}

/** 同心圆只保留最长的一组点画线，从圆心向四方延伸，避免中心恰好落入间隙。 */
function centerMarks(drawing, scale) {
    const circles = new Map();
    for (const [x, y, r, , span] of drawing.visible) {
        if (span !== 360) continue;
        const key = [x, y].join(',');
        if (!circles.has(key) || circles.get(key)[2] < r) circles.set(key, [x, y, r]);
    }
    let marks = '';
    for (const [x, y, r] of circles.values()) {
        for (const s of [-1, 1]) {
            const delta = s * (r + 4 / scale);
            marks += line(x, y, x + delta, y, 'axisMark') + line(x, y, x, y + delta, 'axisMark');
        }
    }
    return marks;
}

/** 内核的纸面纵轴向上，输出至 SVG 时只翻转一次。 */
export function viewShape(model, view, x, y, scale, hidden, centers = false, rooms = false) {
    const [i, j] = viewAxes[view], drawing = model.views[view];
    const cx = model.center[i] * (view === 'left' ? -1 : 1), cy = model.center[j];
    const plan = view === 'top' && model.plan;
    const filled = plan ? plan.materials.map(region =>
        '<path fill="#a3bcd3" stroke="none" fill-rule="evenodd" d="' +
        region.map(loop => 'M' + loop.join('L') + 'Z').join('') + '"/>').join('') : '';
    const signs = plan ? '<g class="symbols">' + plan.symbols.map(entity).join('') + '</g>' : '';
    const labels = plan && rooms ? plan.rooms.map(room => label(x + (room.at[0] - cx) * scale,
        y - (room.at[1] - cy) * scale, room.name, 'room')).join('') : '';
    return '<g class="shape" transform="translate(' + [x, y] + ') scale(' + [scale, -scale] + ') translate(' + [-cx, -cy] + ')">'
        + filled
        + (centers ? centerMarks(drawing, scale) : '')
        + (hidden ? '<g class="invisible">' + drawing.hidden.map(entity).join('') + '</g>' : '')
        + drawing.visible.map(entity).join('') + signs + '</g>' + labels;
}

/** 用当前字体实际占用的空间判断房名是否重叠，位置始终锚定在原房间内。 */
export function roomSpacing(boxes) {
    let factor = 1;
    const crowded = new Set();
    for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i];
        for (let j = 0; j < i; j++) {
            const b = boxes[j];
            const dx = Math.abs(a.x + a.width / 2 - b.x - b.width / 2);
            const dy = Math.abs(a.y + a.height / 2 - b.y - b.height / 2);
            const needed = Math.min(((a.width + b.width) / 2 + 3) / dx, ((a.height + b.height) / 2 + 2) / dy);
            if (needed <= 1) continue;
            factor = Math.max(factor, needed);
            crowded.add(i);
            crowded.add(j);
        }
    }
    return {factor, crowded};
}

function spaceRoomNames(svg) {
    const names = [...svg.querySelectorAll('.room')];
    const {crowded} = roomSpacing(names.map(text => text.getBBox()));
    for (const i of crowded) names[i].setAttribute('visibility', 'hidden');
    return crowded.size;
}

/** 放大图仍用同一水平剖面。为紧邻的注记扩大图纸坐标范围，避免把字挪到隔壁房间。 */
export function detailedPlan(svg, model, width, height) {
    const [w, h] = model.size;
    const k = Math.min((Math.max(80, width) - 24) / w, (Math.max(80, height) - 24) / h);
    function draw(scale) {
        const x = w * scale / 2 + 12, y = h * scale / 2 + 12;
        svg.setAttribute('viewBox', [0, 0, x * 2, y * 2].join(' '));
        svg.innerHTML = viewShape(model, 'top', x, y, scale, false, false, true);
    }
    draw(k);
    const {factor} = roomSpacing([...svg.querySelectorAll('.room')].map(text => text.getBBox()));
    if (factor > 1) draw(k * Math.min(factor * 1.05, 3));
}

/** 只标出本步骤有证据的孔口。沿孔轴观察时孔壁投成一条边，填色本身看不到。 */
function selectedRims(model, view, index) {
    if (index === undefined || !model.spec?.features || !model.steps?.[index]) return [];
    const [i, j] = viewAxes[view], sign = view === 'left' ? -1 : 1;
    const axis = 'xyz'[3 - i - j];
    const first = model.steps[index - 1]?.after || 0, last = model.steps[index].after;
    const holes = model.spec.features.slice(first, last).filter(feature =>
        feature.type === 'hole' && (feature.axis || 'z') === axis && Array.isArray(feature.positions));
    return model.views[view].visible.filter(([x, y, r, , span]) => span === 360 && holes.some(hole =>
        Math.abs(hole.diameter / 2 - r) < 0.0001 && hole.positions.some(pair => Array.isArray(pair)
            && Math.abs(x - sign * pair[0]) < 0.0001 && Math.abs(y - pair[1]) < 0.0001)));
}

/** 将 CAD 内核消隐得到的虚线和选中孔口对齐到三维相机。转动中和未完工的中间体不叠加成品投影。 */
export function alignedEdges(model, view, cam, hidden, selected) {
    if (model.plan || !model.views?.[view] || !viewAxes[view]) return '';
    const invisible = hidden ? model.views[view].hidden : [];
    const rims = selectedRims(model, view, selected);
    if (!invisible.length && !rims.length) return '';
    const [i, j] = viewAxes[view], cx = (view === 'left' ? -1 : 1) * model.center[i];
    return '<g transform="translate(' + [cam.ox, cam.oy] + ') scale(' + [cam.scale, -cam.scale] +
        ') translate(' + [-cx, -model.center[j]] + ')"><g class="ghost">' + invisible.map(entity).join('') +
        '</g><g class="rim">' + rims.map(entity).join('') + '</g></g>';
}

/** 一条投影辅助线或尺寸线。 */
function line(x1, y1, x2, y2, cls = 'guide') {
    return '<path class="' + cls + '" d="M' + [x1, y1] + 'L' + [x2, y2] + '"/>';
}

/** 使用纸面像素放置文本，避免反向及随零件尺寸缩小。 */
function label(x, y, value, cls = '') {
    const safe = String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return '<text class="' + cls + '" x="' + x + '" y="' + y + '">' + safe + '</text>';
}

/** 绘制外形尺寸，两端刻线及读数保留在投影外侧。 */
function dimension(x, y, length, value, vertical = false) {
    return '<g transform="translate(' + [x, y] + ') rotate(' + (vertical ? -90 : 0) + ')">'
        + line(0, 0, length, 0, 'dim') + line(0, -4, 0, 5, 'dim') + line(length, -4, length, 5, 'dim')
        + label(length / 2, -6, mm(value), 'measure') + '</g>';
}

/** 以统一比例展开三面投影，投影连线在 45° 辅助线上转向。 */
export function sheet(svg, model, {hidden, centers, guides, dims, point, focus, rooms}) {
    const w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    const [L, D, H] = model.size, side = model.third ? 'right' : 'left';
    const gap = Math.min(68, w * 0.126, h * 0.18), pad = dims ? 39 : 14;
    const k = Math.min((w - gap - pad * 2) / (L + D), (h - gap - pad * 2 - 21) / (H + D));
    if (k <= 0) return;
    const a = k * L, b = k * D, c = k * H, flip = model.third ? -1 : 1;
    const x = (w - gap - b) / 2, sx = x + a / 2 + gap + b / 2;
    const fy = (h - flip * (gap + b)) / 2 - 6, ty = fy + flip * (c / 2 + gap + b / 2);
    let html = '';
    if (guides) {
        const top = Math.min(fy - c / 2, ty - b / 2), bottom = Math.max(fy + c / 2, ty + b / 2);
        for (const sign of [-1, 1]) {
            html += line(x + sign * a / 2, top - 8, x + sign * a / 2, bottom + 8)
                + line(x - a / 2 - 8, fy + sign * c / 2, sx + b / 2 + 8, fy + sign * c / 2)
                + line(x + a / 2, ty + sign * b / 2, sx + (flip * sign) * b / 2, ty + sign * b / 2)
                + line(sx + sign * b / 2, fy + flip * c / 2, sx + sign * b / 2, ty + flip * sign * b / 2);
        }
        html += line(sx - b / 2 - 8, ty - flip * (b / 2 + 8), sx + b / 2 + 8, ty + flip * (b / 2 + 8), 'fold')
            + label(sx + 11, ty - flip * 15 + 4, '45°', 'degree');
    }
    if (dims) {
        html += dimension(x - a / 2, Math.min(fy - c / 2, ty - b / 2) - 13, a, L)
            + dimension(x - a / 2 - 12, fy + c / 2, c, H, true)
            + dimension(x - a / 2 - 12, ty + b / 2, b, D, true);
    }
    const pins = [];
    for (const [view, u, v] of [['front', x, fy], [side, sx, fy], ['top', x, ty]]) {
        const [ww, hh] = sizeOf(model, view).map(len => len * k);
        html += '<g class="projection' + (focus === view ? ' active' : '') + '" data-view="' + view
            + '" tabindex="0" role="button" aria-label="转到' + viewName(model, view) + '">'
            + '<rect x="' + (u - ww / 2 - 6) + '" y="' + (v - hh / 2 - 6)
            + '" width="' + (ww + 12) + '" height="' + (hh + 12) + '" rx="3"/>'
            + viewShape(model, view, u, v, k, hidden, centers, rooms)
            + label(u, v + hh / 2 + 22, viewName(model, view), 'caption') + '</g>';
        if (point) {
            const [px, py] = projectPoint(model, view, point);
            pins.push([u + px * k, v - py * k]);
        }
    }
    if (point) {
        const [[px, py], [qx], [, ry]] = pins;
        html += '<g pointer-events="none"><path class="link" d="M' + [px, py] + 'H' + qx + 'V' + ry + 'H' + px + 'Z"/>';
        for (const [u, v] of pins) html += '<circle class="pin" cx="' + u + '" cy="' + v + '" r="5"/>';
        html += '</g>';
    }
    svg.setAttribute('viewBox', [0, 0, w, h].join(' '));
    svg.innerHTML = html;
    return model.plan && rooms ? spaceRoomNames(svg) : 0;
}

/** 给剖切面选择正确的观察方向和位置图。 */
export function cutInfo(model, axis, fraction) {
    const sign = axis === 2 || (axis === 0 && model.third) ? 1 : -1;
    const view = [model.third ? 'right' : 'left', 'front', 'top'][axis];
    return {view, axis, sign, at: model.lo[axis] + model.size[axis] * fraction, base: axis === 2 ? 'front' : 'top'};
}

/** 在相邻正投影上标出实际切平面、剖切代号和向内的观察箭头。 */
export function locator(svg, model, cut) {
    const w = svg.clientWidth, h = svg.clientHeight;
    if (!w || !h) return;
    const [a, b] = sizeOf(model, cut.base);
    const k = Math.min((w - 78) / a, (h - 48) / b);
    const vertical = cut.axis === 0, dir = vertical ? -cut.sign : cut.sign;
    const offset = (cut.at - model.center[cut.axis]) * k * (vertical ? 1 : -1);
    const len = (vertical ? b : a) * k / 2 + 9;
    let html = viewShape(model, cut.base, w / 2, h / 2, k, true);
    /** 将剖切线局部坐标转换为图纸坐标。 */
    const p = (u, v) => [w / 2 + (vertical ? offset + u : v), h / 2 + (vertical ? v : offset + u)];
    html += line(...p(0, -len), ...p(0, len), 'trace');
    for (const i of [-1, 1]) {
        html += line(...p(-dir * 17, i * len), ...p(0, i * len), 'arrow')
            + '<path fill="#cb5917" d="M' + p(0, i * len) + 'L' + p(-dir * 7, i * len - 3.5) + 'L' + p(-dir * 7, i * len + 3.5) + 'Z"/>'
            + label(...p(-dir * 24, i * len), 'A', 'letter');
    }
    svg.innerHTML = html;
}

/** 消除世界坐标偏移、线段方向和图元顺序的影响，再比较同一比例下的实线和虚线。 */
export function quizGroups(model) {
    const result = new Map();
    for (const view of Object.keys(model.views)) {
        const [i, j] = viewAxes[view], cx = (view === 'left' ? -1 : 1) * model.center[i], cy = model.center[j];
        /** 规范化同一投影中的几何，消除浮点尾差。 */
        const relative = ([x, y]) => [x - cx, y - cy].map(n => Math.round(n * 1000));
        const key = ['visible', 'hidden'].map(kind => {
            const parts = new Set();
            for (const item of model.views[view][kind]) {
                if (Array.isArray(item[0])) {
                    for (let k = 1; k < item.length; k++) {
                        parts.add([relative(item[k - 1]), relative(item[k])].sort().join('/'));
                    }
                } else {
                    const [, , radius, start, span] = item;
                    parts.add([relative(item), Math.round(radius * 1000), span === 360 ? 0 : start % 360, span].join(','));
                }
            }
            return [...parts].sort().join(';');
        }).join('|');
        if (!result.has(key)) result.set(key, []);
        result.get(key).push(view);
    }
    return [...result.values()];
}

/** 选项使用同一比例，防止等宽缩放掩盖长宽差异。 */
export function candidate(model, view) {
    const [l, d, h] = model.size;
    const scale = Math.min(164 / Math.max(l, d), 108 / Math.max(h, d));
    return '<svg aria-hidden="true" viewBox="0 0 190 130">' + viewShape(model, view, 95, 65, scale, true) + '</svg>';
}

/** 无原图时用成品的精确投影作为讲解底图，明确标为模型投影。 */
export function lessonProjection(svg, model, view) {
    const w = Math.max(svg.clientWidth, 100), h = Math.max(svg.clientHeight, 100);
    // 随堂练习会要求清点房名，完整参考图保留全部注记。
    if (model.plan && view === 'top') return detailedPlan(svg, model, w, h);
    const [length, height] = sizeOf(model, view);
    const scale = Math.min((w - 52) / length, (h - 52) / height);
    svg.setAttribute('viewBox', [0, 0, w, h].join(' '));
    svg.innerHTML = viewShape(model, view, w / 2, h / 2, scale, true, true, true);
}
