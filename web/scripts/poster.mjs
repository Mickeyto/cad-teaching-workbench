/** 用课件本身的深度缓冲生成两张工程视口，交给生成器排成静态预览。 */
import {readFileSync} from 'node:fs';
import {prepare, renderPixels} from '../assets/scene.js';
import {cutInfo} from '../assets/drawing.js';

const {model, width, height, axis, station} = JSON.parse(readFileSync(0, 'utf8'));
prepare(model);
const cut = cutInfo(model, axis, (station - model.lo[axis]) / model.size[axis]);
const orbit = axis === 0 && !model.third ? [-0.88, 0.45] : model.plan ? [0.51, 0.79] : [0.64, 0.51];
for (const section of [null, cut]) {
    const frame = renderPixels(model, orbit, width, height, {cut:section, ratio:2, zoom:0.90});
    process.stdout.write(Buffer.from(frame.pixels));
}
