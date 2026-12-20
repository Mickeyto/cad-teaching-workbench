import {angles, renderPixels} from './scene.js';
import {viewName,mm,cutInfo,viewAxes} from './drawing.js';
import {entities,merged} from './vector.js';

export const viewKeys=model=>['front','top',model.third?'right':'left'];

/** 练习种子只用于复现同一道题和区分本机不同课件的进度。 */
export function fingerprint(value) {
    let id=2166136261;
    for(const ch of value)id=Math.imul(id^ch.codePointAt(0),16777619);
    return (id>>>0).toString(36);
}
export function shuffled(items,seed) {
    const out=[...items];
    let state=Number(seed)>>>0;
    for(let i=out.length-1;i>0;i--){
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        const j=Math.floor(state/4294967296*(i+1));
        [out[i],out[j]]=[out[j],out[i]];
    }
    return out;
}

export function omissions(model,view,level,seed=1) {
    const all=merged(entities(model,view));
    const n=level==='easy'?Math.min(2,all.length):level==='medium'?Math.ceil(all.length/2):all.length;
    const order=shuffled(all,seed);
    return {all,missing:order.slice(0,n),given:order.slice(n)};
}

/** 断面按统一的毫米/像素比例对齐，避免把不同大小的相似图形算作相同。 */
export function sectionSample(model,axis,fraction,res=200) {
    const cut=cutInfo(model,axis,fraction);
    const scale=Math.max(...viewAxes[cut.view].map(i=>model.size[i]))/Math.max(...model.size);
    const sample=renderPixels(model,angles[cut.view],res,res,{cut,mode:'slice',zoom:.88*scale});
    const mask=Uint8Array.from(sample.ids,x=>Number(x===-1));
    const area=mask.reduce((n,x)=>n+x,0);
    return {axis,fraction,cut,res,mask,area,pixels:sample.pixels,mm2:area/sample.cam.scale**2};
}

export function compareSections(a,b) {
    if(a.res!==b.res)throw new Error('断面分辨率不一致。');
    let both=0,either=0;
    const pixels=new Uint8ClampedArray(a.pixels.length);
    for(let i=0;i<a.mask.length;i++){
        const u=a.mask[i],v=b.mask[i];
        if(!(u||v))continue;
        both+=u&&v?1:0;either++;
        pixels.set(u&&v?[57,135,120,255]:u?[214,69,38,255]:[44,101,207,255],4*i);
    }
    const ratio=either?both/either:0;
    return {ratio,pixels,passed:ratio>=.985&&both>0,missing:a.area-both,extra:b.area-both};
}

export function cutTargets(model){
    const out=[],seen=new Set();
    const add=(axis,t)=>{
        if(t<=0||t>=1)return;
        const fraction=Math.round(t*1000)/1000;
        if(fraction<=0||fraction>=1)return;
        const id=axis+'/'+fraction;
        if(!seen.has(id))out.push({axis,fraction});
        seen.add(id);
    };
    for(const row of [...(model.steps||[]),...(model.questions||[])]){
        if(row.cut){const axis='xyz'.indexOf(row.cut[0]);add(axis,(row.cut[1]-model.lo[axis])/model.size[axis]);}
    }
    for(const t of [.5,.25,.75,.1,.9])for(let axis=0;axis<3;axis++)add(axis,t);
    return out;
}

