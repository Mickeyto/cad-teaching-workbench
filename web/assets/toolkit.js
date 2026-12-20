import {element, action, pressed, svgNode} from './ui.js';
import {angles, basis, dot} from './scene.js';
import {clamp, sub, add, mul} from './space.js';

export const blue='#215cc7', amber='#b94d14', green='#067c70', ink='#233b5f';
export const block=(cls,...children)=>{
    const div=element('div',undefined,cls);
    div.append(...children);
    return div;
};
export const bar=(...children)=>block('toolBar',...children);
export const note=text=>element('p',text,'note');
export const title=text=>element('h3',text,'subhead');
export const panel=(...items)=>block('toolPanel',...items);

export function split(root){
    const stage=block('toolStage'), side=panel();
    root.append(block('toolSplit',stage,side));
    return {stage,side};
}

export function options(label,entries,initial,onChange){
    const select=element('select');
    select.setAttribute('aria-label',label);
    for(const [value,text] of entries)select.add(new Option(text,value));
    select.value=String(initial);
    select.onchange=()=>onChange(select.value);
    return select;
}

export function choices(entries,initial,handle){
    const group=block('choiceBar');
    for(const [key,text] of entries) {
        const b=action(text,()=>{pressed(group,'choice',key); handle(key);});
        b.dataset.choice=key;
        group.append(b);
    }
    pressed(group,'choice',initial);
    return group;
}

export function slider(label,min,max,initial,update,unit='',step=1){
    const row=element('label',undefined,'toolRange'), range=element('input'), value=element('output');
    Object.assign(range,{type:'range',min,max,step,value:initial});
    range.setAttribute('aria-label',label);
    const set=x=>{range.value=x;value.textContent=Number((+range.value).toFixed(2))+unit;};
    set(initial);
    range.oninput=()=>{set(range.value);update(+range.value);};
    row.append(element('span',label),range,value);
    return {row,range,set};
}

/** 跳到任意位置后继续。每次只保留一条动画时间线。 */
export function animation(end,draw,duration=4800,initial=1,label='演示'){
    let id,progress=initial,prev;
    const play=action(label,()=>{if(id)pause();else start();},'ts-button');
    const seek=slider('进度',0,100,initial*100,x=>{pause();apply(x/100);},'%');
    const apply=n=>{
        progress=clamp(n,0,1);seek.set(Math.round(progress*100));
        if(!id)play.textContent=progress>0&&progress<1?'继续':label;
        draw(progress);
    };
    const pause=()=>{cancelAnimationFrame(id);id=null;play.textContent=progress>0&&progress<1?'继续':label;};
    function tick(now){
        const elapsed=prev===undefined?0:Math.min(now-prev,100);
        prev=now;
        apply(progress+elapsed/duration);
        if(progress<1)id=requestAnimationFrame(tick);
        else pause();
    }
    function start(){
        pause();
        prev=undefined;
        if(progress>=1)apply(0);
        play.textContent='暂停';
        id=requestAnimationFrame(tick);
    }
    end(pause);
    return {root:block('playRow',play,seek.row),pause,start,apply};
}

export function orbitControl(surface,refresh,init=angles.iso){
    let state=init,down;
    surface.setAttribute('tabindex',0);
    surface.classList.add('orbitPad');
    const set=(az,el,fast=false)=>{state=[az,clamp(el,-Math.PI/2,Math.PI/2)];refresh(fast);};
    surface.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return;
        down=[e.clientX,e.clientY,...state];
        surface.setPointerCapture(e.pointerId);
    };
    surface.onpointermove=e=>{
        if(down&&e.isPrimary)set(down[2]-(e.clientX-down[0])*0.009,down[3]+(e.clientY-down[1])*0.009,true);
    };
    surface.onlostpointercapture=()=>{down=null;refresh(false);};
    surface.onkeydown=e=>{
        const delta={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[e.key];
        if(delta){e.preventDefault();set(state[0]+delta[0],state[1]+delta[1]);}
    };
    const buttons=bar(...[['空间',init],['正面',angles.front],['俯看',angles.top],['左侧',angles.left]]
        .map(([label,angle])=>action(label,()=>set(...angle))));
    return {get value(){return state;},buttons};
}

export function diagram(name,w=480,h=360){
    return svgNode('svg',{role:'img','aria-label':name,viewBox:'0 0 '+w+' '+h,class:'toolDiagram'});
}

export function fit2d(pts,w,h,margin=35){
    const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
    const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
    const k=Math.min((w-2*margin)/(r-l||1),(h-2*margin)/(t-b||1));
    const project=([x,y])=>[w/2+k*(x-(l+r)/2),h/2-k*(y-(t+b)/2)];
    project.scale=k;
    return project;
}

export function projector(orbit,pts,w=480,h=360,margin=40){
    const [right,up,normal]=basis(orbit);
    const uv=p=>[dot(right,p),dot(up,p)];
    const fit=fit2d(pts.map(uv),w,h,margin);
    const project=p=>fit(uv(p));
    project.normal=normal;
    project.scale=fit.scale;
    return project;
}

export function line(svg,pts,color=ink,width=2,dash=false,fill='none'){
    const path=svgNode('path',{d:'M'+pts.join(' L'),stroke:color,'stroke-width':width,'stroke-linejoin':'round',
        'stroke-linecap':'round',fill,'stroke-dasharray':dash?'5 5':'none'});
    svg.append(path);
    return path;
}

export function tag(svg,p,label,color=ink,size=14,anchor='middle'){
    svg.append(svgNode('text',{x:p[0],y:p[1],'font-size':size,'text-anchor':anchor,
        fill:color,'font-weight':600,'paint-order':'stroke',stroke:'#fbfdff','stroke-width':3},label));
}

export function pin(svg,p,name,color=blue,offset=[0,-10]){
    svg.append(svgNode('circle',{cx:p[0],cy:p[1],r:4.6,fill:color,stroke:'white','stroke-width':1.6}));
    if(name)tag(svg,add(p,offset),name,color);
}

export function pathPoint(pts,t){
    const i=clamp(t,0,1)*(pts.length-1), j=Math.floor(i);
    return add(pts[j],mul(sub(pts[Math.min(j+1,pts.length-1)],pts[j]),i-j));
}
