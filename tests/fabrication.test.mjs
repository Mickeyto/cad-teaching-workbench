import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foldedModel,separate} from '../web/assets/fabrication.js';
import {prepare,stageBody} from '../web/assets/scene.js';
import {distance} from '../web/assets/space.js';

const sheet={width:54,thickness:2,k:.4,straights:[25,64,25],bends:[90,90].map(angle=>({angle,length:2.4*Math.PI,radius:4}))};

test('逐道弯曲保持板宽、厚度和中性层弯曲长度；终态吻合精确实体',()=>{
    for(const t of [0,.05,.25,.5,.68,.92,1]){
        const m=foldedModel(sheet,t),v=m.vertices;
        assert.equal(m.faces.length,m.tags.length);
        const edges=new Map();
        for(const f of m.faces)for(let i=0;i<3;i++){
            const key=[f[i],f[(i+1)%3]].sort().join('-');
            edges.set(key,(edges.get(key)||0)+1);
        }
        assert.ok([...edges.values()].every(x=>x===2));
        for(let i=0;i<v.length;i+=4){
            assert.ok(Math.abs(distance(v[i],v[i+1])-54)<1e-7);
            assert.ok(Math.abs(distance(v[i],v[i+3])-2)<1e-7);
        }
        assert.equal(m.states[0],Math.min(t*2,1)*90);
        assert.ok(Math.abs(m.states[1]-Math.max(t*2-1,0)*90)<1e-8);
    }
    assert.deepEqual(foldedModel(sheet,1).size.map(Math.round),[31,54,76]);
    assert.ok(Math.abs(foldedModel(sheet,0).size[0]-(114+4.8*Math.PI))<1e-6);
    const reverse={...sheet,bends:[sheet.bends[0],{...sheet.bends[1],angle:-90}]};
    assert.deepEqual(foldedModel(reverse,1).size.map(Math.round),[60,54,76]);
});

test('装配按部件刚体平移，隐藏零件后重新索引面，返回时不影响原图',()=>{
    const model=prepare({vertices:[[0,0,0],[1,0,0],[0,1,0],[0,0,2],[1,0,2],[0,1,2]],faces:[[0,1,2],[3,4,5]],
        tags:[0,1],lo:[0,0,0],hi:[1,1,2],components:[{verticesUntil:3,facesUntil:1,explode:[0,0,0]},
        {verticesUntil:6,facesUntil:2,explode:[6,0,7]}],steps:[{assemblyCount:1},{assemblyCount:2}]});
    const part=separate(model,1,[0]);
    assert.deepEqual(part.faces,[[0,1,2]]);
    assert.deepEqual(part.vertices[0],[6,0,9]);
    assert.deepEqual(part.tags,[1]);
    assert.deepEqual(separate(model,0).vertices,model.vertices);
    assert.equal(stageBody(model,0).faces.length,1);
    assert.equal(stageBody(model,1),model);
});
