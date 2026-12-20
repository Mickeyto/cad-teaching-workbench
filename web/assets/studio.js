import {el, element, action, pressed} from './ui.js';
import {geometryLab} from './geometry-lab.js';

const modules = [
    ['space', '画法几何', '点线面与实长', geometryLab],
    ['sectionCurve', '画法几何', '截交线', geometryLab],
    ['intersection', '画法几何', '相贯线', geometryLab],
    ['inverse', '画法几何', '反求立体', geometryLab],
];

/** 所有实验共用一个课件上下文。切换时彻底停止上一节的动画、音频和监听。 */
export function createStudio(current) {
    const dialog=el('studio'), list=el('toolList'), workspace=el('workspace'), menu=el('chapters');
    let last, ctx, dispose;
    const expand=show=>{
        list.classList.toggle('expanded',show);
        menu.setAttribute('aria-expanded',String(show));
    };
    function open(id=last) {
        if(!dialog.open) {
            ctx=current();
            ctx.stop();
            list.replaceChildren();
            let previous;
            for (const [key,group,name,,allowed] of modules) {
                if(ctx.model.geometry&&ctx.model.geometry.exercise!==key)continue;
                if(allowed&&!allowed(ctx.model))continue;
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
        const [,group,name,render]=modules.find(row=>row[0]===id);
        pressed(list,'tool',id);
        el('toolTitle').textContent=name;
        el('toolName').textContent=group==='画法几何'&&!ctx.model.geometry?'独立实验':ctx.model.name;
        el('toolTitle').focus({preventScroll:true});
        workspace.replaceChildren();
        workspace.scrollTop=0;
        workspace.dataset.lab=id;
        const cleanup=[];
        const close=()=>dialog.close();
        const end=fn=>cleanup.push(fn);
        dispose=()=>{while(cleanup.length)cleanup.pop()();};
        render({...ctx,id,root:workspace,end,open,close,options});
    }
    dialog.addEventListener('close',()=>{dispose?.();dispose=null;workspace.replaceChildren();});
    menu.onclick=()=>expand(!list.classList.contains('expanded'));
    workspace.addEventListener('pointerdown',()=>expand(false));
    el('studioEntry').onclick=()=>open();
    return {open};
}
