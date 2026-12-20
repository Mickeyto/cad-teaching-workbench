import {element, action, svgNode} from './ui.js';
import {mm} from './drawing.js';
import {add, rad} from './space.js';
import {show, dot} from './scene.js';
import {blue, amber, green, ink, bar, block, title, note, split, slider, animation, orbitControl,
    diagram, fit2d, projector, line, tag, pin, choices} from './toolkit.js';
import {descriptive, arcSamples, obliqueEllipse, cylinderIntersections, curveVisible, projectionsOf,
    inverseSolutions, sameOutline, voxelBody} from './geometry.js';

function smallFrame(svg,points,label,offset=0,w=310,h=162){
    const fit=fit2d(points,w,h-15,22);
    tag(svg,[offset+13,18],label,ink,13,'start');
    return p=>add(fit(p),[offset,18]);
}

function vectorExercise({end,model},side,paper,mini,orbit,readout){
    const [a,b,c]=structuredClone(model.geometry?.points||[[15,15,15],[60,47,50],[18,51,6]]);
    const low=Math.min(0,...a,...b,...c), high=Math.max(1,...a,...b,...c);
    const scale=model.geometry?1.12*(high-low):80;
    const lower=low, upper=low+scale;
    const origin=[lower,lower,lower];
    const xyz=p=>p.map(x=>lower+x*scale/80);
    const frame=Array.from({length:8},(_,i)=>[0,1,2].map(k=>i&(1<<k)?upper:lower));
    let t=0;
    function refresh(){
        const value=descriptive(a,b,c,t), d=value.rotated;
        paper.replaceChildren();
        const p=projector(orbit.value,[...frame,b,d]);
        for(const plane of [[0,1,3,2,0],[2,3,7,6,2]]) {
            line(paper,plane.map(i=>p(frame[i])),'#9bb1ca',1,false,'#e6effb88');
        }
        for(const [axis,name] of [[[84,0,0],'X'],[[0,65,0],'Y'],[[0,0,74],'Z']]){
            line(paper,[p(origin),p(xyz(axis))],'#7690b2',1.3);
            tag(paper,add(p(xyz(axis)),[0,-8]),name);
        }
        for(const q of [a,d,c]){
            const v=[q[0],upper,q[2]],h=[q[0],q[1],lower];
            line(paper,[p(v),p(q),p(h)],'#7290ae',1,true);
            pin(paper,p(v),null,green);pin(paper,p(h),null,green);
        }
        line(paper,[a,b,c,a].map(p),blue,1.6,false,'#377ad42b');
        line(paper,[a,b].map(p),blue,3.2);
        if(t>0) {
            line(paper,arcSamples(36,i=>p(value.end(i*t))),amber,1.6,true);
            line(paper,[a,d].map(p),amber,3);
            pin(paper,p(d),'B₁',amber);
        }
        [a,b,c].forEach((q,i)=>pin(paper,p(q),'ABC'[i]));
        mini.replaceChildren();
        const views=[['正面投影',q=>[q[0],q[2]]],['水平投影',q=>[q[0],q[1]]]];
        for(const [i,[name,map]] of views.entries()){
            const pts=[a,b,c,d].map(map), q=smallFrame(mini,[...pts,[lower,lower],[upper,upper]],name,i*204,204,163);
            line(mini,[...pts.slice(0,3),pts[0]].map(q),blue,1.6,false,'#336ad21e');
            if(t>0)line(mini,[q(pts[0]),q(pts[3])],amber,2.2);
            pts.slice(0,3).forEach((k,j)=>pin(mini,q(k),'ABC'[j]+(i?'':'′')));
        }
        const r=smallFrame(mini,value.auxiliary,'辅助立面 · 实长',408,204,163);
        const [start,finish]=value.auxiliary.map(r);
        line(mini,[start,[finish[0],start[1]],finish],'#7e95af',1.3,true);
        line(mini,[start,finish],green,2.8);
        pin(mini,start,'A',green);pin(mini,finish,'B',green);
        tag(mini,[510,157],mm(value.trueLength)+' mm',green);
        readout.textContent='AB 实长 '+mm(value.trueLength)+' mm';
        info.textContent='原正面投影 '+mm(value.apparent)+' mm，旋转后 '+mm(Math.hypot(d[0]-a[0],d[2]-a[2]))+
            ' mm。线段相对水平面的倾角为 '+mm(value.elevation)+'°。';
        formula.textContent='投影面换成平行于 AB 的铅垂面，可见实长。'+
            (value.plane?'原点到平面 ABC 的距离为 '+mm(value.planeDistance)+' mm。':'三点共线，无法确定唯一平面。');
    }
    const info=note(),formula=note();
    const anim=animation(end,x=>{t=x;refresh();},3600,0,'旋转求实长');
    side.append(title('改变点 B 的位置'),note('三角形 ABC 表示一个平面。拖动滑块后，先比较下方两幅投影中 AB 的长度。'),
        note('A ('+a.join(', ')+')，C ('+c.join(', ')+')。'),
        ...['X','Y','Z'].map((key,i)=>slider('B 的 '+key,lower,upper,b[i],v=>{b[i]=v;refresh();},' mm',model.geometry?'any':1).row),
        title('绕过 A 的竖轴转动'),anim.root,info,formula);
    return refresh;
}

