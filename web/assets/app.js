import {angles, basis, marker, pick, prepare, show} from './scene.js';
import {alignedEdges, candidate, cutInfo, detailedPlan, directions, locator, mm, quizGroups, sheet, viewName} from './drawing.js';
import {attachImporter} from './importer.js';
import {Lesson} from './learning.js';
import {FoldDemo} from './unfold.js';
import {slantedPlane} from './space.js';
import {Inspector, slantedLocator} from './inspection.js';
import {createStudio} from './studio.js';
import {action,element} from './ui.js';
import {ledger} from './exercises.js';
import {cadArchive} from './cad.js';

/** 查找当前课件中固定的控件。 */
const $ = id => document.getElementById(id);
const rawData = $('data').textContent;
const template = '<!doctype html>\n' + document.documentElement.outerHTML;
const models = JSON.parse(rawData);
const canvas = $('scene'), prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fold = new FoldDemo($, prefersReducedMotion);
const tabs = ['learn', 'views', 'section', 'inspect', 'quiz'];
const inspector = new Inspector(() => draw(), index => selectModel(+$('models').value, index, 'inspect'));
let model, side, frame, pointer, point, focus, animation, spin, redrawTimer;
let orbit = angles.iso, zoom = 1, mode = 'learn', axis = 0, sectionType = 'section';
let cutFraction = 0.5;
let score = 0, total = 0, question = 0;
const lesson = new Lesson($, {
    refresh: () => draw(), finish: () => changeMode('views'), section: showSection,
    align: view => pose(focus === view ? 'iso' : view),
});
const studio = createStudio(() => ({model, mode, step:lesson.index, focus, cut:mode==='section'?cutting():null,
    examples:model.example?models.filter(m=>m.example):[],stop, jump:changeMode, showSection, pose, openStep:index=>{changeMode('learn'); lesson.select(index);},
    retryQuiz:position=>{question=Number.isSafeInteger(position)&&position>=0?position:0;exercise();changeMode('quiz');}}));
$('openExam').onclick=()=>studio.open('paper');
$('openReview').onclick=()=>studio.open('review');

/** 让建筑与机械的观察按钮、题干和提示共用当前图种的术语。 */
function labelOf(view) {
    return viewName(model, view);
}

/** 在指定高度水平切开，俯看时与右侧建筑平面图相符。 */
function horizontalCut() {
    return cutInfo(model, 2, (model.plan.at - model.lo[2]) / model.size[2]);
}

/** 管理一组按钮的当前选择。 */
function active(attribute, value) {
    for (const node of document.querySelectorAll('[data-' + attribute + ']')) {
        node.setAttribute('aria-pressed', String(node.dataset[attribute] === String(value)));
    }
}

/** 返回与当前切平面对应的投影和保留侧。 */
function cutting() {
    if (axis === 3) return slantedPlane(model, +$('azimuth').value, +$('elevation').value, cutFraction, $('reverse').checked);
    return cutInfo(model, axis, cutFraction);
}

