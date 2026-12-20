import {action,element,download,svgNode} from './ui.js';
import {bar,block,split,choices,orbitControl,animation,note,title,diagram,line,tag,blue,amber,ink} from './toolkit.js';
import {show,screen,componentColors,pickStep} from './scene.js';
import {mm} from './drawing.js';
import {separate,foldedModel} from './fabrication.js';

function watch(el,end,update){
    const observer=new ResizeObserver(()=>update());
    observer.observe(el);
    end(()=>observer.disconnect());
}

export function assemblyLab({root,model,end}) {
    const {stage,side}=split(root),canvas=element('canvas'),overlay=diagram('部件序号和位移方向');
    canvas.setAttribute('aria-label','旋转装配或点选部件');
    const heading=element('strong',undefined,'toolMetric');
    const info=note(),list=block('componentList'), count=model.components.length;
    let t=1,hidden=[],selected=-1,sequential=false,labels=true,frame,body;
    const orbit=orbitControl(canvas,paint,[.67,.29]);
    const bounds=[...model.vertices,...separate(model,1).vertices];
    function paint(fast=false){
        const fit=hidden.length?null:bounds;
        frame=show(canvas,body,orbit.value,{fit,zoom:.85,selected:selected<0?undefined:selected},fast);
        overlay.replaceChildren();
        if(!frame||!labels)return;
        overlay.setAttribute('viewBox',[0,0,frame.w/frame.ratio,frame.h/frame.ratio]);
        const project=p=>screen(body,frame.cam,p).slice(0,2).map(v=>v/frame.ratio);
        const w=frame.w/frame.ratio,h=frame.h/frame.ratio;
        const sorted=body.centers.map(({index,point})=>({index,xy:project(point)})).sort((a,b)=>a.xy[1]-b.xy[1]);
        let last=0;
        for(const [j,{index,xy}] of sorted.entries()){
            if(count>12&&selected!==index)continue;
            const y=Math.max(14,Math.min(h-15,Math.max(last+26,xy[1]),h-15-(sorted.length-j-1)*26));
            const x=Math.min(w-17,Math.max(w*.76,xy[0]+38));
            line(overlay,[xy,[x-8,y]],'#718fad',1.5,true);
            overlay.append(svgNode('circle',{cx:x,cy:y,r:11,fill:index===selected?'#b8490b':'#244e8b'}));
            overlay.append(svgNode('text',{x,y:y+4,fill:'white','text-anchor':'middle','font-size':12,'font-weight':600},index+1));
            last=y;
        }
    }
    function update(fast=false){
        body=separate(model,t,hidden,sequential);
        heading.textContent=model.name+' · '+(count-hidden.length)+' / '+count+' 件';
        const part=model.components[selected];
        info.textContent=part?part.name+' 的外形尺寸为 '+part.size.map(mm).join(' × ')+' mm。体积 '+mm(part.volume)+' mm³。':
            '点模型或部件名进行高亮，可单独查看或隐藏任一部件。';
        for(const [i,row] of [...list.children].entries()){
            row.children[0].setAttribute('aria-pressed',String(i===selected));
            row.children[1].textContent=hidden.includes(i)?'显示':'隐藏';
            row.children[1].disabled=!hidden.includes(i)&&hidden.length===count-1;
        }
        paint(fast);
    }
    const play=animation(end,x=>{t=x;update(x>0&&x<1);},4800,1,'演示拆分');
    function position(x){play.pause();play.apply(x);}
    let down;
    canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
    canvas.addEventListener('click',e=>{
        if(!frame||down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
        const r=canvas.getBoundingClientRect();
        const i=pickStep(body,frame,(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height);
        selected=(i??-1)===selected?-1:i??-1;update();
    });
    for(const [i,item] of model.components.entries()){
        const select=action((i+1)+'　'+item.name,()=>{
            hidden=hidden.filter(n=>n!==i);selected=i===selected?-1:i;update();
        });
        select.style.setProperty('--swatch','rgb('+componentColors[i%componentColors.length].join(',')+')');
        const toggle=action('隐藏',()=>{
            if(hidden.includes(i))hidden=hidden.filter(n=>n!==i);
            else if(hidden.length<count-1){hidden.push(i);if(selected===i)selected=-1;}
            update();
        });
        const isolate=action('单独看',()=>{
            hidden=model.components.map((_,j)=>j).filter(j=>j!==i);selected=i;update();
        });
        list.append(bar(select,toggle,isolate));
    }
    const labelling=action('显示序号',()=>{labels=!labels;labelling.setAttribute('aria-pressed',String(labels));paint();});
    labelling.setAttribute('aria-pressed','true');
    stage.append(block('experimentView',canvas,overlay,heading),orbit.buttons,play.root);
    side.append(title('拆开观察装配关系'),note('每件都保持自己的形状。爆炸位置用来说明零件关系，运动中未检查碰撞。'),
        choices([['all','同步拆分'],['one','逐件拆分']],'all',v=>{sequential=v==='one';update();}),
        bar(action('合拢',()=>position(0)),action('完全拆开',()=>position(1)),labelling),
        title('部件清单'),list,bar(action('全部显示',()=>{hidden=[];selected=-1;update();},'inlineLink'),
            action('导出清单',()=>download(model.name+'-部件清单.json',JSON.stringify(model.components.map((p,i)=>({
                index:i+1,name:p.name,size_mm:p.size,volume_mm3:p.volume,explode_mm:p.explode})),null,2)))) ,info);
    update();watch(canvas,end,paint);
}

export function metalLab({model,root,end}){
    const {stage,side}=split(root),sheet=model.sheet,canvas=element('canvas');
    canvas.setAttribute('aria-label','折弯三维模型，可拖动旋转');
    const label=element('strong',undefined,'toolMetric');
    const orbit=orbitControl(canvas,paint,[.64,.46]);
    const flat=diagram('展开图中的折弯范围与中心线',600,176),live=note(),buttons=bar();
    const table=block('bendTable');
    let body;
    function paint(fast=false){show(canvas,body,orbit.value,{zoom:.78},fast);}
    function update(x){
        body=foldedModel(sheet,x);
        const i=Math.min(sheet.bends.length-1,Math.floor(x*sheet.bends.length));
        label.textContent=x===0?'展开状态':x===1?'成形状态':'第 '+(i+1)+' 道 · '+mm(body.states[i])+'°';
        live.textContent='当前各折角　'+body.states.map(v=>mm(v)+'°').join(' / ');
        [...table.children].forEach((row,j)=>row.classList.toggle('bending',j===i&&x>0&&x<1));
        paint(x>0&&x<1);
    }
    const anim=animation(end,update,5600,0,'演示折弯');
    const goto=t=>{anim.pause();anim.apply(t);};
    buttons.append(action('展开',()=>goto(0)));
    const k=Math.min(510/sheet.length,88/sheet.width);
    const x0=(600-sheet.length*k)/2,h=sheet.width*k,y0=90-h/2;
    flat.append(svgNode('rect',{x:x0,y:y0,width:sheet.length*k,height:h,fill:'#e2edfd',stroke:blue,'stroke-width':1.8}));
    for(const [i,b] of sheet.bends.entries()){
        const x=x0+b.station*k;
        flat.append(svgNode('rect',{x:x-b.length*k/2,y:y0,width:b.length*k,height:h,fill:'#f4ab5c99'}));
        line(flat,[[x,y0-8],[x,y0+h+8]],amber,2,true);
        tag(flat,[x,y0-15],String(i+1),amber,16);
        buttons.append(action('折到第 '+(i+1)+' 道',()=>goto((i+1)/sheet.bends.length)));
        const row=block('bendDetail',element('strong','第 '+(i+1)+' 道　'+mm(b.angle)+'°　R'+mm(b.radius)),
            note('距左端 '+mm(b.station)+' mm · 弯曲段展开长 '+mm(b.length)+' mm'));
        table.append(row);
    }
    tag(flat,[300,166],'展开长 '+mm(sheet.length)+' mm　宽 '+mm(sheet.width)+' mm',ink,16);
    stage.append(block('experimentView',canvas,label),orbit.buttons,anim.root,flat);
    side.append(title('沿中心线逐道折弯'),note('蓝色区域为直段，橙色为弯曲段。展开长度沿中性层计算，转动时保持中性层长度不变。'),
        buttons,live,title('展开尺寸'),element('strong',mm(sheet.length)+' × '+mm(sheet.width)+' mm','toolValue'),
        note('板厚 '+mm(sheet.thickness)+' mm，K = '+mm(sheet.k)+'。每处展开长 = 折弯角绝对值（弧度）×（内半径 + K × 板厚）。'),
        note('直段合计 '+mm(sheet.straights.reduce((a,b)=>a+b))+' mm。'+
            '中心线位置按展开料左端量起。'),table,
        action('保存折弯参数',()=>download(model.name+'-折弯表.json',JSON.stringify(sheet,null,2)),'inlineLink'),
        note('演示适用于等厚等宽的平行折弯。实际加工需核实材料、K 因子、模具和回弹。'));
    update(0);watch(canvas,end,paint);
}
