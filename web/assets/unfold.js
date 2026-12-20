import {camera, renderPixels, screen} from './scene.js';
import {names, projectPoint, viewShape} from './drawing.js';

/** 第一角投影。正面固定，侧面绕右轴外翻，水平面绕下轴向下转，三块板共用同一模型中心。 */
export function projectionPlanes(model, angle) {
    const [x, y, z] = model.center;
    const margin = Math.max(...model.size) * 0.20;
    const [a, b, c] = model.size.map(v => v / 2 + margin);
    const co = Math.cos(angle), si = Math.sin(angle);
    return [
        {view: 'front', u: a, v: c, map: (s, t) => [x + s, y + b, z + t]},
        {view: 'left', u: b, v: c, map: (s, t) => [x + a + (b + s) * si, y + b - (b + s) * co, z + t]},
        {view: 'top', u: a, v: b, map: (s, t) => [x + s, y + b - (b - t) * co, z - c - (b - t) * si]},
    ];
}

/** 默认选择一个朝向观察者的真实顶点，也可以沿用学生在模型上点选的点。 */
function nearCorner(model) {
    /** 沿当前轴测观察方向寻找最靠前的支承点。 */
    const distance = p => -0.58 * p[0] - 0.67 * p[1] + 0.48 * p[2];
    return model.vertices.reduce((p, q) => distance(p) > distance(q) ? p : q);
}

/** 在一个可逆的操作中同步转动投影面和相机。实体、投影和投影线都用毫米坐标计算。 */
export class FoldDemo {
    /** 把进度条、播放控制和关闭事件约束在当前对话框内。 */
    constructor($, reduced) {
        this.$ = $;
        this.dialog = $('projectionLab');
        this.reduced = reduced;
        this.range = $('foldAngle');
        this.play = $('playFold');
        this.dialog.addEventListener('close', () => this.stop());
        this.play.onclick = () => this.toggle();
        this.range.oninput = () => {
            this.stop();
            this.draw(true);
            clearTimeout(this.debounce);
            this.debounce = setTimeout(() => this.draw(), 120);
        };
        $('showObject').onchange = () => this.draw();
        $('resetFold').onclick = () => {
            this.stop();
            this.range.value = '0';
            $('showObject').checked = true;
            this.draw();
        };
        new ResizeObserver(() => this.draw()).observe($('boards'));
    }

    /** 只在打开时建立投影线稿，动画中仅更新三块板的坐标变换。 */
    open(model, point, hidden) {
        const $ = this.$;
        this.model = model;
        this.point = point || nearCorner(model);
        this.range.value = '0';
        $('showObject').checked = true;
        $('foldPaper').innerHTML = projectionPlanes(model, 0).map(({u, v, view}) =>
            '<g class="plane plane-' + view + '"><rect x="' + (-u) + '" y="' + (-v) +
            '" width="' + 2*u + '" height="' + 2*v + '"/>' +
            viewShape(model, view, 0, 0, 1, hidden) + '</g>').join('');
        this.dialog.showModal();
        this.draw();
    }

    /** 暂停后回到清晰的静止帧，关闭对话框后释放动画定时器。 */
    stop() {
        cancelAnimationFrame(this.request);
        clearTimeout(this.debounce);
        this.request = null;
    }

    /** 从当前角度向展开或合拢方向连续转动，减少动态效果时直接到达终点。 */
    toggle() {
        if (this.request) {
            this.stop();
            this.draw();
            return;
        }
        const start = +this.range.value, end = start >= 90 ? 0 : 90;
        const duration = Math.max(400, Math.abs(end - start) * 34);
        const time = performance.now();
        /** 依据实际经过时间平滑推进角度，避免帧率影响时长。 */
        const step = t => {
            const f = this.reduced.matches ? 1 : Math.min(1, Math.max(0, (t - time) / duration));
            this.range.value = Math.round(start + (end - start) * f * f * (3 - 2 * f));
            this.request = f < 1 ? requestAnimationFrame(step) : null;
            this.draw(f < 1);
        };
        this.request = requestAnimationFrame(step);
    }