/** 让坐标三叉随相机同步旋转，正对视线的轴以点表示。 */
function triad() {
    const ctx = $('axes').getContext('2d'), axes = basis(orbit);
    ctx.clearRect(0, 0, 180, 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 22px sans-serif';
    ctx.lineWidth = 3.5;
    for (const i of [0, 1, 2].sort((a, b) => axes[2][a] - axes[2][b])) {
        const dx = axes[0][i], dy = -axes[1][i];
        ctx.strokeStyle = ctx.fillStyle = ['#c24c44', '#25805a', '#3069c6'][i];
        ctx.beginPath();
        ctx.moveTo(90, 90);
        ctx.lineTo(90 + 54 * dx, 90 + 54 * dy);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(90 + 54 * dx, 90 + 54 * dy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        if (Math.hypot(dx, dy) > 0.28) ctx.fillText('XYZ'[i], 90 + dx * 73, 90 + dy * 73);
    }
}

/** 将相机、剖切和三维选点同步到主画布。 */
function draw(fast = false) {
    const learning = mode === 'learn';
    const body = learning ? lesson.body() : model;
    const cut = mode === 'section' ? cutting() :
        (model.plan && focus === 'top' && mode !== 'learn' ? horizontalCut() : null);
    const selected = learning && model.steps.length > 1 ? lesson.index : undefined;
    const opacity = 1 - Number($('transparency').value)/100;
    const transparentGroup = $('ghostTarget').value === '' ? undefined : Number($('ghostTarget').value);
    frame = show(canvas, body, orbit, {cut, selected, opacity, transparentGroup, zoom: zoom * (model.plan ? 0.91 : 0.84)}, fast);
    $('rulerMarks').toggleAttribute('hidden', mode !== 'inspect');
    if (frame && mode === 'inspect') inspector.paint($('rulerMarks'), frame);
    const lines = $('modelEdges');
    const aligned = frame && !fast && focus && orbit === angles[focus] && body === model && (learning || mode === 'views');
    if (aligned) lines.setAttribute('viewBox', [0, 0, frame.w, frame.h].join(' '));
    lines.innerHTML = aligned ? alignedEdges(model, focus, frame.cam, $('hidden').checked, selected) : '';
    triad();
    const pin = $('marker');
    pin.hidden = true;
    if (point && frame && mode === 'views') {
        const {x, y, hidden} = marker(model, frame, point);
        pin.hidden = x < 0 || y < 0 || x > 1 || y > 1;
        pin.style.left = x * 100 + '%';
        pin.style.top = y * 100 + '%';
        pin.classList.toggle('occluded', hidden);
    }
}

/** 同步投影辅助线、观察方向提示和追踪点坐标。 */
function projections() {
    const crowded = sheet($('sheet'), model, {hidden: $('hidden').checked, centers: $('centers').checked, guides: $('guides').checked,
        dims: $('dims').checked, rooms: $('rooms').checked, point, focus});
    $('clearPoint').hidden = !point;
    if (point) {
        $('insight').textContent = point.map((v, i) => 'XYZ'[i] + ' ' + mm(v)).join('　') + ' mm';
        $('explain').textContent = model.plan ? '橙点在平面图中标出水平位置，在立面图中标出高度。切面以上的点只作定位。'
            : '橙点表示同一点的三个投影。模型上虚圈表示该点被遮挡，坐标为近似值。';
    } else if (model.plan) {
        $('insight').textContent = focus && focus !== 'iso' ? labelOf(focus) + ' · ' + directions[focus] + '看'
            : '平面图看位置，立面图看高度';
        $('explain').textContent = crowded
            ? '离地 ' + mm(model.plan.at) + ' mm 水平剖切。缩略图省略了相邻的房名，点「放大平面图」查看完整标注。'
            : model.plan.extended
            ? '以室内地面为零。平面在离地 ' + mm(model.plan.at) + ' mm 处切开向下看。对照立面，找出与地面有高差的构件。'
            : focus === 'front' || focus === 'left'
            ? '立面总高 ' + mm(model.size[2]) + ' mm，包含墙高 ' + mm(model.plan.wallHeight)
              + ' mm 和楼板厚 ' + mm(model.plan.slab) + ' mm。比较门和窗的下沿。'
            : '水平切到离地 ' + mm(model.plan.at) + ' mm，再向下看。立面总高含 ' + mm(model.plan.slab) + ' mm 厚的楼板。';
    } else if (focus && focus !== 'iso') {
        $('insight').textContent = labelOf(focus) + ' · ' + directions[focus] + '看';
        $('explain').textContent = {front: '主视图表达长度和高度。与俯视图长对正，与侧视图高平齐。',
            top: '俯视图表达长度和宽度。借助 45° 转向线，把宽度传递给侧视图。',
            left: '从物体左侧观察，高度和主视图对齐，靠前的部分画在右侧。',
            right: '从物体右侧观察，高度和主视图对齐，靠前的部分画在左侧。'}[focus];
        if ($('hidden').checked && model.views[focus].hidden.length) {
            $('explain').textContent += ' 模型上的浅色虚线标出了被挡住的边。';
        }
    } else {
        $('insight').textContent = '长对正，高平齐，宽相等';
        $('explain').textContent = '点击视图切换观察方向，或在三维模型上选点，追踪三个投影。';
    }
}

/** 剖切位置、材料填充与后方轮廓均来自当前切平面。 */
function section(fast = false) {
    const cut = cutting();
    const tilted = axis === 3;
    $('tilt').hidden = !tilted;
    $('azimuthText').textContent = $('azimuth').value+'°';
    $('elevationText').textContent = $('elevation').value+'°';
    $('cutAxis').textContent = tilted ? '偏移' : 'XYZ'[axis] + ' =';
    $('station').value = Number((cut.relative ?? cut.at).toFixed(5));
    $('station').setCustomValidity('');
    $('plane').value = cutFraction * 1000;
    $('plane').setAttribute('aria-valuetext', $('cutAxis').textContent+' '+$('station').value+' mm');
    $('locatorTitle').textContent = tilted ? '外形范围与斜切面 · 偏移从中心量起' : labelOf(cut.base) + ' · 剖切位置';
    if(tilted) slantedLocator($('location'),model,cut);
    else {
        $('location').removeAttribute('viewBox');
        locator($('location'), model, cut);
    }
    const display = show($('cross'), model, cut.orbit || angles[cut.view], {cut, mode: sectionType, zoom: 0.9}, fast);
    $('cutTitle').textContent = tilted ? '垂直于斜切面观察' : '沿箭头' + directions[cut.view] + '看';
    $('cutText').textContent = !display?.ids.includes(-1) ? '此处未切到材料，请移动剖切面。'
        : model.plan && axis === 2 && sectionType === 'section' ?
            '橙色斜线是切到的材料。上下移动，观察墙上的门窗洞口何时出现。地面标高为 0。'
        : sectionType === 'section' ? '斜线表示被切到的材料。剖视图还保留切面后方能看到的轮廓。'
        : '断面图只保留切平面与实体的交集，孔和空腔留白。';
}

/** 刷新当前教学模式，滑动时节流并在停止后恢复清晰度。 */
function render(fast = false) {
    draw(fast);
    if (mode === 'learn') lesson.paper();
    if (mode === 'views') projections();
    if (mode === 'section') section(fast);
    clearTimeout(redrawTimer);
    if (fast) redrawTimer = setTimeout(() => render(), 115);
}

/** 停止自动旋转和相机插值，避免手势与动画互相覆盖。 */
function stop() {
    cancelAnimationFrame(animation);
    spin = false;
    $('spin').setAttribute('aria-pressed', 'false');
}

/** 选择主视、侧视、俯视或从剖切侧观察的轴测角度。 */
function pose(view, animate = true) {
    stop();
    focus = view;
    active('pose', view);
    let goal = angles[view];
    if (view === 'iso' && model.plan) goal = [0.51, 0.79];
    if (view === 'iso' && mode === 'section' && axis === 0 && !model.third) goal = [-0.88, 0.45];
    if (view === 'iso' && mode === 'section' && axis === 3) {
        const [az,el] = cutting().orbit;
        goal = [az+0.62,el*0.67+0.22];
    }
    const start = orbit, startTime = performance.now();
    const delta = Math.atan2(Math.sin(goal[0] - start[0]), Math.cos(goal[0] - start[0]));
    /** 取较短旋转路径，尊重系统减少动态效果的选择。 */
    function tick(time) {
        const t = Math.max(0, Math.min(1, (time - startTime) / 360));
        const u = t * t * (3 - 2 * t);
        orbit = [start[0] + delta * u, start[1] + (goal[1] - start[1]) * u];
        if (t < 1) {
            draw(true);
            animation = requestAnimationFrame(tick);
        } else {
            orbit = goal;
            draw();
        }
    }
    if (animate && !prefersReducedMotion.matches) animation = requestAnimationFrame(tick);
    else {
        orbit = goal;
        draw();
    }
    if (mode === 'views') projections();
}

/** 打开导读或习题的指定切面。仅需观察材料时直接显示断面图。 */
function showSection(station, slice = false) {
    if (station) {
        axis = 'xyz'.indexOf(station[0]);
        cutFraction = (station[1] - model.lo[axis]) / model.size[axis];
    } else {
        axis = model.plan ? 2 : 0;
        cutFraction = model.plan ? (model.plan.at - model.lo[2]) / model.size[2] : 0.5;
    }
    sectionType = slice ? 'slice' : 'section';
    active('cut', sectionType);
    active('axis', axis);
    changeMode('section');
}

/** 切换模式时保留当前模型和学习进度，清理不适用的选点和视角。 */
function changeMode(nextMode) {
    if (nextMode !== 'section') $('backToQuiz').hidden = true;
    mode = nextMode;
    active('mode', mode);
    for (const key of tabs) $(key).hidden = mode !== key;
    point = null;
    zoom = 1;
    $('stage').classList.toggle('learning', mode === 'learn' && model.steps.length > 1);
    $('historyTools').hidden = true;
    $('sourceBtn').hidden = !model.pages?.length || mode === 'learn';
    $('planeView').hidden = !model.plan;
    $('topPose').textContent = model.plan && ['views', 'quiz'].includes(mode) ? '平面' : '俯视';
    $('gesture').textContent = mode === 'inspect' ? '点选模型测量　拖动旋转　滚轮缩放' :
        mode === 'views' ? '拖动旋转　滚轮缩放　点选表面追踪投影' : '拖动旋转　滚轮缩放　双击复位';
    if (mode === 'learn') lesson.update();
    if (mode === 'quiz' && !$('answers').childElementCount) exercise();
    pose('iso', false);
    if (mode === 'section') section();
}

/** 切换课件时同步建筑和机械术语，优先展示该图对应的引导步骤。 */
function selectModel(index, variantIndex = -1, nextMode = null) {
    const original=models[index];
    model = prepare(variantIndex === -1 ? original : original.variants[variantIndex].model);
    inspector.load(model, original, variantIndex);
    $('ghostTarget').replaceChildren(new Option('整个模型',''));
    (model.steps||[]).forEach((step,i) => $('ghostTarget').add(new Option('仅第 '+(i+1)+' 步的表面 · '+step.title, String(i))));
    $('ghostTarget').hidden=!model.tags || model.steps?.length < 2;
    $('transparency').value='0';
    $('ghost').setAttribute('aria-pressed','false');
    $('transparencyText').textContent='0%';
    side = model.third ? 'right' : 'left';
    $('models').value = String(index);
    $('modelName').textContent = model.name;
    $('modelName').title = model.name;
    $('meta').textContent = (model.example ? '示例 · ' : '') + (model.plan
        ? model.plan.extended
            ? '墙高 ' + mm(model.plan.wallHeight) + ' mm　标高范围 ' + mm(model.lo[2]) + ' 至 ' + mm(model.hi[2]) + ' mm'
            : '墙高 ' + mm(model.plan.wallHeight) + ' ＋ 板厚 ' + mm(model.plan.slab) + ' ＝ 总高 ' + mm(model.size[2]) + ' mm'
        : '外形尺寸　' + model.size.map(mm).join(' × ') + ' mm');
    $('projectionTitle').textContent = model.plan ? '平面与立面' : model.third ? '第三角投影' : '第一角投影';
    $('viewTab').textContent = model.plan ? '平立面图' : '三视图';
    $('frontPose').textContent = model.plan ? '正立面' : '主视';
    $('hiddenLabel').hidden = $('centerLabel').hidden = Boolean(model.plan);
    $('expandPlan').hidden = $('roomLabel').hidden = !model.plan;
    $('stage').classList.toggle('floor', Boolean(model.plan));
    $('unfold').hidden = Boolean(model.plan || model.third);
    $('learnTab').hidden = !model.steps?.length;
    $('sheet').setAttribute('aria-label', model.plan ? '建筑平面和立面，点按切换方向' : '三视图，点按切换方向');
    $('models').disabled = models.length <= 1;
    $('models').setAttribute('aria-disabled', String(models.length <= 1));
    $('sidePose').dataset.pose = side;
    $('sidePose').textContent = model.plan ? '左立面' : model.third ? '右视' : '左视';
    $('sourceBtn').hidden = !model.pages?.length;
    $('notesBtn').hidden = !model.notes?.length;
    $('specialLab').hidden=!(model.components||model.sheet);
    $('specialLab').textContent=model.components?'装配爆炸图':'钣金折弯';
    $('specialLab').onclick=()=>studio.open(model.components?'assembly':'metal');
    axis = model.plan ? 2 : 0;
    cutFraction = model.plan ? (model.plan.at - model.lo[2]) / model.size[2] : 0.5;
    question = score = total = 0;
    $('answers').replaceChildren();
    sectionType = 'section';
    active('cut', sectionType);
    active('axis', axis);
    lesson.load(model);
    changeMode(nextMode || (model.steps?.length ? 'learn' : 'views'));
}

/** 仅在首次进入或手动按下一题时出题，去剖切或找视图不跳题，也不重复计分。 */
function exercise() {
    const questions = model.questions || [];
    const position = question++ % (questions.length + 3);
    $('score').textContent = '答对 ' + score + ' / ' + total;
    $('answers').replaceChildren();
    $('next').disabled = true;
    $('verifyAnswer').hidden = true;
    $('verifyAnswer').onclick = null;
    $('answers').classList.toggle('textAnswers', position < questions.length);
    if (position < questions.length) {
        const q = questions[position];
        $('quizType').textContent = '看图想一想';
        $('question').textContent = q.ask;
        $('feedback').textContent = '可以先旋转模型，看清以后再选。';
        q.options.forEach((option, i) => {
            const b = document.createElement('button');
            b.textContent = 'ABCD'[i] + '　' + option;
            b.onclick = () => {
                const match = i + 1 === q.answer;
                ledger(model).record('paper','source'+position,q.ask,match,{id:'source'+position});
                total++;
                if (match) score++;
                [...$('answers').children].forEach((button, j) => {
                    button.disabled = true;
                    if (q.answer === j + 1) button.classList.add('correct');
                });
                if (!match) b.classList.add('wrong');
                $('score').textContent = '答对 ' + score + ' / ' + total;
                $('feedback').textContent = (match ? '答对了。' : '答案是 ' + 'ABCD'[q.answer - 1] + '。') + q.why;
                $('next').disabled = false;
                if (q.cut) {
                    $('verifyAnswer').hidden = false;
                    $('verifyAnswer').onclick = () => {
                        showSection(q.cut, q.slice);
                        $('backToQuiz').hidden = false;
                    };
                }
            };
            $('answers').append(b);
        });
        return;
    }
    $('quizType').textContent = '视图辨认';
    const choices = quizGroups(model);
    const answer = ['front', 'top', side][position - questions.length];
    for (let i = choices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    $('question').textContent = '哪一张是' + model.name + '的' + labelOf(answer) + '？';
    $('feedback').textContent = choices.length === 3 ? (model.plan ? '先数一数门窗洞口，再找房间的分隔线。'
        : '先观察孔、槽与台阶，再根据观察方向选择。') : '这个模型有相同的投影，已将相同图形合并。';
    choices.forEach((group, i) => {
        const button = document.createElement('button');
        button.innerHTML = candidate(model, group[0]) + '<span>' + 'ABC'[i] + '</span>';
        button.onclick = () => {
            const match = group.includes(answer);
            ledger(model).record('builtin',position,$('question').textContent,match,{position});
            total++;
            if (match) score++;
            [...$('answers').children].forEach((option, j) => {
                option.disabled = true;
                option.lastChild.textContent = 'ABC'[j] + '　' + choices[j].map(labelOf).join(' / ');
                if (choices[j].includes(answer)) option.classList.add('correct');
            });
            if (!match) button.classList.add('wrong');
            $('score').textContent = '答对 ' + score + ' / ' + total;
            $('feedback').textContent = (match ? '答对了。' : '你选的是' + group.map(labelOf).join('和') + '。')
                + (model.plan && answer === 'top' ? '平面图是水平切开后向下看。' : labelOf(answer) + '要' + directions[answer] + '看。');
            $('next').disabled = false;
            pose(answer);
        };
        $('answers').append(button);
    });
}

/** 改变缩放比例并约束可见范围。 */
function magnify(amount) {
    zoom = Math.min(3.6, Math.max(0.36, zoom * amount));
    draw();
}

/** 响应自由旋转，取消标准视角的高亮。 */
function rotate(az, el) {
    stop();
    orbit = [az, Math.max(-Math.PI / 2, Math.min(Math.PI / 2, el))];
    if (focus) {
        focus = null;
        active('pose', '');
        if (mode === 'views') projections();
    }
    draw(true);
}

canvas.onpointerdown = e => {
    if (e.button !== 0 || pointer) return;
    stop();
    canvas.setPointerCapture(e.pointerId);
    pointer = {x: e.clientX, y: e.clientY, id: e.pointerId, orbit};
};
canvas.onpointermove = e => {
    if (pointer?.id !== e.pointerId) return;
    const x = e.clientX - pointer.x, y = e.clientY - pointer.y;
    if (Math.hypot(x, y) < 4 && !pointer.moved) return;
    pointer.moved = true;
    rotate(pointer.orbit[0] - x / 140, pointer.orbit[1] + y / 140);
};
canvas.onpointerup = e => {
    if (pointer?.id !== e.pointerId) return;
    if (!pointer.moved && frame && (mode === 'views' || mode === 'learn' || mode === 'inspect')) {
        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width, y = (e.clientY - rect.top) / rect.height;
        if (mode === 'learn') lesson.locate(frame, x, y);
        else if (mode === 'inspect') inspector.pick(frame,x,y);
        else {
            point = pick(model, frame, x, y);
            projections();
        }
    }
    pointer = null;
    draw();
};
canvas.onlostpointercapture = () => { pointer = null; };
canvas.onwheel = e => {
    e.preventDefault();
    magnify(Math.exp(-e.deltaY / 600));
};
canvas.onkeydown = e => {
    if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        rotate(orbit[0] + ({ArrowLeft: -0.15, ArrowRight: 0.15}[e.key] || 0),
            orbit[1] + ({ArrowDown: -0.15, ArrowUp: 0.15}[e.key] || 0));
        draw();
    } else if (['+', '='].includes(e.key)) magnify(1.2);
    else if (e.key === '-') magnify(1 / 1.2);
    else if (e.key === 'Home') $('fitBtn').click();
};

$('spin').onclick = () => {
    if (spin) {
        stop();
        draw();
        return;
    }
    rotate(...orbit);
    spin = true;
    $('spin').setAttribute('aria-pressed', 'true');
    let last = performance.now();
    /** 按时钟推进，让不同帧率下的转速一致。 */
    function advance(time) {
        if (!spin) return;
        orbit = [orbit[0] + Math.min(100, time - last) * 0.00058, orbit[1]];
        last = time;
        draw(true);
        animation = requestAnimationFrame(advance);
    }
    animation = requestAnimationFrame(advance);
};
$('zoomOut').onclick = () => magnify(1 / 1.2);
$('zoomIn').onclick = () => magnify(1.2);
canvas.ondblclick = $('fitBtn').onclick = () => {
    point = null;
    zoom = 1;
    pose('iso');
};
$('clearPoint').onclick = () => {
    point = null;
    render();
};
$('unfold').onclick = () => {
    stop();
    fold.open(model, point, $('hidden').checked);
};
$('models').onchange = e => selectModel(+e.target.value);
$('hidden').onchange = () => render();
$('centers').onchange = $('guides').onchange = $('dims').onchange = $('rooms').onchange = projections;
$('plane').oninput = () => {
    cutFraction = +$('plane').value / 1000;
    render(true);
};
$('station').onchange = () => {
    const position = $('station').valueAsNumber;
    const cut = cutting(), [lo,hi] = cut.range || [model.lo[axis],model.hi[axis]];
    if (!(position > lo && position < hi)) {
        $('station').setCustomValidity('切面应在 ' + mm(lo) + ' 到 ' + mm(hi) + ' mm 之间。');
        $('station').reportValidity();
        $('station').value = Number((cut.relative ?? cut.at).toFixed(5));
        return;
    }
    cutFraction = (position - lo) / (hi - lo);
    render();
};
$('station').onkeydown = e => {
    if (e.key === 'Enter') $('station').blur();
};
$('mid').onclick = () => {
    const range = cutting().range;
    cutFraction = range ? -range[0]/(range[1]-range[0]) : 0.5;
    render();
};
$('azimuth').oninput = $('elevation').oninput = $('reverse').onchange = () => {
    const range=cutting().range;
    const d=Number($('station').value);
    cutFraction=Math.min(.999,Math.max(.001,(d-range[0])/(range[1]-range[0])));
    stop();
    focus=null;
    active('pose','');
    const [az,el]=cutting().orbit;
    orbit=[az+.62,el*.67+.22];
    render(true);
};
$('transparency').oninput = () => {
    $('ghost').setAttribute('aria-pressed',String(+$('transparency').value>0));
    $('transparencyText').textContent=$('transparency').value+'%';
    render(true);
};
$('ghost').onclick = () => {
    $('transparency').value = +$('transparency').value>0 ? '0' : '72';
    $('transparency').oninput();
};
$('ghostTarget').onchange=()=>draw();
$('planeView').onclick = () => showSection(['z', model.plan.at]);
$('backToQuiz').onclick = () => changeMode('quiz');
$('next').onclick = () => {
    exercise();
    changeMode('quiz');
};
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    if (mode !== b.dataset.mode) changeMode(b.dataset.mode);
});
document.querySelectorAll('[data-pose]').forEach(b => b.onclick = () => pose(b.dataset.pose));
document.querySelectorAll('[data-axis]').forEach(b => b.onclick = () => {
    axis = +b.dataset.axis;
    active('axis', axis);
    cutFraction = 0.5;
    if(axis===3) {
        const [lo,hi]=cutting().range;
        cutFraction=-lo/(hi-lo);
    }
    pose('iso');
    section();
});
document.querySelectorAll('[data-cut]').forEach(b => b.onclick = () => {
    sectionType = b.dataset.cut;
    active('cut', sectionType);
    section();
});
$('sheet').onclick = e => {
    const view = e.target.closest('[data-view]');
    if (view) pose(view.dataset.view);
};
$('sheet').onkeydown = e => {
    if (['Enter', ' '].includes(e.key) && e.target.dataset.view) {
        e.preventDefault();
        const view = e.target.dataset.view;
        pose(view);
        $('sheet').querySelector('[data-view="' + view + '"]').focus();
    }
};

