/** 投影、补图、跟画与作业批改使用同一套毫米坐标。弧角从 X 正向逆时针计算。 */
import {distance, sub, mul, add, rad} from './space.js';
import {mm} from './drawing.js';

export const pointText=p=>p.map(mm).join(', ');
export const digit=x=>Number(x.toFixed(6));
export const exact=p=>p.map(digit).join(',');
export const styleName=key=>({visible:'实线',hidden:'虚线',center:'中心线'})[key];
export const entityName=item=>({line:'直线',circle:'圆',arc:'圆弧'})[item.type];
export const wrap=a=>((a%360)+360)%360;
export const polar=(c,r,a)=>add(c,[r*Math.cos(a*rad),r*Math.sin(a*rad)]);
export const angle=(c,p)=>wrap(Math.atan2(p[1]-c[1],p[0]-c[0])/rad);
export const lineEntity=(a,b,style='visible')=>({type:'line',a,b,style});
export function makeCurve(center,radius,start=0,sweep=360,style='visible'){
    return sweep>=359.99999?{type:'circle',center,radius,style}:
        {type:'arc',center,radius,start:wrap(start),sweep,style};
}

export function entities(model,view,includeSymbols=false) {
    const drawing=model.views[view],list=[];
    function append(data,style){
        for(const item of data){
            if(Array.isArray(item[0])){
                for(let i=1;i<item.length;i++) if(distance(item[i-1],item[i])>1e-6)
                    list.push(lineEntity(item[i-1],item[i],style));
            }else if(item[2]>0 && item[4]>0)
                list.push(makeCurve([item[0],item[1]],item[2],item[3],item[4],style));
        }
    }
    for(const key of ['visible','hidden'])append(drawing[key],key);
    if(includeSymbols&&model.plan&&view==='top')append(model.plan.symbols,'visible');
    return list;
}

export function ends(e){
    if(e.type==='line')return [e.a,e.b];
    if(e.type==='circle')return [0,90,180,270].map(a=>polar(e.center,e.radius,a));
    return [e.start,e.start+e.sweep].map(a=>polar(e.center,e.radius,a));
}

export function controlPoints(e){
    return e.type==='line'?ends(e):[e.center,...ends(e)];
}

export function boundsOf(list) {
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const item of list){
        const pts=ends(item);
        if(item.type==='arc')for(const a of [0,90,180,270])
            if(wrap(a-item.start)<item.sweep)pts.push(polar(item.center,item.radius,a));
        for(const [x,y] of pts){minX=Math.min(x,minX);minY=Math.min(y,minY);maxX=Math.max(x,maxX);maxY=Math.max(y,maxY);}
    }
    if(!list.length)return [[-1,-1],[1,1]];
    return [[minX,minY],[maxX,maxY]];
}

export function shiftEntity(e,offset){
    return e.type==='line'?{...e,a:add(e.a,offset),b:add(e.b,offset)}:{...e,center:add(e.center,offset)};
}

export function drawFromPoints(type,style,points){
    if(points.length<2||type==='arc'&&points.length<3)return null;
    const [a,b,c]=points,r=distance(a,b);
    if(r<1e-6)throw new Error('两个点重合，请重新选取。');
    if(type==='line')return lineEntity(a,b,style);
    if(type==='circle')return makeCurve(a,r,0,360,style);
    const start=angle(a,b),sweep=wrap(angle(a,c)-start);
    if(distance(a,c)<1e-6||sweep<1e-5)throw new Error('终点方向需要与起点不同。');
    return makeCurve(a,r,start,sweep,style);
}

/** 比较几何之前消除直线的分段差异。保持线型，保留真正重复的整条线供批改。 */
function combine(e,f,eps){
    if(e.style!==f.style||e.type!=='line'||f.type!=='line')return null;
    const u=mul(sub(e.b,e.a),1/distance(e.b,e.a));
    const project=p=>{const [x,y]=sub(p,e.a);return [x*u[0]+y*u[1],Math.abs(x*u[1]-y*u[0])];};
    const [a,p]=project(f.a),[b,q]=project(f.b),len=distance(e.a,e.b);
    if(Math.max(p,q)>eps)return null;
    const l=Math.min(a,b),r=Math.max(a,b);
    if(l>len+eps||r<-eps||l>=-eps&&r<=len+eps||l<=eps&&r>=len-eps)return null;
    return lineEntity(add(e.a,mul(u,Math.min(0,l))),add(e.a,mul(u,Math.max(len,r))),e.style);
}

