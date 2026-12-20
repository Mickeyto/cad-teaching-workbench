import {element,action,svgNode,download} from './ui.js';
import {block,title,note,split,bar,choices,options,diagram,blue,amber,ink,line,pin,tag} from './toolkit.js';
import {distance} from './space.js';
import {viewName,mm} from './drawing.js';
import {gradeDrawing,controlPoints,pointText,drawFromPoints,gradeSummary,describeEntity} from './vector.js';
import {layout,paintVector,overlay,referencePair,crosshair,pointerPosition} from './vector-ui.js';
import {omissions,viewKeys,ledger} from './exercises.js';

const levels={easy:'补两笔',medium:'补一半',hard:'整图重画'};
const types={line:'直线',circle:'圆',arc:'圆弧'};
export function completion({model,root,payload={},open}){
    const views=viewKeys(model);
    let view=views.includes(payload.view)?payload.view:views[2],level=Object.hasOwn(levels,payload.level)?payload.level:'easy';
    let seed=Number.isSafeInteger(payload.seed)?payload.seed:17;
    const {stage,side}=split(root);
    const other=diagram('已知的两个视图',600,178),paper=diagram('补全视图。在参考点处点击绘图',600,400);
    const caption=element('strong',undefined,'toolMetric'), counter=element('span'),hint=note(),feedback=note();
    let mode='line',style='visible',active=[],made=[],grade,p,pts,task,ghost,clue,dirty=true;
    const snap=element('input');snap.type='checkbox';snap.checked=true;
    const label=element('label',undefined,'snapToggle');label.append(snap,document.createTextNode('显示并吸附参考点'));
    const entry=element('input');entry.type='text';entry.placeholder='X, Y 例如 27, 30';
    entry.setAttribute('aria-label','输入平面坐标');
    const cursor=element('span','单位 mm','coordReadout');
    const undo=action('撤销',()=>{if(active.length)active.pop();else made.pop();changed();});
    const judge=action('提交判图',submit,'ts-button');
    const tips=action('提示一笔',()=>{
        const result=gradeDrawing(task.missing,made,.01);
        clue=result.rows.find(r=>r.status!=='ok'&&r.expected)?.expected;
        hint.textContent=clue?'对照这条线。'+describeEntity(clue):'缺线已补齐，请检查有没有多画。';
        paint();
    });
    function load(){
        task=omissions(model,view,level,seed);
        pts=task.all.flatMap(controlPoints);
        p=layout(task.all,600,400,58);
        caption.textContent=viewName(model,view)+' · 待补 '+task.missing.length+' 笔';
        referencePair(other,model,views.filter(k=>k!==view));
        active=[];made=[];entry.value='';ghost=null;changed();
    }
    function changed(){
        dirty=true;grade=null;clue=null;
        feedback.textContent='实线与虚线分别判定。允许反向或分段绘制直线，比较阈值为 0.01 mm。';
        hint.textContent=mode==='line'?'依次选起点、终点。':mode==='circle'?'先选圆心，再选圆周上一点。':'按圆心、起点、终点方向选三点，圆弧逆时针绘制。';
        paint();
    }
    function paint(){
        paper.replaceChildren();
        undo.disabled=!(active.length||made.length);
        counter.textContent='已画 '+made.length+' 笔';
        judge.disabled=!dirty||Boolean(active.length);
        for(const e of task.given)paintVector(paper,e,p,ink);
        if(grade)overlay(paper,grade,p);
        else {
            for(const e of made)paintVector(paper,e,p,blue,2.6);
            if(snap.checked)for(const q of pts)paper.append(svgNode('circle',{cx:p(q)[0],cy:p(q)[1],r:3.9,fill:'#fff',stroke:'#79a0cc','stroke-width':1.7}));
            if(clue)paintVector(paper,clue,p,amber,3);
        }
        if(ghost&&!grade){
            const q=p(ghost);
            line(paper,[[15,q[1]],[585,q[1]]],'#91abcd',1,true);
            line(paper,[[q[0],14],[q[0],386]],'#91abcd',1,true);
            if(active.length){
                try{
                    const preview=drawFromPoints(mode,style,[...active,ghost]);
                    if(preview)paintVector(paper,preview,p,blue,1.6);
                    else line(paper,[p(active[0]),q],blue,1.4,true);
                }catch{}
            }
            crosshair(paper,q,blue,10);
        }
        active.forEach((q,i)=>pin(paper,p(q),'ABC'[i],amber));
        tag(paper,[20,385],'X →   Y ↑    mm',ink,14,'start');
    }
    function mouse(e){
        const where=pointerPosition(paper,e);
        let point=p.inverse(where).map(x=>Math.round(x*100)/100);
        if(snap.checked){
            let least=16;
            for(const q of pts){const d=distance(where,p(q));if(d<least){point=q;least=d;}}
        }
        cursor.textContent='X '+mm(point[0])+'　Y '+mm(point[1]);
        return point;
    }
    function plot(q){
        if(q.length!==2||q.some(v=>!Number.isFinite(v)||Math.abs(v)>1e7)){
            hint.textContent='请填写以逗号分开的两个数。';return;
        }
        const [x,y]=p(q);
        if(x<0||x>600||y<0||y>400){hint.textContent='该点在纸面外，请检查毫米坐标。';return;}
        try {
            const points=[...active,q];
            const item=drawFromPoints(mode,style,points);
            if(item){made.push(item);active=[];}else active=points;
            if(made.length>800){made.pop();throw new Error('此练习最多记录 800 笔，请先撤销。');}
            entry.value='';ghost=null;changed();
        }catch(error){hint.textContent=error.message;}
    }
    paper.onpointermove=e=>{if(e.pointerType!=='touch'){ghost=mouse(e);paint();}};
    paper.onpointerleave=()=>{ghost=null;paint();};
    paper.onclick=e=>plot(mouse(e));
    const send=()=>plot(entry.value.trim().split(/[，,\s]+/).filter(Boolean).map(Number));
    entry.onkeydown=e=>{if(e.key==='Enter')send();};
    snap.onchange=paint;
    function submit(){
        grade=gradeDrawing(task.missing,made,.01);
        dirty=false;ghost=null;clue=null;
        const name=viewName(model,view)+' · '+levels[level];
        ledger(model).record('complete',view+level+seed,name,grade.passed,{view,level,seed});
        feedback.textContent=gradeSummary(grade)+(grade.passed?'。回到三维模型，解释每条虚线的来源。':
            '。绿色正确，红色漏画或目标位置，蓝色多画，橙色需要修改。');
        paint();
    }
    const pick=options('补哪一幅视图',views.map(v=>[v,viewName(model,v)]),view,v=>{view=v;load();});
    stage.append(other,block('experimentView drawPaper',paper,caption),bar(cursor,counter,undo,action('清空',load)));
    side.append(title('补全缺失的轮廓'),bar(pick,action('换题',()=>{seed++;load();})),
        choices(Object.entries(levels),level,x=>{level=x;load();}),
        choices(Object.entries(types),mode,x=>{mode=x;active=[];changed();}),
        choices([['visible','实线'],['hidden','虚线']],style,x=>{style=x;changed();}),label,hint,
        block('pointInput',entry,action('取点',send,'inlineLink')),bar(judge,tips),feedback,
        bar(action('导出作答',()=>download(model.name+'-'+viewName(model,view)+'-作答.json',JSON.stringify({
            format:'cad-worksheet/1',name:model.name,view,units:'mm',entities:[...task.given,...made]
        },null,2))),action('查看错题',()=>open('review'))));
    if(model.plan)side.append(note('本题练习建筑轮廓，门扇开启符号、文字和填充不计分。'));
    load();
}
