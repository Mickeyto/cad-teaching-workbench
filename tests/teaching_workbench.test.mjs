import test from 'node:test';
import assert from 'node:assert/strict';
import {dxf, plate, trace, validate} from '../web/assets/profiles.js';
import {angles, marker, pick, pickStep, prepare, renderPixels, stageBody} from '../web/assets/scene.js';
import {alignedEdges, cutInfo, projectPoint, quizGroups, roomSpacing, viewName, viewShape} from '../web/assets/drawing.js';
import {projectionPlanes} from '../web/assets/unfold.js';

/** 生成带矩形通孔的实物，截面中心射线应穿过孔并遇到后壁。 */
function specimen() {
    return prepare(plate('试件', validate([
        [[0, 0], [100, 0], [100, 80], [0, 80]],
        [[30, 30], [30, 50], [70, 50], [70, 30]],
    ]), 100, 30, false));
}

/** 生成两种像素输入，分别覆盖描边与实心剪影。 */
function drawing(filled, open = false) {
    const width = 140, height = 140, data = new Uint8Array(width * height * 4).fill(255);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const edge = Math.min(x, y, 140 - x, 140 - y);
            const hole = Math.hypot(x - 70, y - 70);
            const ink = filled ? edge >= 10 && hole > 20 :
                (edge >= 10 && edge < 13 && !(open && x > 30 && x < 40 && y < 20)) || Math.abs(hole - 20) < 1.5;
            const k = (x + y * width) * 4;
            if (ink) data.fill(0, k, k + 3);
        }
    }
    return {width, height, data};
}

test('图像轮廓与实心剪影保留通孔，开口线稿拒绝拉伸', () => {
    for (const filled of [false, true]) {
        const loops = trace(drawing(filled), 210, filled);
        assert.equal(loops.length, 2);
        assert.equal(loops[0].length, 4);
        assert.ok(Math.abs(loops[1].circle.diameter - 40) < 2);
    }
    assert.throws(() => trace(drawing(false, true), 210, false), /未闭合/);
});

test('乱序 DXF 直线拼接为外环，英寸定标后原生圆孔保持精确直径', () => {
    const items = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 1, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'];
    for (const [x, y, u, v] of [[0, 0, 1, 0], [0, 1, 1, 1], [1, 1, 1, 0], [0, 1, 0, 0]]) {
        items.push(0, 'LINE', 10, x, 20, y, 11, u, 21, v);
    }
    const text = [...items, 0, 'CIRCLE', 10, 0.4, 20, 0.5, 40, 0.125, 0, 'ENDSEC', 0, 'EOF'].join('\r\n');
    const {loops, factor} = dxf(text);
    assert.equal(factor, 25.4);
    const model = plate('英寸板', loops, factor, 2, false);
    assert.equal(model.spec.features[0].cutouts[0].diameter, 6.35);
    assert.equal(model.views.left.hidden.length, 2);
    assert.throws(() => dxf(text.replace('CIRCLE', 'INSERT')), /INSERT/);
    assert.throws(() => plate('无厚度', loops, 5, 0, false), /正数/);
});

test('多外环、自交与相交孔均停止建模', () => {
    const outer = [[0, 0], [10, 0], [10, 10], [0, 10]];
    assert.throws(() => validate([outer, [[11, 3], [13, 4], [12, 7]]]), /分离/);
    assert.throws(() => validate([[[0, 0], [8, 10], [10, 2], [2, 5]]]), /交/);
    assert.throws(() => validate([outer, [[2, 3], [5, 6], [13, 2]]]), /交/);
});