// 大图独立缩放，不改变模型相机、主图勾选状态或当前剖切坐标。
const planScroll = $('planScroll'), planDetail = $('planDetail');
let planZoom = 1;
function zoomPlan(value) {
    const {clientWidth: w, clientHeight: h} = planScroll;
    if (!w || !h) return;
    const x = (planScroll.scrollLeft + w / 2) / planScroll.scrollWidth;
    const y = (planScroll.scrollTop + h / 2) / planScroll.scrollHeight;
    planZoom = Math.min(4, Math.max(1, value));
    const box = planDetail.viewBox.baseVal;
    const scale = planZoom * Math.min(w / box.width, h / box.height);
    planDetail.style.width = Math.floor(box.width * scale) + 'px';
    planDetail.style.height = Math.floor(box.height * scale) + 'px';
    planScroll.scrollLeft = x * planScroll.scrollWidth - w / 2;
    planScroll.scrollTop = y * planScroll.scrollHeight - h / 2;
    $('planFit').textContent = Math.round(planZoom * 100) + '%';
    $('planMinus').disabled = planZoom === 1;
    $('planPlus').disabled = planZoom === 4;
}
$('expandPlan').onclick = () => {
    if (!model.plan) return;
    stop();
    $('planLevel').textContent = '水平剖切　Z = ' + mm(model.plan.at) + ' mm';
    $('planNames').checked = $('rooms').checked;
    $('planNames').disabled = !model.plan.rooms.length;
    $('planViewer').showModal();
    detailedPlan(planDetail, model, planScroll.clientWidth, planScroll.clientHeight);
    zoomPlan(1);
};
$('planMinus').onclick = () => zoomPlan(planZoom / 2);
$('planPlus').onclick = () => zoomPlan(planZoom * 2);
$('planFit').onclick = () => zoomPlan(1);
new ResizeObserver(() => {
    if ($('planViewer').open) {
        detailedPlan(planDetail, model, planScroll.clientWidth, planScroll.clientHeight);
        zoomPlan(planZoom);
    }
}).observe(planScroll);

