import {element,action,download,pressed} from './ui.js';
import {title,note,bar,block,split,diagram,orbitControl,options,slider,choices} from './toolkit.js';
import {cutInfo,mm,viewName,lessonProjection} from './drawing.js';
import {show} from './scene.js';
import {cutTargets,sectionSample,compareSections,questionBank,makePaper,ledger} from './exercises.js';

function paintSample(canvas,sample,data=sample.pixels) {
    canvas.width=canvas.height=sample.res;
    canvas.getContext('2d').putImageData(new ImageData(data,sample.res,sample.res),0,0);
}

export function cuttingGame({model,root,end,payload={},open}){
    const {stage,side}=split(root),canvas=element('canvas');
    canvas.setAttribute('aria-label','当前剖切的三维预览，可旋转');
    const orbit=orbitControl(canvas,draw);
    const target=element('canvas'),actual=element('canvas');
    const comparison=element('strong','我的断面');
    const heading=element('strong',undefined,'toolMetric'),feedback=note(),value=element('span',undefined,'coordReadout');
    const all=cutTargets(model);
    let current=all.findIndex(c=>c.axis===payload.axis&&c.fraction===payload.fraction);
    let axis=0,fraction=.5,goal,display;
    const compare=action('比较断面',judge,'ts-button');
    const axes=choices([[0,'X'],[1,'Y'],[2,'Z']],axis,v=>{axis=v;refresh();});
    const seek=slider('剖切位置',1,999,500,x=>{fraction=x/1000;refresh(true);});
    const station=element('input');station.type='number';station.step='any';station.setAttribute('aria-label','剖切坐标，毫米');
    station.onchange=()=>{
        const f=(station.valueAsNumber-model.lo[axis])/model.size[axis];
        if(!Number.isFinite(f)||f<=0||f>=1){
            feedback.textContent='请输入 '+mm(model.lo[axis])+' 和 '+mm(model.hi[axis])+' mm 之间的坐标。';
            return;
        }
        fraction=f;seek.set(Math.round(f*1000));refresh();
    };
    function draw(fast=false){
        const cut=cutInfo(model,axis,fraction);
        show(canvas,model,orbit.value,{cut,zoom:.78},fast);
    }
    function refresh(fast=false){
        display=sectionSample(model,axis,fraction);
        draw(fast);
        paintSample(actual,display);
        comparison.textContent='我的断面';
        heading.textContent='剖切位置　'+'XYZ'[axis]+' = '+mm(display.cut.at)+' mm';
        value.textContent='XYZ'[axis]+' =';
        station.value=Number(display.cut.at.toFixed(5));
        feedback.textContent='目标和当前断面使用同一比例。改变方向和位置，比较外轮廓和空腔。';
        compare.disabled=!goal;
    }
    function judge(){
        const result=compareSections(goal,display);
        comparison.textContent='重叠比较';
        paintSample(actual,goal,result.pixels);
        feedback.textContent='重叠率 '+mm(result.ratio*100)+'%。'+(result.passed?
            '断面吻合。不同位置可能给出相同结果。':
            '绿色重合，红色缺少材料，蓝色多出材料。重叠率达到 98.5% 视为通过。');
        compare.disabled=true;
        ledger(model).record('cut',current,'剖切匹配 · 第 '+(current+1)+' 组',result.passed,
            {axis:goal.axis,fraction:goal.fraction});
    }
    function next(){
        for(let i=0;i<all.length;i++){
            current=(current+1)%all.length;
            const c=all[current], next=sectionSample(model,c.axis,c.fraction);
            if(next.area>0&&(!goal||!compareSections(goal,next).passed)){
                goal=next;break;
            }
        }
        if(!goal){feedback.textContent='当前模型的断面太薄，采样未能形成清晰的练习。请用剖切演示观察。';compare.disabled=true;return;}
        paintSample(target,goal);
        axis=(goal.axis+1)%3;fraction=.5;
        seek.set(500);pressed(axes,'choice',axis);refresh();
    }
    const reveal=action('演示一种解',()=>{
        if(!goal)return;
        axis=goal.axis;fraction=goal.fraction;
        seek.set(fraction*1000);pressed(axes,'choice',axis);refresh();
        compare.disabled=true;
        feedback.textContent='这是一种可行的切法。换个位置，试着保留同样的轮廓。';
    });
    stage.append(block('experimentView',canvas,heading),orbit.buttons,block('samplePair',
        block('sample',element('strong','目标断面'),target),block('sample',comparison,actual)));
    side.append(title('切出相同的断面'),note('先猜切面垂直于哪根轴，再把切面移到合适的位置。斜线表示切到的材料。'),
        axes,seek.row,bar(value,station,element('span','mm')),bar(compare,action('下一题',next)),
        feedback,bar(reveal,action('查看错题',()=>open('review'))));
    const observer=new ResizeObserver(()=>draw());
    observer.observe(canvas);end(()=>observer.disconnect());
    current--;if(current< -1)current=-1;
    next();
}

