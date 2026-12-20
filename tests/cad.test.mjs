import test from 'node:test';
import assert from 'node:assert/strict';
import {cadPlan,checkInput,commandMoves,threeViews,blankEntities} from '../web/assets/cad.js';
import {dxfFile} from '../web/assets/cad-format.js';
import {lineEntity,makeCurve} from '../web/assets/vector.js';

test('空白模板与阶段绘图都写出完整符号表及 AutoCAD 注册应用',()=>{
    for(const list of [[],[lineEntity([0,1],[5,1])]]){
        const text=dxfFile(list);
        const tables=[...text.matchAll(/0\r\nTABLE\r\n2\r\n([A-Z_]+)\r\n/g)].map(m=>m[1]);
        assert.deepEqual(tables,['VPORT','LTYPE','LAYER','STYLE','VIEW','UCS','APPID','DIMSTYLE','BLOCK_RECORD']);
        assert.match(text,/AcDbRegAppTableRecord\r\n2\r\nACAD\r\n70\r\n0/);
        assert.ok(text.includes('$CELTYPE\r\n6\r\nBYLAYER\r\n9\r\n$CECOLOR\r\n62\r\n256\r\n9\r\n$CELWEIGHT\r\n370\r\n-1'));
        const rows=text.split('\r\n');
        const ids=rows.filter((_,i)=>i%2===1&&['5','105'].includes(rows[i-1]));
        assert.ok(ids.length>20);
        assert.equal(ids.length,new Set(ids).size);
        assert.match(text,/ACAD_PLOTSTYLENAME\r\n350\r\n12/);
        assert.match(text,/ACDBPLACEHOLDER\r\n5\r\n13/);
        const styles=rows.filter((_,i)=>i%2===1&&rows[i-1]==='390');
        assert.equal(styles.length,text.split('AcDbLayerTableRecord\r\n').length-1);
        assert.ok(styles.every(id=>id==='13'));
    }
});

test('每一笔明确切换图层、绝对坐标及结束回车，命令练习不接受含糊输入',()=>{
    const e=lineEntity([-20,1],[23,8]),moves=commandMoves(e);
    assert.deepEqual(moves.map(m=>m.input),['VISIBLE','_.LINE','-20,1','23,8','']);
    assert.equal(checkInput(moves[1],'L'),true);
    assert.equal(checkInput(moves[2],'-20.000，1'),true);
    assert.equal(checkInput(moves[2],'@-20,1'),false);
    assert.equal(checkInput(moves[4],'0'),false);
    assert.equal(checkInput(moves[4],''),true);
    assert.equal(commandMoves({...e,style:'hidden'},e)[0].input,'HIDDEN');
    assert.equal(commandMoves(e,e)[0].input,'_.LINE');
});
test('完整圆以直径输入，圆弧按圆心、起点与逆时针角度',()=>{
    assert.deepEqual(commandMoves(makeCurve([11,16],3)).map(m=>m.input),['VISIBLE','_.CIRCLE','11,16','_D','6']);
    assert.deepEqual(commandMoves(makeCurve([5,2],2,270,117)).map(m=>m.input),['VISIBLE','_.ARC','_C','5,2','5,0','_A','117']);
    assert.match(dxfFile([makeCurve([5,2],2,270,117)]),/50\r\n270\r\n51\r\n27/);
});
test('三视图合并后保持长对正、高平齐和投影法差异',()=>{
    for(const third of [false,true]){
        const view=third?'right':'left';
        const model={lo:[2,10,30],hi:[12,20,35],third,views:{
            front:{visible:[[[2,30],[12,30]]],hidden:[]},top:{visible:[[[2,10],[12,10]]],hidden:[]},
            [view]:{visible:[[[third?10:-20,30],[third?20:-10,30]]],hidden:[]}
        }};
        const [f,t,s]=threeViews(model,Object.keys(model.views).map(v=>cadPlan(model,v)));
        assert.equal(f.a[0],t.a[0]);
        assert.equal(f.a[1],s.a[1]);
        assert.equal(t.a[1]>f.a[1],third);
        assert.ok(s.a[0]>f.b[0]);
    }
});
test('展开图包含外轮廓、折弯中线和切线',()=>{
    const items=blankEntities({length:50,width:10,bends:[{angle:-90,station:24,length:6}]});
    assert.deepEqual(items.map(i=>i.layer),['OUTLINE','OUTLINE','OUTLINE','OUTLINE','BEND_DOWN','TANGENT','TANGENT']);
});