test('三向全剖正确区分切到的材料、后壁及空腔', () => {
    const model = specimen();
    for (const axis of [0, 1, 2]) {
        const cut = cutInfo(model, axis, 0.5);
        const frame = renderPixels(model, angles[cut.view], 401, 401, {cut, mode: 'section'});
        const slice = renderPixels(model, angles[cut.view], 401, 401, {cut, mode: 'slice'});
        const size = [60 * 30, 60 * 30, 100 * 80 - 40 * 20][axis];
        const area = slice.ids.filter(x => x < 0).length / slice.cam.scale ** 2;
        assert.ok(Math.abs(area / size - 1) < 0.015, axis + ' 截面积 ' + area);
        assert.equal(pick(model, slice, 0.5, 0.5), null);
        const center = pick(model, frame, 0.5, 0.5);
        if (axis === 2) assert.equal(center, null);
        else assert.ok(Math.abs(center[axis] - [20, 10][axis]) < 0.4);
    }
});

test('移动剖面越过孔边时切到完整板厚，空间选点可以反投影', () => {
    const part = specimen(), cut = cutInfo(part, 0, 0.2);
    const frame = renderPixels(part, angles.left, 400, 400, {cut});
    const p = pick(part, frame, 0.5, 0.5);
    assert.ok(Math.abs(p[0] + 30) < 0.01);
    assert.deepEqual(projectPoint(part, 'front', [7, 20, 23]), [7, 8]);
    assert.deepEqual(projectPoint(part, 'top', [7, 20, 23]), [7, 20]);
    assert.deepEqual(projectPoint(part, 'left', [7, 20, 23]), [-20, 8]);
    assert.deepEqual(projectPoint(part, 'right', [7, 20, 23]), [20, 8]);
    assert.deepEqual(marker(part, frame, p), {x: 0.5, y: 0.5, hidden: false});
});

test('正交模型只叠加当前方向的隐藏边，以及该步确实可见的孔口', () => {
    const part = specimen(), cam = {ox: 500,oy: 300,scale: 3};
    part.center = [25, -11, 6];
    part.steps = [{after:1}, {after:2}, {after:3}];
    part.spec = {features:[{type:'box'}, {type:'hole', axis:'z', diameter:10, positions:[[4, 5],[8, 10]]},
        {type:'hole', axis:'x', diameter:6, positions:[[11, 7]]}]};
    part.views.top.visible = [[4,5,5,0,360], [8,10,5,0,90], [17,18,5,0,360]];
    part.views.left.visible = [[-11,7,3,0,360]];
    part.views.front.hidden = [[[13,2],[13,30]]];
    const top = alignedEdges(part, 'top', cam, false, 1);
    assert.match(top, /translate\(500,300\) scale\(3,-3\) translate\(-25,11\)/);
    assert.equal(top.match(/circle/g).length, 1);
    assert.match(top, /cx="4"/);
    assert.match(alignedEdges(part, 'left', cam, false, 2), /cx="-11"/);
    assert.match(alignedEdges(part, 'front', cam, true), /13,2 13,30/);
    assert.equal(alignedEdges(part, 'top', cam, false, 0), '');
    assert.equal(alignedEdges(part, 'front', cam, false), '');
    assert.equal(alignedEdges(part, 'iso', cam, true), '');
    assert.equal(alignedEdges({...part,plan:{}}, 'front', cam, true), '');
});

test('旋转对称零件合并同形选项，忽略端点方向与图元顺序', () => {
    const model = specimen();
    assert.equal(quizGroups(model).length, 3);
    const a = [[-1, 0], [1, 0]], b = [[0, 1], [0, 3]];
    model.views.front = {visible: [a, b], hidden: [a]};
    model.views.left = {visible: [b, [...a].reverse()], hidden: [a]};
    assert.ok(quizGroups(model).some(group => group.includes('front') && group.includes('left')));
    model.views.left.hidden = [];
    assert.equal(quizGroups(model).length, 3);
});

