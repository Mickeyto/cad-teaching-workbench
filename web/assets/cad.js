/** 跟画内容只由投影几何产生。不执行图纸文字中的命令。 */
import {add,sub,distance} from './space.js';
import {entities,shiftEntity,lineEntity,merged,exact,digit,ends,styleName,entityName} from './vector.js';
import {viewName} from './drawing.js';
import {viewKeys} from './exercises.js';
import {layerOf,dxfFile,zipFiles} from './cad-format.js';

export function centerLines(items){
    const groups=new Map();
    for(const item of items)if(item.type==='circle'){
        const key=exact(item.center);
        if(!groups.has(key)||groups.get(key).radius<item.radius)groups.set(key,item);
    }
    const lines=[];
    for(const c of groups.values()) {
        const r=c.radius*1.18;
        for(const delta of [[r,0],[0,r]])lines.push(lineEntity(sub(c.center,delta),add(c.center,delta),'center'));
    }
    return merged(lines);
}

/** 尽量从左下角开始，沿相邻轮廓连续作图；每一笔均独立结束，便于从阶段文件继续。 */
function ordered(items){
    const remaining=[...items],sorted=[];
    let tail=null;
    while(remaining.length){
        let n=0,nearest=Infinity,reverse=false;
        for(const [i,e] of remaining.entries()){
            const [a,b]=ends(e);
            const dist=p=>tail?distance(p,tail):p[0]+p[1];
            if(dist(a)<nearest){nearest=dist(a);n=i;reverse=false;}
            if(e.type==='line'&&dist(b)<nearest){nearest=dist(b);n=i;reverse=true;}
        }
        const [item]=remaining.splice(n,1);
        const e=reverse?{...item,a:item.b,b:item.a}:item;
        sorted.push(e);tail=ends(e).at(-1);
    }
    return sorted;
}

function move(label,input,point,draw=0,kind='key'){
    return {label,input,point,draw,kind};
}

export function commandMoves(e,prior) {
    const output=[],layer=layerOf(e);
    if(!prior||layerOf(prior)!==layer)
        output.push(move('点工具栏的图层下拉框，选 '+layer+'（'+styleName(e.style)+'）。',layer,null,0,'layer'));
    const where='在命令行输入，按回车。';
    if(e.type==='line'){
        output.push(move('启动直线。'+where,'_.LINE',null),move('指定第一个点。'+where,exact(e.a),e.a),
            move('指定下一点。'+where,exact(e.b),e.b,1),move('不再接下一段。留空，再按一次回车结束直线。','',e.b,1));
    }else if(e.type==='circle'){
        output.push(move('启动圆。'+where,'_.CIRCLE',null),move('输入圆心坐标，按回车。',exact(e.center),e.center),
            move('改用直径输入，按回车。','_D',e.center),
            move('输入直径，按回车。这里的数值已经是半径的两倍。',String(digit(2*e.radius)),ends(e)[0],1));
    }else{
        const [a,b]=ends(e);
        output.push(move('启动圆弧。'+where,'_.ARC',null),move('切换到先给圆心，按回车。','_C',null),
            move('输入圆心坐标，按回车。',exact(e.center),e.center),
            move('指定圆弧起点，按回车。',exact(a),a),move('选择包含角，按回车。','_A',a),
            move('输入逆时针转角，按回车结束。',String(digit(e.sweep)),b,1));
    }
    return output;
}

export function cadPlan(model,view,centers=true){
    const raw=entities(model,view);
    if(raw.length>3000)throw new Error('该视图超过 3000 个图元，请分区跟画。');
    const data=merged(raw);
    if(centers)data.push(...centerLines(data));
    const list=['visible','hidden','center'].flatMap(style=>ordered(data.filter(e=>e.style===style)));
    const moves=[],steps=[];
    for(const [i,item] of list.entries()){
        const positions=commandMoves(item,list[i-1]);
        steps.push({entity:item,index:i,first:moves.length,last:moves.length+positions.length-1,
            name:'第 '+(i+1)+' 笔 · '+styleName(item.style)+' · '+entityName(item)});
        positions.forEach((m,j)=>moves.push({...m,i,j}));
    }
    return {view,name:viewName(model,view),items:list,steps,moves};
}

