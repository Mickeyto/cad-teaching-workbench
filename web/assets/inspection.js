import {basis, dot, screen, marker} from './scene.js';
import {mm} from './drawing.js';
import {add, mul, sub, corners, frameEdges, planeBox, distance, includedAngle, findCircle, circlePoint, measurePoint} from './space.js';
import {el, element, action, svgNode, download, pressed} from './ui.js';

/** 位置图在包围盒上显示实际的平面截交多边形。 */
export function slantedLocator(svg, model, cut) {
    const [u,v] = basis([0.62, 0.45]);
    const [w,h] = [svg.clientWidth,svg.clientHeight];
    const pts = corners(model);
    const extent = d => Math.max(...pts.map(p=>Math.abs(dot(sub(p,model.center),d))));
    const k = 0.405*Math.min(w/extent(u),h/extent(v));
    const project = p => [w/2 + k*dot(sub(p,model.center),u), h/2 - k*dot(sub(p,model.center),v)];
    const bounds = pts.map(project);
    svg.setAttribute('viewBox',[0,0,w,h]);
    svg.replaceChildren();
    for (const [i,j] of frameEdges()) {
        svg.append(svgNode('path',{d:'M'+bounds[i]+'L'+bounds[j],stroke:'#7891b0',fill:'none'}));
    }
    const poly=planeBox(model,cut);
    if (!poly.length) return;
    svg.append(svgNode('polygon',{points:poly.map(project).join(' '),stroke:'#c75a15',fill:'#f89b5066','stroke-width':2}));
    const mid=mul(poly.reduce(add),1/poly.length);
    const a=project(mid), b=project(add(mid,mul(cut.normal,cut.sign*h*0.26/k)));
    const t=Math.atan2(a[1]-b[1],a[0]-b[0]);
    svg.append(svgNode('path',{d:'M'+b+'L'+a,stroke:'#ac4613','stroke-width':2.5}));
    svg.append(svgNode('path',{d:'M0,0 L-9,-4 L-9,4Z',transform:'translate('+a+') rotate('+(t*180/Math.PI)+')',fill:'#ac4613'}));
}

export function checkRow(row, value) {
    if (value === null || !Number.isFinite(value)) return 'review';
    return Math.abs(row.actual-value)>row.tolerance+1e-7 ||
        row.chain.length && Math.abs(row.chain.reduce((a,b)=>a+b,0)-value)>row.tolerance+1e-7
        ? 'conflict' : row.source === 'marked' ? 'ok' : 'review';
}