export function merged(list,eps=1e-5){
    const output=[];
    for(let e of list){
        if(e.type==='line'&&distance(e.a,e.b)<1e-7)continue;
        if(e.type==='line')for(let i=output.length-1;i>=0;i--){
            const joined=combine(output[i],e,eps);
            if(joined){e=joined;output.splice(i,1);i=output.length;}
        }
        output.push(e);
    }
    return output;
}

export function difference(a,b){
    if(a.type!==b.type)return Infinity;
    if(a.type==='line')return Math.min(Math.max(distance(a.a,b.a),distance(a.b,b.b)),
        Math.max(distance(a.a,b.b),distance(a.b,b.a)));
    const d=Math.max(distance(a.center,b.center),Math.abs(a.radius-b.radius));
    if(a.type==='circle')return d;
    return Math.max(d,...[0,.25,.5,.75,1].map(t=>distance(polar(a.center,a.radius,a.start+a.sweep*t),
        polar(b.center,b.radius,b.start+b.sweep*t))));
}

export function gradeDrawing(expected,actual,tolerance=0.1,{merge=true}={}){
    if(!Number.isFinite(tolerance)||tolerance<0)throw new Error('需要非负的比较阈值。');
    if(expected.length>3000||actual.length>3000)throw new Error('单视图超过 3000 个图元，请分区核对。');
    const clean=items=>merge?merged(items,Math.min(tolerance,1e-4)):items;
    const answer=clean(expected),submission=clean(actual);
    const [lo,hi]=boundsOf(answer);
    const reach=Math.max(tolerance*3,distance(lo,hi)*0.06);
    const taken=new Set(),matched=new Map();
    // 先保留线型与形状都匹配的图元，再解释线型和位置偏差。
    for(let pass=0;pass<3;pass++) {
        for(const [i,a] of answer.entries()){
            if(matched.has(i))continue;
            let best=-1,error=Infinity;
            for(const [j,b] of submission.entries()){
                if(taken.has(j)||a.type!==b.type||pass===0&&a.style!==b.style)continue;
                const d=difference(a,b);
                if(d<error&&d<=(pass===2?reach:tolerance)+1e-7){error=d;best=j;}
            }
            if(best<0)continue;
            taken.add(best);
            const b=submission[best];
            const status=pass===0?'ok':pass===1?'style':
                a.type!=='line'&&Math.abs(a.radius-b.radius)>tolerance?'radius':'position';
            matched.set(i,{status,expected:a,actual:b,error:digit(error)});
        }
    }
    const rows=answer.map((expected,i)=>matched.get(i)||{status:'missing',expected});
    for(const [j,b] of submission.entries())if(!taken.has(j))rows.push({status:'extra',actual:b});
    const count=key=>rows.filter(r=>r.status===key).length;
    const correct=count('ok'),total=rows.length;
    const points=total?Math.floor(100*(correct+.5*count('style'))/total):0;
    return {rows,correct,total,points,passed:correct===total&&total>0};
}

export const issueLabels={ok:'正确',missing:'漏画',extra:'多画',style:'线型错误',radius:'半径错误',position:'位置或长度偏差'};
export function describeEntity(e){
    return styleName(e.style)+' · '+entityName(e)+'　'+(e.type==='line'?
        '('+pointText(e.a)+') → ('+pointText(e.b)+')':'圆心 ('+pointText(e.center)+')，R '+mm(e.radius)+
        (e.type==='arc'?'，起角 '+mm(e.start)+'°，逆时针 '+mm(e.sweep)+'°':''));
}

export function gradeSummary(g){
    const counts=new Map();
    for(const row of g.rows)if(row.status!=='ok')counts.set(row.status,(counts.get(row.status)||0)+1);
    return g.points+' 分 · '+g.correct+' / '+g.total+' 正确'+
        (counts.size?'。'+[...counts].map(([key,n])=>issueLabels[key]+' '+n+' 处').join('，'):'');
}
