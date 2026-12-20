import {test} from 'node:test';
import assert from 'node:assert/strict';
import {plate,validate} from '../web/assets/profiles.js';
import {prepare} from '../web/assets/scene.js';
import {questionBank,makePaper,omissions,ledger,sectionSample,compareSections,cutTargets} from '../web/assets/exercises.js';
import {gradeDrawing,makeCurve,lineEntity,drawFromPoints,merged,entities} from '../web/assets/vector.js';

const model=prepare(plate('习题',validate([[[0,0],[80,0],[80,50],[0,50]],[[30,14],[30,36],[50,36],[50,14]]]),80,14,false));
const e=lineEntity([0,0],[12,0]);
const circle=makeCurve([15,16],5);
test('补图保留实虚线，方向相反及直线分段等价，额外重复线会扣分',()=>{
    const answer=[e,circle];
    const right=[lineEntity(e.b,[4,0]),lineEntity([4,0],e.a),circle];
    assert.equal(gradeDrawing(answer,right).points,100);
    assert.equal(gradeDrawing(answer,[...right,e]).passed,false);
    const retry=[{...e,style:'hidden'},{...circle,radius:5.6}];
    assert.deepEqual(gradeDrawing(answer,retry).rows.map(r=>r.status),['style','radius']);
    assert.equal(gradeDrawing([e],[{...e,b:[12.09,0]}],.1).passed,true);
    assert.equal(gradeDrawing([e],[{...e,b:[12.11,0]}],.1).passed,false);
    assert.deepEqual(gradeDrawing([circle],[e]).rows.map(r=>r.status),['missing','extra']);
    assert.equal(merged([e,lineEntity([12,0],[20,0],'hidden')]).length,2);
});

test('圆心起点终点确定逆时针圆弧，不把另一侧弧判成相同',()=>{
    const points=[[0,0],[0,-1],[1,0]];
    const arc=drawFromPoints('arc','visible',points);
    assert.equal(arc.sweep,90);
    assert.equal(gradeDrawing([arc],[makeCurve([0,0],1,-90,90)]).passed,true);
    assert.equal(gradeDrawing([arc],[makeCurve([0,0],1,0,270)]).passed,false);
    assert.throws(()=>drawFromPoints('line','visible',[[1,1],[1,1]]),/重合/);
});

test('不同剖切位置的同形断面允许通过，孔壁以外的截面不通过',()=>{
    const a=sectionSample(model,0,.45),b=sectionSample(model,0,.55),c=sectionSample(model,0,.1);
    assert.equal(compareSections(a,b).passed,true);
    assert.equal(compareSections(a,c).passed,false);
    assert.ok(compareSections(a,c).extra>0);
    assert.ok(cutTargets(model).length>=9);
});

test('同一组题目可重现，选项唯一，补图不会删掉其他线条',()=>{
    const bank=questionBank(model),paper=makePaper(bank,2,8,1331);
    assert.equal(paper.length,8);
    assert.deepEqual(paper,makePaper(bank,2,8,1331));
    for(const q of paper) {
        assert.ok(q.options.includes(q.answer));
        assert.equal(q.options.length,new Set(q.options).size);
    }
    for(const level of ['easy','medium','hard']){
        const task=omissions(model,'top',level,17);
        assert.equal(gradeDrawing(entities(model,'top'),[...task.given,...task.missing]).passed,true);
    }
});

test('错题按模型隔离，禁用存储时本轮能订正且可清除',()=>{
    const book=ledger(model);
    book.record('paper','01','总长',false);
    assert.equal(book.local,false);
    assert.equal(ledger(model).entries()[0].solved,false);
    assert.equal(ledger({...model,name:'另一件'}).entries().length,0);
    book.record('paper','01','总长',true);
    assert.equal(book.entries()[0].wrong,1);
    assert.equal(book.entries()[0].solved,true);
    book.clear();
    assert.equal(book.entries().length,0);
});