export function checkInput(move,input){
    const a=input.trim().replaceAll('，',','),b=move.input;
    if(move.kind==='layer')return a.toUpperCase()===b;
    if(!b)return !a;
    if(/^[_A-Z]/.test(b)){
        const clean=s=>s.toUpperCase().replace(/^[_.]+/,'');
        return clean(a)===clean(b)||({LINE:'L',CIRCLE:'C',ARC:'A'})[clean(b)]===clean(a);
    }
    const x=a.split(','),y=b.split(',');
    return x.length===y.length&&x.every((v,i)=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())&&
        Math.abs(Number(v)-Number(y[i]))<=1e-5);
}

export function threeViews(model,plans) {
    const [x,y,z]=model.lo.map((v,i)=>(v+model.hi[i])/2);
    const [L,D,H]=model.hi.map((v,i)=>v-model.lo[i]);
    const gap=.24*Math.max(L,D,H);
    const locations={front:[-x,-z],top:[-x,-y+(model.third?1:-1)*(gap+(H+D)/2)],
        left:[y+gap+(L+D)/2,-z],right:[-y+gap+(L+D)/2,-z]};
    return plans.flatMap(plan=>plan.items.map(e=>shiftEntity(e,locations[plan.view])));
}

export function blankEntities(sheet){
    const w=sheet.width,L=sheet.length,pts=[[0,0],[L,0],[L,w],[0,w],[0,0]];
    const result=pts.slice(1).map((q,i)=>({...lineEntity(pts[i],q),layer:'OUTLINE'}));
    for(const b of sheet.bends){
        const x=b.station;
        result.push({...lineEntity([x,0],[x,w],'center'),layer:b.angle>0?'BEND_UP':'BEND_DOWN'});
        for(const a of [x-b.length/2,x+b.length/2])
            result.push({...lineEntity([a,0],[a,w],'hidden'),layer:'TANGENT'});
    }
    return result;
}

export function guideText(plan) {
    const lines=[plan.name+' · 跟画清单','打开本文件夹的 0000-start.dxf。保留 VISIBLE、HIDDEN 和 CENTER 图层。按毫米输入世界坐标系中的绝对坐标。',
        '切到模型空间。确认正俯视图、默认角度方向和世界坐标系，关闭动态输入。线型、颜色、线宽选随层（ByLayer）。按 Esc 结束已有命令。每行只做一个动作。',''];
    for(const step of plan.steps){
        lines.push(step.name);
        for(const m of plan.moves.slice(step.first,step.last+1))
            lines.push('  '+(m.kind==='layer'?'选择图层 '+m.input:(m.input||'留空')+'  ↵')+'    '+m.label);
        lines.push('  核对文件  '+String(step.index+1).padStart(4,'0')+'.dxf','');
    }
    return lines.join('\r\n');
}

export function cadArchive(model,view=null,centers=true) {
    const plans=(view?[view]:viewKeys(model)).map(v=>cadPlan(model,v,centers));
    const catalog={format:'cad-trace/1',name:model.name,units:'mm',projection:model.third?'third':'first',views:{}};
    function* emit(){
        for(const plan of plans){
            const prefix=plan.view+'/';
            yield [prefix+'0000-start.dxf',dxfFile([],plan.items)];
            yield [prefix+'instructions.txt','\uFEFF'+guideText(plan)];
            const stages=[];
            for(const [i,step] of plan.steps.entries()){
                const path=prefix+String(i+1).padStart(4,'0')+'.dxf';
                stages.push({file:path,step:step.name,entity:step.entity,commands:plan.moves.slice(step.first,step.last+1)});
                yield [path,dxfFile(plan.items.slice(0,i+1),plan.items)];
            }
            catalog.views[plan.view]=stages;
        }
        if(!view)yield ['three-views.dxf',dxfFile(threeViews(model,plans))];
        if(model.sheet)yield ['flat-pattern.dxf',dxfFile(blankEntities(model.sheet))];
        yield ['steps.json',JSON.stringify(catalog,null,2)];
    }
    return zipFiles(emit());
}
