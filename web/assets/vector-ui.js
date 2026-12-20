import {svgNode} from './ui.js';
import {ink,green,amber,blue,tag,fit2d} from './toolkit.js';
import {boundsOf,polar,entities} from './vector.js';
import {viewName} from './drawing.js';

export const issueColor={missing:'#c33632',extra:'#255fd9',ok:green,style:amber,position:amber,radius:amber};

export function layout(items,width=600,height=400,margin=44){
    const draw=fit2d(boundsOf(items),width,height,margin);
    const [x,y]=draw([0,0]);
    draw.inverse=p=>[(p[0]-x)/draw.scale,(y-p[1])/draw.scale];
    return draw;
}

export function paintVector(svg,e,p,color=ink,width=2.25,part=1,dash=null) {
    if(part<=0)return;
    const attrs={stroke:color,'stroke-width':width,'stroke-linecap':'round',fill:'none',
        'stroke-dasharray':dash??({hidden:'8 5',visible:'none',center:'18 5 3 5'}[e.style]||'none')};
    if(e.type==='circle'&&part===1) {
        const [x,y]=p(e.center);
        svg.append(svgNode('circle',{cx:x,cy:y,r:e.radius*p.scale,...attrs}));
    }else{
        let d;
        if(e.type==='line'){
            const to=e.a.map((v,i)=>v+(e.b[i]-v)*part);
            d='M'+p(e.a)+' L'+p(to);
        }else{
            const start=e.start??0, sweep=(e.sweep??360)*part, r=e.radius*p.scale;
            d='M'+p(polar(e.center,e.radius,start))+' A'+[r,r,0,Number(sweep>180),0,...p(polar(e.center,e.radius,start+sweep))];
        }
        svg.append(svgNode('path',{d,...attrs}));
    }
}

export function overlay(svg,result,p){
    for(const {expected,actual,status} of result.rows){
        if(status==='ok')paintVector(svg,actual,p,green,2.3);
        if(status==='missing')paintVector(svg,expected,p,issueColor.missing,3);
        if(status==='extra')paintVector(svg,actual,p,blue,3);
        if(status==='style')paintVector(svg,actual,p,amber,3);
        if(['radius','position'].includes(status)){
            paintVector(svg,expected,p,issueColor.missing,2,1,'3 4');
            paintVector(svg,actual,p,amber,2.8);
        }
    }
}

export function crosshair(svg,[x,y],color=blue,r=7){
    svg.append(svgNode('path',{d:'M'+[x-r,y]+'h'+2*r+'M'+[x,y-r]+'v'+2*r,stroke:color,'stroke-width':1.4}));
}

export function referencePair(svg,model,keys){
    svg.replaceChildren();
    for(const [i,key] of keys.entries()){
        const list=entities(model,key);
        const fit=layout(list,300,145,14);
        const p=v=>[fit(v)[0]+i*300,fit(v)[1]+26];
        p.scale=fit.scale;
        for(const e of list)paintVector(svg,e,p,ink,1.6);
        tag(svg,[i*300+15,20],viewName(model,key),ink,15,'start');
    }
    svg.append(svgNode('path',{d:'M300,8V166',stroke:'#c8d5e4'}));
}

export function pointerPosition(svg,event) {
    const q=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return [q.x,q.y];
}