test('三面投影保持铰点和长度，带偏移的实物展开后长对正、高平齐、宽相等', () => {
    const model = {center: [12, -38, 70], size: [100, 42, 56]}, point = [35, -30, 51];
    for (const degree of [0, 15, 45, 65, 90]) {
        const boards = projectionPlanes(model, degree * Math.PI / 180);
        const [front, side, top] = boards;
        for (const sign of [-1, 1]) {
            assert.deepEqual(front.map(front.u, sign * front.v), side.map(-side.u, sign * side.v));
            assert.deepEqual(front.map(sign * front.u, -front.v), top.map(sign * top.u, top.v));
        }
        for (const {map, u, v} of boards) {
            const a = map(-u, -v), b = map(u, v);
            assert.ok(Math.abs(Math.hypot(...a.map((x, i) => x - b[i])) - 2 * Math.hypot(u, v)) < 1e-8);
        }
        const [f, s, t] = boards.map(b => b.map(...projectPoint(model, b.view, point)));
        if (degree === 0) {
            assert.deepEqual([f[0], f[2], s[1], s[2], t[0], t[1]], [35, 51, -30, 51, 35, -30]);
        }
        if (degree === 90) {
            assert.ok(Math.abs(s[1] - t[1]) < 1e-8 && Math.abs(s[1] - f[1]) < 1e-8);
            assert.equal(t[0], f[0]);
            assert.equal(s[2], f[2]);
            assert.ok(Math.abs((s[0] - front.map(front.u, 0)[0]) - (front.map(0, -front.v)[2] - t[2])) < 1e-8);
        }
    }
});

test('导读选择真实的中间体，点击孔内及界外无误命中，着色不改变深度', () => {
    const model = specimen(), early = prepare(plate('底板', validate([[[0,0],[100,0],[100,80],[0,80]]]), 100, 10, false));
    model.tags = model.faces.map(() => 1);
    model.steps = [{mesh: {vertices: early.vertices, faces: early.faces, tags: early.faces.map(() => 0)}}, {}];
    const before = stageBody(model, 0), after = stageBody(model, 1);
    assert.equal(model, after);
    assert.equal(before, stageBody(model, 0));
    const original = renderPixels(after, angles.top, 272, 210);
    const highlighted = renderPixels(after, angles.top, 272, 210, {selected: 1});
    const partial = renderPixels(before, angles.top, 272, 210);
    assert.equal(original.cam.scale, partial.cam.scale);
    assert.deepEqual(original.depth, highlighted.depth);
    assert.notDeepEqual(original.pixels, highlighted.pixels);
    assert.equal(pickStep(before, partial, 0.5, 0.5), 0);
    assert.equal(pickStep(after, original, 0.5, 0.5), undefined);
    assert.equal(pickStep(after, original, 0.25, 0.5), 1);
    assert.equal(pickStep(after, original, -0.5, 0.5), undefined);
    assert.doesNotMatch(JSON.stringify(model), /reference/);
});

test('建筑水平剖面保留门窗符号并安全显示房名，立面不重复画房名', () => {
    const model = specimen();
    model.plan = {symbols: [[[0, 0], [22, 14]]], materials: [[[[0, 0], [1, 0], [1, 3]]]],
        rooms: [{at:[2, 3], name:'<script>房间 & 图纸</script>'}]};
    const html = viewShape(model, 'top', 0, 0, 1, false, false, true);
    assert.match(html, /&lt;script&gt;房间 &amp; 图纸/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /0,0 22,14/);
    assert.doesNotMatch(viewShape(model, 'front', 0, 0, 1, false, false, true), /房间/);
    assert.equal(viewName(model, 'top'), '平面图');
});

test('密集平面图只在缩略图中省略互相遮挡的房名，放大后保持原来的注记中心', () => {
    const box = (x, y) => ({x:x-12, y:y-6, width:24, height:12});
    const spaces = [[10, 0], [30, 0], [55, 80], [10, 37]];
    const {crowded, factor} = roomSpacing(spaces.map(([x, y]) => box(x, y)));
    assert.deepEqual(crowded, new Set([0, 1]));
    assert.equal(factor, 27/20);
    assert.equal(roomSpacing(spaces.map(([x, y]) => box(x*factor, y*factor))).crowded.size, 0);
    assert.equal(roomSpacing([]).factor, 1);
});