    /** 用相机投影平面原点和两个单位方向，在 SVG 上准确复现空间姿态。 */
    draw(fast = false) {
        if (!this.dialog.open) return;
        const $ = this.$, model = this.model;
        const area = $('boards'), width = area.clientWidth, height = area.clientHeight;
        if (!width || !height) return;
        const angle = +this.range.value, f = angle / 90;
        const planes = projectionPlanes(model, f * Math.PI / 2);
        const fit = planes.flatMap(({u, v, map}) => [map(-u, -v), map(u, -v), map(u, v), map(-u, v)]);
        const orbit = [-0.72 * (1 - f), 0.54 * (1 - f)];
        const ratio = Math.min(fast ? 0.78 : 2, Math.sqrt((fast ? 260000 : 1800000) / (width * height)));
        const w = Math.round(width * ratio), h = Math.round(height * ratio);
        const body = $('foldBody'), show = $('showObject').checked;
        const opacity = show ? Math.max(0, Math.min(0.94, 1.08 - 2.1 * f)) : 0;
        let cam;
        if (opacity > 0) {
            const frame = renderPixels(model, orbit, w, h, {fit, zoom: 0.90, ratio});
            cam = frame.cam;
            if (body.width !== w || body.height !== h) {
                body.width = w;
                body.height = h;
            }
            body.getContext('2d').putImageData(new ImageData(frame.pixels, w, h), 0, 0);
        } else cam = camera(model, orbit, w, h, 0.90, fit);
        body.style.opacity = opacity;
        /** 以用户可见的 CSS 像素定位辅助标记。 */
        const xy = p => screen(model, cam, p).slice(0, 2).map((q, i) => q * (i ? height / h : width / w));
        const origin = xy(this.point);
        let labels = '', lines = '', dots = '';
        const pins = [];
        planes.forEach(({u, v, view, map}, i) => {
            const [ox, oy] = xy(map(0, 0)), [ax, ay] = xy(map(1, 0)), [bx, by] = xy(map(0, -1));
            $('foldPaper').children[i].setAttribute('transform',
                'matrix(' + [ax - ox, ay - oy, bx - ox, by - oy, ox, oy].join(' ') + ')');
            const [x, y] = xy(map(...projectPoint(model, view, this.point)));
            // 俯视图文字放在靠近学生的前沿，避免未展开时压在模型中间。
            const labelEdge = (view === 'top' ? -1 : 1) * (v - Math.max(...model.size) * 0.10);
            const [tx, ty] = xy(map(0, labelEdge));
            labels += '<text x="' + tx + '" y="' + ty + '">' + names[view] + '</text>';
            if (f < 0.78) lines += '<path opacity="' + Math.min(1, (0.78 - f) * 3) + '" d="M' + origin + 'L' + [x,y] + '"/>';
            pins.push([x, y]);
            dots += '<circle cx="' + x + '" cy="' + y + '" r="4"/>';
        });
        if (f > 0.77) {
            const [a, b, c] = pins;
            lines += '<path opacity="' + (f - 0.77) / 0.23 + '" d="M' + a + 'L' + b + 'V' + c[1] + 'L' + c + 'Z"/>';
        }
        if (opacity > 0) dots += '<circle cx="' + origin[0] + '" cy="' + origin[1] + '" r="5" opacity="' + opacity + '"/>';
        $('foldRays').innerHTML = lines + dots + labels;
        $('degrees').value = angle + '°';
        $('foldAngle').setAttribute('aria-valuetext', '展开 ' + angle + ' 度');
        this.play.textContent = this.request ? '暂停' : f === 1 ? '合拢' : f ? '继续展开' : '播放展开';
        $('foldTip').textContent = f === 0 ? '橙点是同一点的三个投影。取消勾选“显示立体模型”，看看被挡住的线。'
            : f === 1 ? '主视图与俯视图长对正，左视图与主视图高平齐。右下方两条橙线传递同一个宽度。'
            : '主视图留在原位，左视图向右转，俯视图向下转。试着拖动滑块再合拢。';
    }
}