export function exam({model,root,end,payload={},open}){
    const {stage,side}=split(root),bank=questionBank(model);
    let level=0,n=5,questions=[],position=0,correct=0,entry;
    const read=element('strong',undefined,'toolMetric'),svg=diagram('作答参考投影'),feedback=note();
    const count=element('span',undefined,'coordReadout'),question=title(''),answers=block('examAnswers');
    const next=action('下一题',()=>{
        if(++position<questions.length)render();
        else finish();
    },'ts-button');
    const source=element('img');source.alt='题图参考';
    const toolbar=bar();
    const start=()=>{correct=position=0;questions=makePaper(bank,level,n,Date.now());render();};
    function render(){
        entry=questions[position];
        next.disabled=true;next.textContent=position===questions.length-1?'完成练习':'下一题';
        count.textContent='第 '+(position+1)+' / '+questions.length+' 题 · 已答对 '+correct+' 题';
        feedback.textContent='先看图，再选择最合适的答案。';
        question.textContent=entry.ask;
        answers.replaceChildren();
        for (const [i,choice] of entry.options.entries()){
            const b=action('ABCD'[i]+'　'+choice,()=>{
                const match=choice===entry.answer;
                correct+=Number(match);
                for(const [j,option] of [...answers.children].entries()){
                    option.disabled=true;
                    if(entry.options[j]===entry.answer)option.dataset.mark='right';
                }
                if(!match)b.dataset.mark='wrong';
                feedback.textContent=(match?'答对了。':'答案是 '+entry.answer+'。')+entry.why;
                ledger(model).record('paper',entry.id,entry.ask,match,{id:entry.id});
                next.disabled=false;
            });
            answers.append(b);
        }
        toolbar.replaceChildren();
        function look(view){
            const fromSheet=view==='sheet';
            read.textContent=fromSheet?'题图参考':viewName(model,view)+' · 模型投影';
            svg.toggleAttribute('hidden',fromSheet);source.hidden=!fromSheet;
            if(fromSheet)source.src=model.pages[0];
            else lessonProjection(svg,model,view);
            toolbar.dataset.viewing=view;
        }
        const views=['front','top',model.third?'right':'left'];
        for(const key of views)toolbar.append(action(viewName(model,key),()=>look(key)));
        if(model.pages?.length)toolbar.append(action('原图',()=>look('sheet')));
        look(entry.view||(model.pages?.length?'sheet':'front'));
    }
    function finish(){
        answers.replaceChildren();
        question.textContent='完成本组练习';
        count.textContent='答对 '+correct+' / '+questions.length+' 题';
        feedback.textContent=correct===questions.length?'本组全部答对。可以换个难度继续。':'打开错题本，按错误原因逐题重做。';
        next.disabled=true;
    }
    const settings=bar(options('难度',[[0,'综合'],[1,'基础优先'],[2,'识图优先'],[3,'进阶优先']],level,v=>level=+v),
        options('题数',[3,5,8,10].map(n=>[n,n+' 题']),n,v=>n=+v),action('重新组卷',start,'inlineLink'));
    stage.append(block('experimentView examView',svg,source,read),toolbar,
        note('图中以毫米为单位。外形尺寸为 '+model.size.map(mm).join(' × ')+'。可切换观察方向。'));
    side.append(settings,count,question,answers,feedback,bar(next,action('错题本',()=>open('review'))));
    const observer=new ResizeObserver(()=>{
        if(!svg.hasAttribute('hidden')&&toolbar.dataset.viewing)lessonProjection(svg,model,toolbar.dataset.viewing);
    });
    observer.observe(svg);end(()=>observer.disconnect());
    const retry=bank.find(q=>q.id===payload.id);
    if(retry){questions=[retry];render();}else start();
}

export function review({model,root,open,close,retryQuiz}){
    const book=ledger(model),wrap=block('reviewList'),stats=element('strong',undefined,'toolValue');
    let filter='wrong';
    const records=block('resultRows'),message=note();
    function refresh(){
        const all=book.entries().sort((a,b)=>String(b.time).localeCompare(String(a.time)));
        const sum=key=>all.reduce((n,r)=>n+r[key],0);
        stats.textContent='共作答 '+sum('attempts')+' 次，答对 '+sum('correct')+' 次，待复习 '+all.filter(r=>!r.solved).length+' 题';
        records.replaceChildren();
        for(const row of all.filter(r=>filter==='all'||(filter==='wrong'?!r.solved:r.wrong&&r.solved))){
            const retry=action('重做',()=>{
                if(row.task==='builtin'){close();retryQuiz(row.payload.position);}
                else if(['complete','cut','paper'].includes(row.task))open(row.task,row.payload);
            },'inlineLink');
            if(!['builtin','complete','cut','paper'].includes(row.task))retry.hidden=true;
            records.append(block('reviewRow',block('reviewText',element('strong',row.label),
                note((row.solved?'已答对':'待复习')+' · 尝试 '+row.attempts+' 次，错 '+row.wrong+' 次')),retry));
        }
        if(!records.childElementCount)records.append(note(filter==='wrong'?'本课暂无待复习的题。试试补视图、剖切挑战或随堂测验。':'本项暂无记录。'));
        message.textContent=book.local?'记录保存在当前浏览器里。清除网站数据或换浏览器会影响记录，请按需导出。':
            '浏览器无法保存进度，本次打开期间仍可使用。关闭前请导出记录。';
    }
    const clear=action('清空本课记录',()=>{
        if(clear.dataset.confirm!=='yes'){
            clear.textContent='确认清空本课记录';clear.dataset.confirm='yes';cancel.hidden=false;return;
        }
        book.clear();cancel.click();refresh();
    });
    const cancel=action('取消',()=>{clear.dataset.confirm='no';clear.textContent='清空本课记录';cancel.hidden=true;});
    cancel.hidden=true;
    wrap.append(title(model.name),stats,choices([['wrong','待复习'],['solved','已订正'],['all','全部记录']],filter,v=>{filter=v;refresh();}),
        records,message,bar(action('导出记录',()=>download(model.name+'-练习记录.json',
            JSON.stringify({format:'cad-progress/1',name:model.name,records:book.entries()},null,2)),'ts-button'),clear,cancel));
    root.append(wrap);refresh();
}