/** 给两个端圆及可见母线着色，保留被遮挡部分供作图。 */
function cylinder(svg,p,axis,radius,half,offset,color) {
    const pos=(x,t)=>axis==='z'?[radius*Math.cos(t),radius*Math.sin(t),x]:
        [x,offset+radius*Math.cos(t),radius*Math.sin(t)];
    const normal=p.normal;
    const phi=axis==='z'?Math.atan2(normal[1],normal[0]):Math.atan2(normal[2],normal[1]);
    const arc=(x,span)=>arcSamples(72,i=>p(pos(x,phi+span+(i-.5)*Math.PI)));
    const near=(axis==='z'?normal[2]:normal[0])>=0?half:-half;
    const rim1=arc(-near,0),rim2=arc(near,0);
    line(svg,[...rim1,...rim2.slice().reverse(),rim1[0]],color,1.1,false,color+'17');
    line(svg,arc(-near,Math.PI),color,1.1,true);
    line(svg,[...rim2,...arc(near,Math.PI)],color,1.6,false,color+'14');
    const center=x=>axis==='z'?[0,0,x]:[x,offset,0];
    line(svg,[-half*1.05,half*1.05].map(x=>p(center(x))),'#647a97',1,true);
}

function curves({id,end,model},side,paper,mini,orbit,readout){
    const single=id==='sectionCurve';
    const config=model.geometry||{};
    let radius=config.second_radius??19,offset=config.offset??0,tilt=config.tilt??34,t=1;
    const R=config.radius??26, half=single?(config.height??106)/2:Math.max(R,radius)*2;
    const M=Math.max(half,R*1.3);
    const info=note(),equation=note();
    function refresh(){
        paper.replaceChildren();mini.replaceChildren();
        const extent=single?half:Math.max(half,radius*1.3);
        const bounds=[];
        for(const x of [-R,R])for(const y of [-R,R])for(const z of [-extent,extent])bounds.push([x,y,z]);
        if(!single)for(const x of [-M,M])for(const y of [offset-radius,offset+radius])for(const z of [-radius,radius])bounds.push([x,y,z]);
        const p=projector(orbit.value,bounds,480,360,37);
        cylinder(paper,p,'z',R,extent,0,blue);
        let curves,visible,point;
        if(single){
            const e=obliqueEllipse(R,tilt,half*2,offset);
            const plane=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y])=>[x*1.2*R,y*1.2*R,x*1.2*R*e.k+offset]);
            line(paper,plane.map(p),green,1.2,false,'#08998126');
            curves=[e.points];
            visible=q=>dot([q[0],q[1],0],p.normal)>=0;
            point=e.point(t*2*Math.PI);
            readout.textContent=(tilt?'椭圆':'圆')+'　'+mm(e.major)+' × '+mm(e.minor)+' mm';
            info.textContent='切面倾角 '+mm(tilt)+'°。短轴等于圆柱直径 '+mm(2*R)+' mm，长轴为 '+mm(2*R)+' / cos('+mm(tilt)+'°)。';
            equation.textContent='切面经过 Z = '+offset+' mm，斜率为 '+mm(e.k)+'。取圆柱上一条竖直母线，和切面相交就得到一个点。';
            const project3=q=>[q[0]/Math.cos(tilt*rad),q[1]];
            const u=smallFrame(mini,[[-e.major/2,-R],[e.major/2,R]],'沿法向看 · 实形',408,204,163);
            line(mini,e.points.map(project3).map(u),amber,2.4,false,'#d96b2020');
            line(mini,[[0,-R],[0,R]].map(u),ink,1,true);
            line(mini,[[-e.major/2,0],[e.major/2,0]].map(u),ink,1,true);
            pin(mini,u(project3(point)),null,amber);
        }else{
            cylinder(paper,p,'x',radius,M,offset,green);
            const data=cylinderIntersections(R,radius,offset);
            curves=data.branches;
            visible=q=>curveVisible(q,p.normal,offset);
            point=curves[3]?.[Math.round(120*t)]||data.tangent;
            readout.textContent=data.tangent?'两柱外切':!curves.length?'两柱相离':
                '公共范围　Y = '+mm(data.low)+' 至 '+mm(data.high)+' mm';
            info.textContent=!curves.length?'移动横柱靠近竖柱，观察从相离、相切到相交的变化。':
                '在同一 Y 值上，分别求出竖柱上的 X 和横柱上的 Z。正负号不同，就能找到对称的点。';
            equation.textContent='竖柱　x² + y² = '+mm(R**2)+'。横柱　(y '+(offset<0?'+':'−')+' '+mm(Math.abs(offset))+')² + z² = '+mm(radius**2)+'。';
            const q=smallFrame(mini,[[-offset-radius,-radius],[-offset+radius,radius]],'左视图',408,204,163);
            line(mini,arcSamples(80,i=>q([-offset-radius*Math.cos(i*2*Math.PI),radius*Math.sin(i*2*Math.PI)])),green,1.4);
            for(const path of curves)line(mini,path.map(v=>q([-v[1],v[2]])),amber,2.2);
            if(point)pin(mini,q([-point[1],point[2]]),null,amber);
        }
        const n=single?240:120;
        for(const path of curves){
            for(let i=1;i<=Math.floor(n*t);i++){
                const bright=visible(path[i]);
                if(bright||i%5<3)line(paper,[p(path[i-1]),p(path[i])],bright?amber:'#cb794a',bright?3.6:1.6);
            }
        }
        if(point){
            pin(paper,p(point),'P',amber);
            coords.textContent='P  ('+point.map(mm).join(', ')+') mm';
        }else coords.textContent='无公共点';
        for(const [i,[label,x,y]] of [['正面投影',0,2],['水平投影',0,1]].entries()) {
            const q=smallFrame(mini,bounds.map(v=>[v[x],v[y]]),label,i*204,204,163);
            if(!i)line(mini,[[-R,-extent],[R,-extent],[R,extent],[-R,extent],[-R,-extent]].map(q),blue,1.3);
            else line(mini,arcSamples(80,k=>q([R*Math.cos(k*2*Math.PI),R*Math.sin(k*2*Math.PI)])),blue,1.4);
            if(!single) {
                const lo=(i?offset:0)-radius, hi=lo+2*radius;
                line(mini,[[-M,lo],[M,lo],[M,hi],[-M,hi],[-M,lo]].map(q),green,1.2);
            }
            for(const path of curves)line(mini,path.slice(0,Math.floor(n*t)+1).map(v=>q([v[x],v[y]])),amber,2.3);
            if(point)pin(mini,q([point[x],point[y]]),null,amber);
        }
    }
    const coords=element('strong',undefined,'toolValue');
    const anim=animation(end,x=>{t=x;refresh();},5600,1,'逐点作图');
    const slopeLimit=Math.atan(half/R)/rad;
    const far=Math.ceil(Math.max(Math.abs(offset),R*2.2+radius));
    const height=slider(single?'切面高度':'横柱偏心',single?-half:-far,single?half:far,offset,v=>{
        if(single) {
            const max=Math.max(0,half-R*Math.abs(Math.tan(tilt*rad)));
            v=Math.max(-max,Math.min(max,v));
        }
        offset=Number(v.toFixed(5));if(single&&Math.abs(offset)>Math.abs(v))offset=v;
        height.set(offset);refresh();
    },' mm',model.geometry?'any':1);
    const angle=single?slider('倾角',-slopeLimit,slopeLimit,tilt,v=>{
        tilt=Math.round(v*10)/10;
        const limit=Math.atan((half-Math.abs(offset))/R)/rad;
        tilt=Math.min(limit,Math.max(-limit,tilt));
        angle.set(tilt);refresh();
    },'°','any'):slider('横柱半径',Math.min(Math.max(Math.floor(R/5),R/10),radius),Math.max(R,radius),radius,v=>{radius=v;refresh();},' mm',model.geometry?'any':1);
    side.append(title(single?'斜切一根圆柱':'两根圆柱正交'),note(single?'从水平切面开始，缓慢增大倾角。高度从圆柱中心算起，范围随倾角限制在两个端面内。':
        '蓝色竖柱半径为 '+mm(R)+' mm。改变绿色横柱的半径和偏心距，观察交线何时断开。'),
        angle.row,height.row,
        title('交线上的点'),anim.root,coords,info,equation);
    return refresh;
}