export function questionBank(model){
    const bank=[];
    const numeric=(id,level,ask,value,unit,why,view,step=1)=>{
        const format=x=>mm(x)+unit;
        const candidates=[value,value+step,Math.abs(value-step),value+step*2].map(format);
        const answers=[...new Set(candidates)];
        if(answers.length>=3)bank.push({id,level,ask,answer:answers[0],options:answers.slice(0,3),why,view});
    };
    for(const [i,value] of model.size.entries()){
        const axis='XYZ'[i];
        numeric('size'+i,1,'沿 '+axis+' 轴的外形尺寸是多少？',value,' mm',
            '最大坐标 '+mm(model.hi[i])+' 减去最小坐标 '+mm(model.lo[i])+'，得到 '+mm(value)+' mm。',
            i===1?'top':'front',Math.max(1,Math.round(value*.12)));
    }
    for(const view of viewKeys(model)) {
        const drawing=entities(model,view),name=viewName(model,view);
        const circles=drawing.filter(e=>e.type==='circle'&&e.style==='visible');
        const n=new Set(circles.map(c=>c.center.map(mm).join(',')+'/'+mm(c.radius))).size;
        numeric('rings'+view,2,name+'中有多少个可见的完整圆？不计圆弧和符号。',n,' 个',
            '只数可见轮廓中的整圆。同心而直径不同的圆要分开计数。',view);
        if(n)numeric('radius'+view,3,name+'中最大的完整可见圆直径是多少？',Math.max(...circles.map(e=>2*e.radius)),' mm',
            '完整圆的直径等于半径的两倍。可以返回测量复核，用圆边工具查验。',view,2);
        if(!model.plan){
            const hidden=merged(drawing.filter(e=>e.style==='hidden'&&e.type==='line'));
            numeric('hidden'+view,3,name+'里有几条直的不可见轮廓？同一直线上的连续段算一条。',hidden.length,' 条',
                '虚线代表被遮挡的轮廓。成对的孔壁往往会在不同视图里重合。',view);
        }
        const axes=viewAxes[view];
        bank.push({id:'axes'+view,level:1,ask:name+'的横向和竖向分别对应哪两个坐标轴？',
            options:['X、Z','X、Y','Y、Z'],answer:axes.map(i=>'XYZ'[i]).join('、'),
            why:'看视线垂直于哪一根轴，另外两轴就是图面上的方向。这里只比较轴名。',view});
    }
    if(model.plan) {
        numeric('rooms',1,'平面图中标注了几个房间名称？',model.plan.rooms.length,' 个','按房间文字逐个核对。','top');
        numeric('height',2,'水平剖切面的 Z 坐标是多少？',model.plan.at,' mm','切面穿过门窗的位置会影响洞口的显示。','top',100);
    }
    for(const [i,q] of (model.questions||[]).entries())bank.push({...q,id:'source'+i,answer:q.options[q.answer-1],level:2});
    return bank;
}

export function makePaper(bank,level,size,seed){
    if(!bank.length)return [];
    const questionOrder=shuffled(bank,seed);
    if(level)questionOrder.sort((a,b)=>Math.abs(a.level-level)-Math.abs(b.level-level));
    return questionOrder.slice(0,size).map((q,i)=>({...q,options:shuffled(q.options,seed+i*137)}));
}

const memory=new Map();
const cache=new WeakMap();
export function ledger(model){
    if(cache.has(model))return cache.get(model);
    const id='cad-classroom/2/'+fingerprint(JSON.stringify([model.name,model.views,model.questions,model.lo,model.hi]));
    let storage=null, data={};
    try{
        storage=typeof window==='undefined'?null:window.localStorage;
        if(!storage)throw new Error('当前环境未提供本地存储。');
        data=JSON.parse(storage.getItem(id)||'{}');
        if(!data||typeof data!=='object'||Array.isArray(data))data={};
    }catch{storage=null;data=memory.get(id)||{};}
    const save=()=>{
        memory.set(id,data);
        try{storage?.setItem(id,JSON.stringify(data));}catch{storage=null;}
    };
    const book={
        get local(){return Boolean(storage);},
        entries(){return Object.values(data).filter(r=>r&&typeof r.label==='string'&&Number.isInteger(r.attempts)&&Number.isInteger(r.correct));},
        record(task,key,label,ok,payload={}){
            const code=task+'/'+key, last=data[code];
            data[code]={code,task,label,attempts:(last?.attempts||0)+1,correct:(last?.correct||0)+Number(ok),
                solved:ok,wrong:(last?.wrong||0)+Number(!ok),time:new Date().toISOString(),payload};
            if(Object.keys(data).length>500)delete data[Object.keys(data).sort((a,b)=>String(data[a].time).localeCompare(String(data[b].time)))[0]];
            save();
        },
        clear(){data={};save();},
    };
    cache.set(model,book);
    return book;
}
