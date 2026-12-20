import {element,action,svgNode,download} from './ui.js';
import {bar,block,title,note,split,diagram,options,slider,line,tag,ink,blue,green,amber} from './toolkit.js';
import {layerOf,dxfFile} from './cad-format.js';
import {cadPlan,checkInput,threeViews,cadArchive,blankEntities} from './cad.js';
import {describeEntity,exact,polar} from './vector.js';
import {viewKeys} from './exercises.js';
import {viewName} from './drawing.js';
import {layout,paintVector,crosshair} from './vector-ui.js';
import {add,mul,sub,clamp} from './space.js';

export function cadLab({model,root,end}){
    const {stage,side}=split(root);
    const paper=diagram('逐笔作图过程和十字光标',640,416);
    const header=element('strong',undefined,'toolMetric');
    const views=viewKeys(model);
    let view=views[0],plan,index=0,speed=1,animation,time=0,phase=1,transform,guide=true,practice=false,centers=true;
    let attempts=0,successes=0;
    const titleRow=title(''),detail=note(),stepList=block('microList'),notice=note(),status=note();
    const layers=options('选择当前图层',['VISIBLE','HIDDEN','CENTER'].map(key=>[key,key]),'VISIBLE',()=>{});
    const selectView=options('跟画视图',views.map(key=>[key,viewName(model,key)]),view,key=>{view=key;load();});
    const selectStep=options('跳到指定笔画',[],'',num=>go(plan.steps[+num].first));
    const overlay=action('底图提示',()=>{guide=!guide;overlay.setAttribute('aria-pressed',String(guide));paint();});
    overlay.setAttribute('aria-pressed','true');
    const center=action('中心线',()=>{centers=!centers;center.setAttribute('aria-pressed',String(centers));load();});
    center.setAttribute('aria-pressed','true');
    const command=element('code'),enter=element('kbd','Enter ↵');
    const entry=element('input');
    entry.type='text';entry.autocapitalize='off';entry.autocomplete='off';
    entry.spellcheck=false;
    entry.setAttribute('aria-label','练习输入');
    const inputRow=block('pointInput',entry,action('回车 ↵',submit,'inlineLink'));
    const practiceToggle=action('输入练习',()=>{practice=!practice;pause();render();});
    const next=action('下一步',()=>go(index+1),'ts-button'),prev=action('上一步',()=>go(index-1));
    const play=action('播放',()=>{if(animation)pause();else start();},'ts-button');
    const speedSelect=options('跟画速度',[.5,1,1.5,2].map(rate=>[rate,rate+'×']),1,n=>speed=+n);
    const timeline=slider('步骤',1,100,1,x=>go(x-1));
    const replay=action('重看本笔',()=>go(plan.steps[plan.moves[index].i].first));
    const commandBox=block('cadConsole',element('span','命令行'),command,enter);
    const startFile=action('空白模板',()=>save('0000-start',[]));
    const stepFile=action('本笔完成图',()=>save(String(plan.moves[index].i+1).padStart(4,'0'),plan.items.slice(0,plan.moves[index].i+1)));
    const single=action('本视图 DXF',()=>save('完成图',plan.items));
    const combined=action('三视图 DXF',()=>save('三视图',threeViews(model,views.map(v=>cadPlan(model,v,centers))),false));
    const archive=action('全部分步 ZIP',()=>{
        try{
            download(model.name+'-CAD分步图纸.zip',cadArchive(model,null,centers),'application/zip');
            status.textContent='压缩包按视图分文件夹，内含起始模板、逐笔文件、输入清单及三视图。';
        }catch(error){status.textContent=error.message;}
    },'inlineLink');

    function save(name,items,perView=true){
        const filename=model.name+'-'+(perView?plan.name+'-':'')+name+'.dxf';
        download(filename,dxfFile(items,perView?plan.items:items),'application/dxf');
        status.textContent='已准备 '+filename+'。在模型空间按毫米打开。';
    }
    function load(){
        pause();
        try{plan=cadPlan(model,view,centers);}
        catch(error){status.textContent=error.message;return;}
        if(!plan.steps.length){status.textContent='这幅视图没有可画的轮廓。';return;}
        transform=layout(plan.items,640,416,72);
        index=attempts=successes=0;
        timeline.range.max=plan.moves.length;
        selectStep.replaceChildren(...plan.steps.map(s=>new Option(s.name,String(s.index))));
        status.textContent='每个文件保留此前全部笔画。三视图文件按投影关系排齐。';
        render();
    }
    function go(n){pause();index=clamp(n,0,plan.moves.length-1);phase=1;render();}
    function pause(){
        cancelAnimationFrame(animation);animation=null;
        play.textContent=phase<1?'继续':'播放';
    }
    function start(){
        if(phase===1){
            if(index===plan.moves.length-1)index=0;
            phase=0;
        }
        play.textContent='暂停';time=performance.now();
        render();
        animation=requestAnimationFrame(tick);
    }
    function tick(now){
        const move=plan.moves[index];
        const duration=1100+move.input.length*90;
        phase=Math.min(1,phase+Math.min(100,now-time)*speed/duration);time=now;
        paint();
        if(phase===1){
            if(index===plan.moves.length-1){pause();return;}
            index++;phase=0;render();
        }
        animation=requestAnimationFrame(tick);
    }
    function paint(){
        const move=plan.moves[index],e=plan.items[move.i], p=transform;
        paper.replaceChildren();
        if(guide)for(const item of plan.items)paintVector(paper,item,p,'#bdcfe6',1.7);
        for(const item of plan.items.slice(0,move.i))paintVector(paper,item,p,ink,2.25);
        const amount=clamp((phase-.2)/.62,0,1);
        const draw=move.draw?(move.input===''?1:amount):0;
        if(draw)paintVector(paper,e,p,blue,3.4,draw);
        const first=move.kind==='layer'||move.point===null;
        let at=move.point;
        if(!first&&move.draw&&move.input){
            if(e.type==='line')at=add(e.a,mul(sub(e.b,e.a),amount));
            else at=polar(e.center,e.radius,(e.start||0)+(e.sweep||360)*amount);
        }else if(!first&&phase<1){
            const prev=plan.moves[index-1]?.point||p.inverse([320,208]);
            at=add(prev,mul(sub(at,prev),amount));
        }
        if(!first){
            if(e.type!=='line'){
                crosshair(paper,p(e.center),green,10);
                if(move.draw)line(paper,[p(e.center),p(at)],green,1.5,true);
            }
            const xy=p(at);
            crosshair(paper,xy,amber,16);
            const label=exact(move.point);
            tag(paper,[clamp(xy[0],105,535),xy[1]<(400-50)?xy[1]+29:xy[1]-25],label,amber,16);
            paper.append(svgNode('circle',{cx:xy[0],cy:xy[1],r:5,fill:'#fff',stroke:amber,'stroke-width':2}));
        }
        command.textContent=move.kind==='layer'?'选择图层 '+move.input:move.input?
            move.input.slice(0,Math.ceil(move.input.length*Math.min(1,phase*1.45)))||' ':'（留空）';
        enter.hidden=move.kind==='layer';
        enter.classList.toggle('lit',phase>=.76);
    }
    function render(){
        const move=plan.moves[index],step=plan.steps[move.i],isLayer=move.kind==='layer';
        selectStep.value=String(move.i);timeline.set(index+1);
        header.textContent=plan.name+' · 第 '+(move.i+1)+' / '+plan.items.length+' 笔';
        titleRow.textContent=step.name;
        detail.textContent=describeEntity(step.entity);
        layers.value=layerOf(step.entity);
        stepList.replaceChildren();
        for(let j=step.first;j<=step.last;j++){
            const m=plan.moves[j],b=action('',()=>go(j));
            const order=element('span',String(j-step.first+1));
            const prompt=element('span',m.label);
            const value=element('code',m.kind==='layer'?m.input:(m.input||'留空')+'  ↵');
            b.append(order,prompt,value);
            b.setAttribute('aria-pressed',String(j===index));
            stepList.append(b);
        }
        prev.disabled=index===0;next.disabled=index===plan.moves.length-1;
        play.hidden=practice;speedSelect.hidden=practice;
        practiceToggle.setAttribute('aria-pressed',String(practice));
        commandBox.hidden=practice;
        inputRow.hidden=!practice;entry.value='';
        entry.placeholder=isLayer?'填入图层名称':move.input?'照上方输入，再按回车':'留空，直接按回车';
        notice.textContent=practice?'在下方逐步练习。这里的输入只用来判对错。':'第 '+(index+1)+' / '+plan.moves.length+' 步　'+move.label;
        layers.disabled=!isLayer||!practice;
        if(isLayer&&practice)layers.value='';
        paint();
    }
    function submit(){
        if(!practice)return;
        const m=plan.moves[index];
        attempts++;
        if(!checkInput(m,entry.value)){
            notice.textContent='再试一次。'+(m.input?'这一步需要 '+m.input+'。':'应在空行按回车。')+'  '+m.label;
            entry.select();return;
        }
        successes++;
        const last=index===plan.moves.length-1;
        if(!last)go(index+1);
        notice.textContent=(last?'本幅跟画结束。':'输入正确，继续下一步。')+' 本轮答对 '+successes+' / '+attempts+' 次。';
        if(!last)entry.focus();
    }
    layers.onchange=()=>{if(practice){entry.value=layers.value;submit();}};
    entry.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submit();}};
    const help=element('details',undefined,'cadSetup');
    help.append(element('summary','第一次跟画，先准备 CAD'),note('1. 下载空白模板。在 CAD 中打开文件，进入模型空间。每个视图单独跟画，单位为毫米。'),
        note('2. 选择世界坐标系和俯视方向。使用默认的角度设置，关闭动态输入，坐标直接敲进命令行。'),
        note('3. 按 Esc 结束已有操作。线型、颜色、线宽选随层（ByLayer）。按步骤选图层，只输入高亮的一行，按回车确认。'),
        note('4. 浅蓝是参考底图，深色是已画部分，蓝色是本笔。可下载本笔完成图逐步比对。'));
    const files=bar(startFile,stepFile,single,combined,archive);
    if(model.sheet)files.append(action('展开 DXF',()=>save('展开图',blankEntities(model.sheet),false)));
    stage.append(bar(selectView,layers,overlay,center),block('experimentView drawPaper cadPaper',paper,header),commandBox,
        timeline.row,bar(prev,play,next,replay,speedSelect));
    side.append(help,selectStep,titleRow,detail,stepList,bar(practiceToggle),notice,inputRow,title('下载跟画图纸'),files,status);
    if(model.plan)side.append(note('本课跟画建筑的可见线和轮廓。原图的门扇示意、房名、填充与标注不计入。'));
    end(pause);load();
}