function inverse({stage,side,end,model}) {
    let grid=[[3,2,0],[1,1,2]],useLeft=false,index=0;
    const target=model.geometry||projectionsOf(grid), holder=block('experimentView'),canvas=element('canvas');
    if(model.geometry){
        useLeft=Boolean(target.left);
        grid=inverseSolutions(target,useLeft)[0];
    }
    canvas.setAttribute('aria-label','反求的方格体，可拖动旋转');
    const text=element('strong',undefined,'toolMetric'),mini=diagram('已知轮廓',612,165);
    const count=note(),result=note(),board=block('heightBoard');
    const orbit=orbitControl(canvas,paint);
    let body=voxelBody(grid);
    function paint(fast=false){show(canvas,body,orbit.value,{zoom:.78},fast);}
    function refresh(){
        body=voxelBody(grid);paint();
        for(const b of board.children) b.textContent=String(grid[b.dataset.y][b.dataset.x]||'·');
        const candidates=inverseSolutions(target,useLeft);
        const current=projectionsOf(grid);
        const ok=sameOutline(target.front,current.front)&&(!useLeft||sameOutline(current.left,target.left));
        count.textContent='按已知轮廓和占地，共有 '+candidates.length+' 种贴地叠法。每列最多 3 块。';
        text.textContent='当前使用 '+grid.flat().reduce((a,b)=>a+b)+' 块';
        result.textContent=ok?'符合已知轮廓。可以试着减少一块，看哪些投影会变化。':
            !sameOutline(target.front,current.front)?'主视轮廓不同。请检查每列最高的方格。':'左视轮廓不同。请对照前后两排。';
        mini.replaceChildren();
        for(const [k,label] of ['主视轮廓','俯视占地','左视轮廓'].entries()){
            tag(mini,[102+204*k,21],k===2&&!useLeft?'左视 · 待推断':label);
            const map=rows=>Array.from({length:3},(_,i)=>rows.map(v=>Number(3-i<=v)));
            const a=[map(target.front),target.top,map(target.left||current.left)][k];
            const b=[map(current.front),current.top,map(current.left)][k];
            const rect=(i,j,color)=>mini.append(svgNode('rect',{x:102+204*k+34*(j-a[0].length/2),y:93+34*(i-a.length/2),width:32,height:32,
                stroke:'#93abd0',rx:2,fill:color}));
            a.forEach((row,i)=>row.forEach((v,j)=>{
                const filled=k===2&&!useLeft?b[i][j]:v;
                rect(i,j,k===2&&!useLeft?(filled?'#d8e2f0':'white'):b[i][j]!==v?'#ffbb92':v?'#6997df':'white');
            }));
        }
    }
    function choose(n){
        const list=inverseSolutions(target,useLeft);
        index=(n+list.length)%list.length;
        grid=list[index];refresh();
    }
    board.style.gridTemplateColumns='repeat('+grid[0].length+',1fr)';
    for(let y=grid.length-1;y>=0;y--)for(let x=0;x<grid[0].length;x++){
        const b=action('',()=>{grid[y][x]=grid[y][x]%3+1;refresh();});
        b.dataset.x=x;b.dataset.y=y;b.disabled=!grid[y][x];
        b.setAttribute('aria-label',(y?'后':'前')+'排第 '+(x+1)+' 列高度');
        board.append(b);
    }
    holder.append(canvas,text);
    stage.append(holder,orbit.buttons,mini);
    side.append(title('从平面轮廓反求方格体'),note('每个着色的俯视格至少放一块，不能悬空。图中只给出外轮廓和占地，假设各层都是相同方块。'),
        target.left?choices([['two','两幅图'],['three','再给左视图']],useLeft?'three':'two',v=>{useLeft=v==='three';index=0;refresh();}):note('左视轮廓由当前叠法推算。'),
        count,title('点格子调整高度'),note('上排靠后，下排靠前。橙色表示与已知条件不符。'),board,
        result,bar(action('上一种解',()=>choose(index-1)),action('看另一种解',()=>choose(index+1),'ts-button')));
    refresh();
    const observer=new ResizeObserver(()=>paint());
    observer.observe(canvas);end(()=>observer.disconnect());
}

export function geometryLab(ctx) {
    const {stage,side}=split(ctx.root);
    if(ctx.model.geometry){
        side.append(title(ctx.model.name),...ctx.model.notes.map(note));
        if(ctx.model.pages?.length)side.append(action('返回查看原题',ctx.close,'inlineLink'));
    }
    if(ctx.id==='inverse')return inverse({...ctx,stage,side});
    const paper=diagram('三维关系，可拖动旋转或使用方向键'),mini=diagram('对应投影',612,170);
    const readout=element('strong',undefined,'toolMetric');
    let refresh;
    const orbit=orbitControl(paper,()=>refresh(),ctx.id==='space'?[.35,.38]:undefined);
    stage.append(block('experimentView',paper,readout),orbit.buttons,mini);
    refresh=(ctx.id==='space'?vectorExercise:curves)(ctx,side,paper,mini,orbit,readout);
    refresh();
}
