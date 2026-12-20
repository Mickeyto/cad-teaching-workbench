import {el, element, action, pressed} from './ui.js';
import {geometryLab} from './geometry-lab.js';
import {completion} from './completion.js';
import {cuttingGame,exam,review} from './practice.js';
import {assemblyLab,metalLab} from './fabrication-lab.js';
import {prepare} from './scene.js';
import {cadLab} from './cad-lab.js';

const modules = [
    ['space', '画法几何', '点线面与实长', geometryLab],
    ['sectionCurve', '画法几何', '截交线', geometryLab],
    ['intersection', '画法几何', '相贯线', geometryLab],
    ['inverse', '画法几何', '反求立体', geometryLab],
    ['complete','随堂练习','补视图',completion],
    ['cut','随堂练习','剖切挑战',cuttingGame],
    ['paper','随堂练习','自动组卷',exam],
    ['review','随堂练习','错题本',review],
    ['assembly','结构演示','装配爆炸图',assemblyLab,'components'],
    ['metal','结构演示','钣金折弯',metalLab,'sheet'],
    ['cad','制图实训','CAD 跟画',cadLab],
];

/** 所有实验共用一个课件上下文。切换时彻底停止上一节的动画、音频和监听。 */
export function createStudio(current) {
    const dialog=el('studio'), list=el('toolList'), workspace=el('workspace'), menu=el('chapters');
    let last, ctx, dispose;
    const expand=show=>{
        list.classList.toggle('expanded',show);
        menu.setAttribute('aria-expanded',String(show));
    };
    function open(id=last,payload={}) {
        if(!dialog.open) {
            ctx=current();
            ctx.stop();
            list.replaceChildren();
            let previous;
            for (const [key,group,name,,allowed] of modules) {
                if(ctx.model.geometry&&ctx.model.geometry.exercise!==key)continue;
                if(allowed&&!ctx.model[allowed]&&!ctx.examples.some(m=>m[allowed]))continue;
                if(previous!==group) list.append(element('h3',group));
                previous=group;
                const btn=action(name,()=>open(key));
                btn.dataset.tool=key;
                list.append(btn);
            }
            dialog.showModal();
        }
        dispose?.();
        expand(false);
        const options=Array.from(list.querySelectorAll('button')).map(b=>b.dataset.tool);
        if(!options.includes(id))id=options[0];
        last=id;
        const [,group,name,render,required]=modules.find(row=>row[0]===id);
        const model=required&&!ctx.model[required]?prepare(ctx.examples.find(m=>m[required])):ctx.model;
        pressed(list,'tool',id);
        el('toolTitle').textContent=name;
        el('toolName').textContent=group==='画法几何'&&!model.geometry?'独立实验':model.name;
        el('toolTitle').focus({preventScroll:true});
        workspace.replaceChildren();
        workspace.scrollTop=0;
        workspace.dataset.lab=id;
        const cleanup=[];
        const close=()=>dialog.close();
        const end=fn=>cleanup.push(fn);
        dispose=()=>{while(cleanup.length)cleanup.pop()();};
        render({...ctx,model,id,root:workspace,end,open,close,options,payload});
    }
    dialog.addEventListener('close',()=>{if(dialog.open)return;dispose?.();dispose=null;workspace.replaceChildren();});
    menu.onclick=()=>expand(!list.classList.contains('expanded'));
    workspace.addEventListener('pointerdown',()=>expand(false));
    el('studioEntry').onclick=()=>open();
    return {open};
}
