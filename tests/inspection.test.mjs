import test from 'node:test';
import assert from 'node:assert/strict';
import {angles, dot, prepare, renderPixels, screen} from '../web/assets/scene.js';
import {plate, validate} from '../web/assets/profiles.js';
import {checkRow} from '../web/assets/inspection.js';
import {distance, includedAngle, planeBox, rad, slantedPlane, findCircle, measurePoint} from '../web/assets/space.js';

const model = prepare(plate('偏置开口', validate([
    [[0,0],[100,0],[100,80],[0,80]], [[30,30],[30,50],[70,50],[70,30]]
]), 100, 30, false));

test('任意切面对穿通板件保留内孔，正反法向得到相同截面积', () => {
    for(const reverse of [true,false]) {
        const cut=slantedPlane(model,0,70,0.5,reverse);
        const poly=planeBox(model,cut);
        assert.equal(poly.length,4);
        poly.forEach(p=>assert.ok(Math.abs(dot(p,cut.normal)-cut.at)<1e-8));
        const frame=renderPixels(model,cut.orbit,501,501,{cut,mode:'slice'});
        const area=frame.ids.filter(x=>x<0).length / frame.cam.scale**2;
        assert.equal(frame.ids[250*501+250],0);
        assert.ok(Math.abs(area/(7200/Math.sin(70*rad))-1)<0.012, String(area));
    }
});

test('透明模式显示背层且不改变选点深度，吸附可见顶点', () => {
    const a=renderPixels(model,angles.iso,320,240), b=renderPixels(model,angles.iso,320,240,{opacity:0.24});
    assert.deepEqual(a.depth,b.depth);
    assert.notDeepEqual(a.pixels,b.pixels);
    const pos=[50,-40,30], [x,y]=screen(model,a.cam,pos);
    assert.deepEqual(measurePoint(model,a,x/320,y/240,'vertex').p,pos);
});

test('直径命中圆环并区分同心孔，角顶点重合时不给出读数', () => {
    assert.equal(includedAngle([1,0,0],[0,0,0],[0,1,0]),90);
    assert.equal(includedAngle([1,0,0],[1,0,0],[0,1,0]),null);
    assert.equal(distance([0,0,4],[0,3,0]),5);
    const part={...model,circles:[6,14].map(radius=>({center:[0,0,30],axis:[0,0,1],radius}))};
    const frame=renderPixels(part,angles.top,400,400);
    for(const r of [6,14]) {
        const [x,y]=screen(part,frame.cam,[r,0,30]);
        assert.equal(findCircle(part,frame,x/400,y/400).radius,r);
        assert.deepEqual(measurePoint(part,frame,x/400,y/400,'center').p,[0,0,30]);
    }
});

test('复核标记保留来源与尺寸链约束', () => {
    const row={actual:92,tolerance:0.01,chain:[14,64,14],source:'marked'};
    assert.equal(checkRow(row,92.01),'ok');
    assert.equal(checkRow(row,29),'conflict');
    assert.equal(checkRow({...row,source:'assumed'},92),'review');
    assert.equal(checkRow({...row,chain:[14,64,10]},92),'conflict');
});