/** 打开课件帮助、原图或导出对话框。用户文件信息统一作为纯文本插入。 */
function info(title, lines = []) {
    const body = $('body');
    $('infoTitle').textContent = title;
    body.replaceChildren();
    for (const value of lines) {
        const p = document.createElement('p');
        p.textContent = value;
        body.append(p);
    }
    $('info').showModal();
    return body;
}

document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('guide').onclick = () => info('怎样看懂这张图', [
    '先点图上的编号，看立体图里哪些面变成橙色。选择“分步搭建”，对照前后两步发生了什么变化。也可以点模型的表面，回到对应的讲解。',
    '拖动或用方向键旋转模型，滚轮或加减键缩放，双击或按 Home 复位。',
    '建筑平面图表示从指定高度水平切开后向下看的结果。平面图上的圆弧表示门扇能扫过的区域。',
    '在三视图中点选一个方向，浅色虚线会叠到完整模型上，对照被挡住的轮廓。点选模型上的一个点，再用“投影展开”观察第一角投影的三张图如何摊平。标注是外形总尺寸，单位为毫米。',
    '在读图练习里先做预测，再看解释。带“剖开验证”的题可以直接跳到相应位置，试完再回到原题。',
    '在测量复核中点模型量距离、夹角或圆边，选择透明观察的表面。在剖切演示中选择轴向或斜切，调节角度和位置。橙色斜线标识被切到的材料，不处理筋板等特殊画法。',
    '本地导入支持单轮廓黑白图片，以及由直线、圆、圆弧和直边轻量多段线组成的 ASCII DXF。图片请预先裁掉图框、标注与其他视图。',
    '要制作新课件，在 Agent 中选中 cad-teaching-workbench，直接发送工程图即可。支持从三视图、轴测图、断面图、平立面图等读出形体。课件用于空间想象练习，工程用途需要另行核实。'
]);
$('notesBtn').onclick = () => info('建模说明', model.notes);
$('sourceBtn').onclick = () => {
    const body = info('原图预览');
    model.pages.forEach((url, i) => {
        const img = document.createElement('img');
        img.src = url;
        img.alt = '原图预览 ' + (i + 1);
        body.append(img);
    });
};

