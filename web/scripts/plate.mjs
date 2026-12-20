/** 让本地 CAD 命令和浏览器复用轮廓校验、单位换算及拉伸规则。 */
import {readFileSync} from 'node:fs';
import {dxf, extent, plate, trace} from '../assets/profiles.js';

try {
    const options = JSON.parse(process.argv[2]);
    const data = readFileSync(0);
    let rings, width = options.length;
    if (options.width) {
        rings = trace({...options, data}, options.threshold, options.filled);
    } else {
        const {loops, factor} = dxf(data.toString('utf8'));
        const [x0, x1] = extent(loops[0], 0);
        if (!width && factor) width = (x1 - x0) * factor;
        rings = loops;
    }
    if (!width) throw Error('请用 --length 指明零件的 X 向实际总长（毫米）。');
    const model = plate(options.name, rings, width, options.thickness, !!options.width);
    process.stdout.write(JSON.stringify(model.spec));
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
}
