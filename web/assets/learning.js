import {lessonProjection, viewName} from './drawing.js';
import {pickStep, stageBody} from './scene.js';

const svgNS = 'http://www.w3.org/2000/svg';

/** 构造纯 SVG 图元，原图比例与标记使用同一坐标系。 */
function element(name, attributes) {
    const node = document.createElementNS(svgNS, name);
    for (const [key, v] of Object.entries(attributes)) node.setAttribute(key, String(v));
    return node;
}

/** 让图像编号也可以通过回车和空格选择。 */
function activateKey(event) {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    event.currentTarget.dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

/** 将带编号的点位绑定到整页百分比，缩放或切换窗口后标记仍指向同一条线。 */
function markedDrawing(svg, image, model, index, select) {
    const step = model.steps[index], page = step.page || 1;
    const w = image.naturalWidth, h = image.naturalHeight;
    const [l, t, r, b] = step.frame || [0, 0, 100, 100];
    const vw = w * (r - l) / 100, vh = h * (b - t) / 100;
    const unit = Math.max(vw / Math.max(1, svg.clientWidth), vh / Math.max(1, svg.clientHeight));
    const pad = unit * 3;
    svg.setAttribute('viewBox', [w * l / 100 - pad, h * t / 100 - pad, vw + 2 * pad, vh + 2 * pad].join(' '));
    const clip = element('clipPath', {id: 'paperCrop'});
    clip.append(element('rect', {x: w * l / 100, y: h * t / 100, width: vw, height: vh}));
    svg.replaceChildren(clip, element('image', {href: image.src, width: w, height: h, 'clip-path': 'url(#paperCrop)'}));
    /** 保持选中点位在其他标记上方，并给原图的笔画让出空间。 */
    function pin(i) {
        const item = model.steps[i];
        if (!item.pin || (item.page || 1) !== page) return;
        const [x, y] = item.pin;
        if (x < l || x > r || y < t || y > b) return;
        const len = Math.min(vw / unit, vh / unit) < 260 ? 21 : 28;
        const dx = (x < (l + r) / 2 ? -1 : 1) * len;
        const dy = (y < (b + t) / 2 ? -1 : 1) * len * 0.7;
        const cx = Math.max((l-x) * w / 100 / unit + 12, Math.min((r-x) * w / 100 / unit - 12, dx));
        const cy = Math.max((t-y) * h / 100 / unit + 12, Math.min((b-y) * h / 100 / unit - 12, dy));
        const g = element('g', {transform: 'translate(' + [x * w / 100, y * h / 100] + ') scale(' + unit + ')',
            role: 'button', tabindex: 0, class: 'hotspot', 'data-pin': i, 'aria-pressed': i === index,
            'aria-label': '第 ' + (i+1) + ' 步，' + item.title});
        const desc = element('title', {});
        desc.textContent = item.title;
        const text = element('text', {x: cx, y: cy + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central'});
        text.textContent = i + 1;
        g.append(desc, element('line', {x1:0, y1:0, x2:cx, y2:cy}),
            element('circle', {r: 4}), element('circle', {cx, cy, r: 11}),
            text, element('circle', {cx, cy, r: 16, class:'hit'}));
        g.onclick = () => {
            const focused = document.activeElement === g;
            select(i);
            if (focused) svg.querySelector('[data-pin="' + i + '"]')?.focus({preventScroll: true});
        };
        g.onkeydown = activateKey;
        svg.append(g);
    }
    for (let k = 0; k < model.steps.length; k++) if (k !== index) pin(k);
    pin(index);
}

/** 管理原图与实体的双向选中、分步搭建和当前题目的讲解。 */
export class Lesson {
    /** 只持有与导读面板相关的状态，模型切换时重置。 */
    constructor($, actions) {
        this.$ = $;
        this.actions = actions;
        $('prevStep').onclick = () => this.select(this.index - 1);
        $('nextStep').onclick = () => {
            if (this.index + 1 < this.model.steps.length) this.select(this.index + 1);
            else actions.finish();
        };
        $('goSection').onclick = () => actions.section(this.current().cut);
        $('expandPaper').onclick = () => $('sourceBtn').click();
        $('alignPaper').onclick = () => actions.align(this.current().view);
        for (const button of document.querySelectorAll('[data-history]')) {
            button.onclick = () => {
                this.partial = button.dataset.history === 'build';
                this.update();
                actions.refresh();
            };
        }
    }

    /** 对多阶段模型建立可跳转的讲解目录。 */
    load(model) {
        this.model = model;
        this.image = null;
        this.index = 0;
        this.partial = false;
        const list = this.$('stepList');
        list.replaceChildren();
        for (const [i, item] of (model.steps || []).entries()) {
            const b = document.createElement('button');
            b.textContent = i + 1;
            b.title = item.title;
            b.setAttribute('aria-label', '第 ' + (i + 1) + ' 步，' + item.title);
            b.onclick = () => this.select(i);
            list.append(b);
        }
    }

    /** 获取当前讲解，便于原图和剖面共用同一指向。 */
    current() {
        return this.model.steps?.[this.index];
    }

    /** 返回当前步骤应画的真实网格，完整态不隐藏后续特征。 */
    body() {
        return this.partial ? stageBody(this.model, this.index) : this.model;
    }

    /** 点击实体的可见面可回到形成它的步骤。 */
    locate(frame, x, y) {
        const index = pickStep(this.body(), frame, x, y);
        if (index !== undefined) this.select(index);
    }

    /** 改变学习进度，保留相机朝向以便原地对照。 */
    select(index) {
        if (!this.model.steps[index]) return;
        this.index = index;
        this.update();
        this.actions.refresh();
    }

    /** 将原图、模型生成的投影和说明区分别标明来源。 */
    paper() {
        const $ = this.$, model = this.model, entry = this.current();
        if (!entry || $('learn').hidden) return;
        const source = model.pages?.[(entry.page || 1)-1];
        $('expandPaper').hidden = !source;
        $('alignPaper').textContent = model.plan && entry.view === 'top' ? '从上面看' : '对照' + viewName(model, entry.view);
        if (!source) {
            $('paperHeading').textContent = '模型投影';
            $('pinHint').textContent = '当前显示成品的' + viewName(model, entry.view);
            lessonProjection($('paper'), model, entry.view);
            return;
        }
        $('paperHeading').textContent = (model.example ? '示例图纸' : '原图导读')
            + (model.pages.length > 1 ? ' · 第 ' + (entry.page || 1) + ' 张' : '');
        $('pinHint').textContent = entry.pin ? '点击图中编号，查看对应的橙色表面' : '点击下方步骤，对照原图和立体模型';
        if (this.image?.src !== source) {
            const image = this.image = new Image();
            $('paper').replaceChildren();
            image.onload = () => { if (this.image === image) this.paper(); };
            image.onerror = () => { if (this.image === image) $('pinHint').textContent = '原图载入失败，请查看独立图纸。'; };
            image.src = source;
        }
        if (this.image.naturalWidth) markedDrawing($('paper'), this.image, model, this.index, i => this.select(i));
    }

    /** 同步分步按钮、上一页、文字解释和最后一步的下一项任务。 */
    update() {
        const $ = this.$, index = this.index, step = this.current(), count = this.model.steps.length;
        $('prevStep').disabled = index === 0;
        $('nextStep').querySelector('span').textContent = index + 1 < count ? '下一步' :
            this.model.plan ? '看平立面' : '看三视图';
        $('lessonTitle').textContent = step.title;
        $('lessonText').textContent = step.text;
        $('stepCount').textContent = '第 ' + (index + 1) + ' / ' + count + ' 步';
        [...$('stepList').children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
        for (const button of document.querySelectorAll('[data-history]')) {
            button.setAttribute('aria-pressed', String(this.partial === (button.dataset.history === 'build')));
        }
        $('historyTools').hidden = count < 2;
        $('gesture').textContent = count > 1 ? '拖动旋转　滚轮缩放　轻点表面反查图纸' : '拖动旋转　滚轮缩放';
        this.paper();
    }
}