/** 按毫米数值写二进制 STL，始终导出完整网格。 */
function stl() {
    const buffer = new ArrayBuffer(84 + 50 * model.faces.length), data = new DataView(buffer);
    data.setUint32(80, model.faces.length, true);
    model.faces.forEach((face, i) => {
        const values = [...model.normals[i], ...face.flatMap(index => model.vertices[index])];
        values.forEach((value, k) => data.setFloat32(84 + 50 * i + 4 * k, value, true));
    });
    return buffer;
}

/** 为当前零件建立独立课件，排除其他零件、运行时缓存和未提交的导入表单。 */
function lessonFile() {
    const {normals, center, size, ...content} = model;
    return template.replace(rawData, () => JSON.stringify([content]).replaceAll('<', '\\u003c'));
}

/** 按需生成下载内容，下载后释放临时地址。 */
function saveButton(text, ext, mime, make) {
    const btn = document.createElement('button');
    btn.textContent = text;
    btn.onclick = () => {
        const a = document.createElement('a');
        let data;
        try { data=make(); }
        catch(error){$('body').append(element('p',error.message));return;}
        a.href = URL.createObjectURL(new Blob([data], {type: mime}));
        a.download = model.name.replace(/[\\/:*?"<>|]/g, '_') + '.' + ext;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        $('info').close();
    };
    $('body').append(btn);
}

$('download').onclick = () => {
    info('导出 ' + model.name, ['导出完整模型。课件保留当前模型、讲解与已附的原图预览。']);
    saveButton('离线交互课件 · HTML', 'html', 'text/html', lessonFile);
    saveButton('三维网格 · STL（毫米）', 'stl', 'model/stl', stl);
    saveButton('CAD 跟画与分步 DXF · ZIP','zip','application/zip',()=>cadArchive(model));
    if (model.spec) saveButton('可编辑特征 · JSON', 'json', 'application/json', () => JSON.stringify(model.spec, null, 2));
};
attachImporter($, part => {
    const base = part.name;
    for (let n = 2; models.some(m => m.name === part.name); n++) part.name = base + ' (' + n + ')';
    models.push(part);
    $('models').add(new Option(part.name, String(models.length - 1)));
    mode = 'views';
    selectModel(models.length - 1);
});
if(models[0].geometry){
    model=models[0];
    document.querySelector('header').hidden=true;
    document.querySelector('main').hidden=true;
    const home=element('article',undefined,'geometryHome');
    home.append(element('h2',model.name),action('打开画法几何实验',()=>studio.open(model.geometry.exercise),'ts-button'));
    for(const text of model.notes)home.append(element('p',text));
    for(const src of model.pages||[]){
        const image=element('img');
        image.src=src;image.alt='题图';home.append(image);
    }
    document.body.append(home);
    studio.open(model.geometry.exercise);
}else{
    models.forEach((part, i) => $('models').add(new Option(part.name, String(i))));
    selectModel(0);
    new ResizeObserver(() => render()).observe($('stage'));
}
