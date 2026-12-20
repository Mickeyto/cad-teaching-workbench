import {basis, dot, screen, pick} from './scene.js';

export const rad = Math.PI / 180;
export const add = (p, q) => p.map((v, i) => v + q[i]);
export const sub = (p, q) => p.map((v, i) => v - q[i]);
export const mul = (p, scalar) => p.map(v => v * scalar);
export const length = p => Math.hypot(...p);
export const distance = (a, b) => length(sub(a, b));
export const unit = p => mul(p, 1 / (length(p) || 1));
export const cross = ([a,b,c], [x,y,z]) => [b*z-c*y, c*x-a*z, a*y-b*x];
export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function includedAngle(a, vertex, b) {
    const u = sub(a, vertex), v = sub(b, vertex);
    if (length(u) * length(v) < 1e-10) return null;
    return Math.atan2(length(cross(u,v)), dot(u,v)) / rad;
}

/** 方位角从前方向右转。用全部顶点的投影限制滑块范围，避免切到空包围盒。 */
export function slantedPlane(model, azimuth, elevation, fraction, reverse = false) {
    const orbit = [azimuth * rad, elevation * rad];
    const normal = basis(orbit)[2], offset = dot(normal, model.center);
    let lo = Infinity, hi = -Infinity;
    for (const v of model.vertices) {
        const t = dot(v, normal) - offset;
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
    }
    const at = lo + (hi - lo) * fraction;
    return {normal, at: offset + at, relative: at, range:[lo,hi], sign: reverse ? -1 : 1,
        orbit: reverse ? [orbit[0] + Math.PI, -orbit[1]] : orbit};
}

export function corners(model) {
    return Array.from({length:8}, (_, i) => model.lo.map((v,k) => i & (1<<k) ? model.hi[k] : v));
}

export function frameEdges() {
    return Array.from({length:8}, (_,i) => [1,2,4].filter(k => !(i&k)).map(k => [i,i+k])).flat();
}

/** 交多边形按切面自身的右、上轴排序，穿过棱和顶点时合并重复交点。 */
export function planeBox(model, cut) {
    const pts = corners(model), poly = [], [u,v] = basis(cut.orbit);
    for (const [i,j] of frameEdges()) {
        const a = pts[i], b = pts[j], d = sub(b,a);
        const denom = dot(d, cut.normal);
        if (Math.abs(denom) < 1e-9) continue;
        const t = (cut.at-dot(a,cut.normal))/denom;
        if (t < -1e-7 || t > 1+1e-7) continue;
        const p = add(a,mul(d,t));
        if (!poly.some(q => distance(p,q) < 1e-6)) poly.push(p);
    }
    if (!poly.length) return poly;
    const middle = mul(poly.reduce(add), 1/poly.length);
    const angle = p => Math.atan2(dot(v,sub(p,middle)),dot(u,sub(p,middle)));
    return poly.sort((a,b) => angle(a)-angle(b));
}

export function circlePoint({center,axis,radius}, t) {
    const u = unit(cross(axis, Math.abs(axis[0])<0.9 ? [1,0,0] : [0,1,0]));
    const v = cross(axis,u);
    return add(center, add(mul(u,radius*Math.cos(t)), mul(v,radius*Math.sin(t))));
}

export function findCircle(model, frame, x, y) {
    const px=x*frame.w, py=y*frame.h;
    let best, nearest = Infinity;
    for (const circle of model.circles || []) {
        const [a,b,z] = screen(model,frame.cam,circle.center);
        if (Math.hypot(px-a, py-b) > circle.radius*frame.cam.scale + 20*frame.ratio) continue;
        // 比较屏幕上的椭圆边界，避免同心孔只命中最大圆。
        let dist = Math.hypot(px-a,py-b)+5*frame.ratio;
        for (let i=0;i<96;i++) {
            const [u,v] = screen(model,frame.cam,circlePoint(circle,i*Math.PI/48));
            dist = Math.min(dist, Math.hypot(px-u,py-v));
        }
        if (dist <= 15*frame.ratio && (dist < nearest - 0.15 || (dist <= nearest+0.15 && z > best?.z))) {
            nearest = dist;
            best = {z, circle};
        }
    }
    return best?.circle;
}

/** 从屏幕点附近选可见顶点。若附近没有顶点，则返回面上的近似交点。 */
export function measurePoint(model, frame, x, y, snap) {
    if (snap === 'center') {
        const rim = findCircle(model,frame,x,y);
        return rim && {p:rim.center, kind:'圆心'};
    }
    if (snap === 'vertex') {
        let best, nearest = 13*frame.ratio;
        for (let i=0; i<frame.cam.coords.length; i++) {
            const [a,b,z] = frame.cam.coords[i];
            const d = Math.hypot(x*frame.w-a,y*frame.h-b);
            if (d > nearest || z < (best?.z ?? -Infinity) && Math.abs(nearest-d)<0.1) continue;
            const ix = Math.round(a), iy = Math.round(b);
            if (ix<0 || iy<0 || ix>=frame.w || iy>=frame.h) continue;
            if (frame.depth[iy*frame.w+ix] > z+1.5) continue;
            nearest = d;
            best={p:model.vertices[i],kind:'网格顶点',z};
        }
        if (best) return best;
    }
    const p = pick(model,frame,x,y);
    return p && {p,kind:'表面估读'};
}
