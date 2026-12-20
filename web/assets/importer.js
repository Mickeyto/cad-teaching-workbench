import {dxf, extent, plate, trace} from './profiles.js';
import {mm} from './drawing.js';

/** 在预览框内居中绘制原始轮廓或待拉伸的材料区域，孔环按奇偶规则留白。 */
function preview(canvas, rings, solid) {
    const ctx = canvas.getContext('2d');
    canvas.width = 480;
    canvas.height = 340;
    const [x0, x1] = extent(rings[0], 0), [y0, y1] = extent(rings[0], 1);
    const scale = Math.min(440 / (x1 - x0), 300 / (y1 - y0));
    ctx.translate(240, 170);
    ctx.scale(scale, -scale);
    ctx.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    ctx.beginPath();
    for (const ring of rings) {
        ctx.moveTo(...ring[0]);
        for (const p of ring.slice(1)) ctx.lineTo(...p);
        ctx.closePath();
    }
    if (solid) {
        ctx.fillStyle = '#8fb5ea';
        ctx.fill('evenodd');
    }
    ctx.strokeStyle = '#163562';
    ctx.lineWidth = 2.5 / scale;
    ctx.stroke();
}

/** 生成与文件导入走同一条路径的毫米制示例轮廓。 */
function sample() {
    const lines = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC',
        0, 'SECTION', 2, 'ENTITIES', 0, 'LWPOLYLINE', 90, 8, 70, 1];
    for (const [x, y] of [[0, 0], [100, 0], [100, 60], [65, 60], [65, 36], [35, 36], [35, 60], [0, 60]]) {
        lines.push(10, x, 20, y);
    }
    for (const x of [17, 83]) lines.push(0, 'CIRCLE', 10, x, 20, 30, 40, 8);
    return new File([[...lines, 0, 'ENDSEC', 0, 'EOF'].join('\n')], '双孔槽板.dxf');
}

/** 只有通过预览核对和尺寸检查后才替换当前零件。 */
export function attachImporter($, onCreate) {
    let image, loops, factor, file, version = 0;
    const dialog = $('importer'), raw = $('raw'), shape = $('shape');
    /** 对原图重新取轮廓，失败时清空上一轮的结果。 */
    function redraw() {
        $('error').textContent = '';
        $('summary').textContent = '';
        loops = null;
        $('make').disabled = true;
        shape.width = shape.width;
        try {
            if (image) {
                loops = trace(image, +$('threshold').value, $('filled').value === 'yes');
            } else {
                const parsed = dxf(file.text);
                loops = parsed.loops;
                factor = parsed.factor;
                preview(raw, loops, false);
            }
            preview(shape, loops, true);
            const [lo, hi] = extent(loops[0], 0);
            if (factor) $('width').value = mm((hi - lo) * factor);
            const info = image ? '像素描边为估算，请按已知总长定标。' : factor ? '已换算为毫米，请核对总长。' : '图纸单位未知，请填写实际总长。';
            $('summary').textContent = '右侧蓝色为材料，含 ' + (loops.length - 1) + ' 个通孔。' + info;
            $('make').disabled = false;
        } catch (err) {
            $('error').textContent = err.message;
        }
    }
    /** 文件读入后生成白底预览。新选择优先，避免旧解码结果覆盖。 */
    async function load(input) {
        if (!input) return;
        const id = ++version;
        $('error').textContent = '';
        $('make').disabled = true;
        $('importOptions').hidden = true;
        $('drop').hidden = false;
        $('width').value = $('thickness').value = '';
        image = factor = loops = null;
        raw.width = raw.width;
        $('filled').value = 'no';
        $('threshold').value = $('threshold').defaultValue;
        try {
            if (input.size > 16 * 1024 * 1024) throw Error('请选择不超过 16 MB 的轮廓文件。');
            const isDXF = /\.dxf$/i.test(input.name);
            if (isDXF) {
                const text = await input.text();
                if (version !== id) return;
                file = {name: input.name, text};
            } else {
                if (!/\.(png|webp|jpe?g)$/i.test(input.name)) throw Error('直接拉伸支持 PNG、JPG、WebP 或 DXF，复杂图纸请在对话中上传。');
                const img = await createImageBitmap(input);
                if (version !== id) {
                    img.close();
                    return;
                }
                const s = Math.min(1, 1152 / Math.max(img.width, img.height));
                raw.width = Math.max(1, Math.round(img.width * s));
                raw.height = Math.max(1, Math.round(img.height * s));
                const ctx = raw.getContext('2d', {willReadFrequently: true});
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, raw.width, raw.height);
                ctx.drawImage(img, 0, 0, raw.width, raw.height);
                img.close();
                image = ctx.getImageData(0, 0, raw.width, raw.height);
                file = {name: input.name};
            }
            $('drop').hidden = true;
            $('filename').textContent = input.name;
            $('importOptions').hidden = false;
            $('rasterControls').hidden = isDXF;
            redraw();
        } catch (err) {
            if (id === version) $('error').textContent = err.message;
        }
    }
    $('threshold').oninput = $('filled').onchange = redraw;
    $('uploadBtn').onclick = () => dialog.showModal();
    $('choose').onclick = $('replace').onclick = () => $('file').click();
    $('sample').onclick = () => load(sample());
    $('file').onchange = e => {
        load(e.target.files[0]);
        e.target.value = '';
    };
    document.addEventListener('dragover', e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        $('drop').classList.add('over');
    });
    document.addEventListener('dragleave', () => $('drop').classList.remove('over'));
    document.addEventListener('drop', e => {
        e.preventDefault();
        $('drop').classList.remove('over');
        if ($('info').open) return;
        if (!dialog.open) dialog.showModal();
        load(e.dataTransfer.files[0]);
    });
    $('make').onclick = () => {
        if (!loops) return;
        try {
            const part = plate(file.name.replace(/\.[^.]+$/, ''), loops, +$('width').value, +$('thickness').value, !!image);
            part.pages = [raw.toDataURL()];
            onCreate(part);
            dialog.close();
        } catch (err) {
            $('error').textContent = err.message;
        }
    };
}