export class Inspector {
    constructor(refresh, variant) {
        this.refresh=refresh;
        this.variant=variant;
        this.type='distance';
        this.points=[];
        for(const button of el('measureTools').querySelectorAll('button')) button.onclick=()=>{
            this.type=button.dataset.measure;
            pressed(el('measureTools'),'measure',this.type);
            this.reset();
        };
        el('clearRuler').onclick=()=>this.reset();
        el('rulerUndo').onclick=()=>{this.points.pop();this.rim=null;this.update();this.refresh();};
        el('precision').onchange=()=>this.reset();
        el('ringList').onchange=()=>{
            this.rim=this.model.circles[+el('ringList').value];
            this.update();this.refresh();
        };
        el('variantList').onchange=()=>variant(+el('variantList').value);
        el('saveChecks').onclick=()=>{
            const spec=structuredClone(this.model.spec);
            el('checkRows').querySelectorAll('input').forEach((field,i)=>{
                if(Number.isFinite(field.valueAsNumber) && field.valueAsNumber!==spec.dimension_checks[i].value) {
                    spec.dimension_checks[i].value=field.valueAsNumber;
                    spec.dimension_checks[i].source='marked';
                }
            });
            download(this.model.name+'-复核.json',JSON.stringify(spec,null,2));
        };
    }
    load(model, original, variantIndex) {
        this.model=model;
        this.points=[];
        this.rim=null;
        const list=el('ringList');
        list.replaceChildren(new Option('在模型上点圆边，或在此选择','-1'));
        for(const [i,c] of (model.circles||[]).entries()) {
            list.add(new Option('Ø'+mm(2*c.radius)+'　圆心 ('+c.center.map(mm).join(', ')+')',String(i)));
        }
        const variants=el('variantList');
        variants.replaceChildren(new Option('原图尺寸','-1'));
        for(const [i,v] of (original.variants||[]).entries()) {
            variants.add(new Option(v.label+'　'+mm(v.base)+' → '+mm(v.value)+' mm',String(i)));
        }
        variants.value=String(variantIndex);
        el('variantPanel').hidden=!original.variants?.length;
        const delta=original.volume ? 100*(model.volume/original.volume-1) : 0;
        el('variantEffect').textContent=variantIndex<0?'切换尺寸，观察实体和三视图的变化。'
            :'与原模型相比，体积变化 '+(delta>0?'+':'')+mm(delta)+'%。选择原图尺寸即可还原。';
        this.update();
        this.checks();
    }
    checks() {
        const root=el('checkRows'), dimensions=this.model.dimensions || [];
        root.replaceChildren();
        el('saveChecks').hidden=!dimensions.length;
        if (!dimensions.length) {
            root.append(element('p','本模型没有独立录入的原图读数。可用测量工具对照图纸核实。','subtle'));
            return;
        }
        const kinds={marked:'原图',estimated:'估读',assumed:'假设',unclear:'待辨认'};
        for(const row of dimensions) {
            const item=element('div',undefined,'checkRow');
            const field=element('input');
            field.type='number';field.step='any';field.value=row.value??'';
            field.setAttribute('aria-label',row.name+'的图上读数');
            const result=element('strong');
            const text=element('span',row.name);
            text.append(element('small',kinds[row.source]+' · 模型 '+mm(row.actual)));
            item.append(text,field,result);
            if(row.chain.length) item.append(element('small','尺寸链　'+row.chain.map(mm).join(' + ')+' = '+mm(row.chain.reduce((a,b)=>a+b,0))));
            const compare=()=>{
                const status = checkRow(row,field.valueAsNumber);
                result.textContent=({ok:'相符',review:'待核',conflict:'冲突'})[status];
                result.dataset.status=status;
            };
            field.oninput=compare;
            compare();
            root.append(item);
        }
        root.append(element('p','输入框只修订读数，不会改动实体。可导出复核后的规格，交给技能核对尺寸并重新建模。','subtle'));
    }
    reset() {
        this.rim=null;this.points=[];this.update();this.refresh();
    }
    update() {
        const circle=this.type==='diameter';
        el('precisionLabel').hidden=circle;
        el('ringList').hidden=!circle || !this.model.circles?.length;
        el('ringList').value=String(this.model.circles?.indexOf(this.rim)??-1);
        const p=this.points.map(q=>q.p);
        const live=el('measurement');
        let tip=({distance:'依次点选两个位置',angle:'依次点选起点、角顶点、终点',diameter:'点选模型上的完整圆边'})[this.type];
        if (circle && !this.model.circles?.length) tip='当前模型没有可识别的完整圆边';
        if(this.rim) tip='Ø '+mm(this.rim.radius*2)+' mm';
        if(p.length===2 && this.type==='distance') tip=mm(distance(...p))+' mm';
        if(p.length===3) {
            const a=includedAngle(...p);
            tip=a===null?'点位重合，请撤销重选':mm(a)+'°';
        }
        live.textContent=tip;
        const out=el('sampleList');
        out.replaceChildren();
        const lines=this.rim ? [{p:this.rim.center,kind:'圆心'}] : this.points;
        lines.forEach(({p,kind},i)=>out.append(element('li','ABC'[i]+'　'+kind+'　('+p.map(mm).join(', ')+')')));
        el('rulerUndo').disabled=!p.length&&!this.rim;
    }
    pick(frame,x,y) {
        if(this.type==='diameter') {
            this.rim=findCircle(this.model,frame,x,y);
            this.update();
            if(!this.rim) el('measurement').textContent='请靠近圆边点选';
            return;
        }
        const value=measurePoint(this.model,frame,x,y,el('precision').value);
        if(!value) {
            el('measurement').textContent=el('precision').value==='center'?'请靠近圆口点选':'请点选模型表面';
            return;
        }
        if(this.points.length===(this.type==='distance'?2:3)) this.points=[];
        this.points.push(value);
        this.update();
    }
    paint(svg,frame) {
        svg.replaceChildren();
        const w=frame.w/frame.ratio,h=frame.h/frame.ratio;
        const project=p=>screen(this.model,frame.cam,p).slice(0,2).map(q=>q/frame.ratio);
        svg.setAttribute('viewBox',[0,0,w,h]);
        let ps=this.points.map(v=>v.p);
        if(this.rim) {
            const ring=Array.from({length:97},(_,i)=>circlePoint(this.rim,Math.PI*i/48));
            svg.append(svgNode('polyline',{points:ring.map(project).join(' '),class:'ringOutline'}));
            let idx=0;
            for(let j=1;j<48;j++){
                if(distance(project(ring[j]),project(ring[j+48]))>distance(project(ring[idx]),project(ring[idx+48]))) idx=j;
            }
            ps=[ring[idx],ring[idx+48]];
        }
        if(ps.length>1) {
            const points=ps.map(project).join(' ');
            svg.append(svgNode('polyline',{points,class:'rulerShadow'}),svgNode('polyline',{points}));
        }
        for(const [i,p] of ps.entries()) {
            const [x,y]=project(p),hidden=marker(this.model,frame,p).hidden;
            svg.append(svgNode('circle',{cx:x,cy:y,r:5,fill:hidden?'white':'#db5412'}));
            if(!this.rim)svg.append(svgNode('text',{x:x+10,y:y-9},'ABC'[i]));
        }
    }
}
