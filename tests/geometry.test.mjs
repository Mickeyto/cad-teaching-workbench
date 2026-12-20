import test from 'node:test';
import assert from 'node:assert/strict';
import {distance, sub, rad} from '../web/assets/space.js';
import {dot} from '../web/assets/scene.js';
import {descriptive, obliqueEllipse, cylinderIntersections, inverseSolutions, projectionsOf, voxelBody} from '../web/assets/geometry.js';

const near=(v,target)=>assert.ok(Math.abs(v-target)<1e-6,v+' ≠ '+target);
test('旋转保持线段实长，辅助面与正面终态一致，法向垂直于面内两线',()=>{
    const a=[3,2,18],b=[18,40,7],c=[21,15,20],s=descriptive(a,b,c);
    near(s.rotated[1],a[1]);
    near(s.trueLength,distance(...s.auxiliary));
    for(let i=0;i<=10;i++)near(distance(a,s.end(i/10)),s.trueLength);
    near(dot(s.plane,sub(b,a)),0);
    near(dot(s.plane,sub(c,a)),0);
    assert.equal(descriptive(a,b,b).plane,null);
});

test('椭圆采样同时满足柱面与截平面，越出端面停止外推',()=>{
    for (const tilt of [0,24,55]){
        const e=obliqueEllipse(26,tilt,106,-14);
        for(const [x,y,z] of e.points){
            near(x*x+y*y,26**2);
            near(z,x*Math.tan(tilt*rad)-14);
        }
        near(distance(e.point(0),e.point(Math.PI)),e.major);
        near(distance(e.point(Math.PI/2),e.point(-Math.PI/2)),e.minor);
    }
    assert.throws(()=>obliqueEllipse(26,70,106),/端面/);
});

test('正交、等径、偏心、内切与外切柱面都按实际交集求点',()=>{
    for(const [R,r,d] of [[26,19,0],[26,26,0],[26,20,6],[26,11,18],[26,20,45]]){
        const data=cylinderIntersections(R,r,d);
        assert.equal(data.branches.length,4);
        for(const [x,y,z] of data.branches.flat()){
            near(x*x+y*y,R*R);near((y-d)**2+z*z,r*r);
        }
    }
    assert.deepEqual(cylinderIntersections(26,19,45).tangent,[0,26,0]);
    assert.deepEqual(cylinderIntersections(26,19,46).branches,[]);
});

test('反求枚举只保留满足指定视图的立体，消去共面内壁',()=>{
    const target=projectionsOf([[3,2,0],[1,1,2]]);
    const a=inverseSolutions(target),b=inverseSolutions(target,true);
    assert.ok(a.length>b.length&&b.length>1);
    for(const grid of b)assert.deepEqual(projectionsOf(grid),target);
    assert.equal(voxelBody([[2,1]]).faces.length,28);
    assert.equal(voxelBody([[0]]),null);
});
