import {dot, prepare} from './scene.js';
import {add, sub, cross, length, unit, rad} from './space.js';

/** 绕过 A 的铅垂轴旋转 AB，直至与正投影面平行。 */
export function descriptive(a,b,c,amount=1) {
    const d=sub(b,a), r=Math.hypot(d[0],d[1]), theta=Math.atan2(d[1],d[0]);
    const end=t=>add(a,[r*Math.cos(theta*(1-t)),r*Math.sin(theta*(1-t)),d[2]]);
    const n=cross(d,sub(c,a));
    const plane=length(n)<1e-8?null:unit(n);
    return {
        a,b,c,rotated:end(amount),end,plane,angle:theta/rad,trueLength:length(d),
        apparent:Math.hypot(d[0],d[2]), elevation:Math.atan2(d[2],r)/rad,
        auxiliary:[[0,0],[r,d[2]]], planeDistance:plane?Math.abs(dot(a,plane)):null,
    };
}

export function arcSamples(count,fn){
    return Array.from({length:count+1},(_,i)=>fn(i/count));
}

/** 有限圆柱的完整截交线。超过端面时明确拒绝以完整椭圆代替。 */
export function obliqueEllipse(radius, tilt, height, offset=0) {
    if(!(radius>0&&height>0&&Math.abs(tilt)<90))throw new Error('圆柱尺寸或角度超出范围。');
    const k=Math.tan(tilt*rad);
    if(Math.abs(offset)+Math.abs(k*radius)>height/2+1e-8)throw new Error('截面穿过端面，需要分段求交。');
    const point=t=>[radius*Math.cos(t),radius*Math.sin(t),offset+k*radius*Math.cos(t)];
    return {k,point,points:arcSamples(240,t=>point(t*2*Math.PI)),minor:2*radius,
        major:2*radius/Math.cos(tilt*rad), normal:unit([-k,0,1])};
}

/** 两圆柱轴分别平行 Z、X。按各自圆截面的公共 y 区间构造四个解析分支。 */
export function cylinderIntersections(R,r,offset) {
    if(!(R>0&&r>0))throw new Error('圆柱半径必须为正。');
    const low=Math.max(-R,offset-r), high=Math.min(R,offset+r);
    if(high<low)return {low,high,branches:[],tangent:null};
    if(high===low)return {low,high,branches:[],tangent:[0,low,0]};
    const branches=[];
    for(const sx of [-1,1]) for(const sz of [-1,1]) {
        branches.push(arcSamples(120,t=>{
            // 余弦分布使端点附近变化最快的位置也能细分。
            const y=low+(high-low)*(1-Math.cos(t*Math.PI))/2;
            return [sx*Math.sqrt(Math.max(0,R*R-y*y)),y,sz*Math.sqrt(Math.max(0,r*r-(y-offset)**2))];
        }));
    }
    return {low,high,branches,tangent:null};
}

/** 根据可见方向区分外轮廓和被任一圆柱遮挡的部分。 */
export function curveVisible(p,view,offset=0) {
    return dot([p[0],p[1],0],view)>=-1e-7 && dot([0,p[1]-offset,p[2]],view)>=-1e-7;
}

/** 行从前往后，列从左往右，左视图的水平方向为负 Y。 */
export function projectionsOf(grid) {
    const top=grid.map(row=>row.map(v=>v>0?1:0)).reverse();
    const left=grid.map(row=>Math.max(...row)).reverse();
    const front=grid[0].map((_,i)=>Math.max(...grid.map(row=>row[i])));
    return {front,left,top};
}

export function sameOutline(a,b) {
    return JSON.stringify(a)===JSON.stringify(b);
}

/** 穷举贴地柱体。只比较指定轮廓和占地，不拿一套高度当作唯一答案。 */
export function inverseSolutions({front,top,left},requireLeft=false) {
    if(!front.length||!top.length||top.length*front.length>12||front.some(h=>!Number.isInteger(h)||h<0||h>4)
        ||top.some(line=>line.length!==front.length))throw new Error('请使用小型整格轮廓。');
    const grid=top.map(row=>row.map(()=>0)),answers=[];
    let nodes=0;
    function visit(i) {
        if(++nodes>250000)throw new Error('组合过多，请缩小轮廓。');
        if(i===grid.length*front.length) {
            const solved=projectionsOf(grid);
            if(sameOutline(front,solved.front)&&(!requireLeft||sameOutline(left,solved.left)))
                answers.push(grid.map(row=>[...row]));
            return;
        }
        const y=Math.floor(i/front.length),x=i%front.length;
        const occupied=top[grid.length-1-y][x];
        const high=occupied?Math.min(front[x],requireLeft?left[grid.length-1-y]:4):0;
        for(let z=occupied?1:0;z<=high;z++){
            grid[y][x]=z;
            visit(i+1);
        }
    }
    visit(0);
    return answers;
}

/** 只生成露在外面的方格面，保证邻接柱内部没有穿透的共面片。 */
export function voxelBody(grid) {
    const ny=grid.length,nx=grid[0].length,nz=Math.max(...grid.flat());
    if(!nz)return null;
    const vertices=[],faces=[],tags=[];
    for(let y=0;y<ny;y++) for(let x=0;x<nx;x++) for(let z=0;z<grid[y][x];z++) {
        const base=[x,y,z];
        for(let axis=0;axis<3;axis++)for(const delta of [-1,1]){
            const neighbor=base.slice();neighbor[axis]+=delta;
            if(neighbor[2]>=0&&(grid[neighbor[1]]?.[neighbor[0]]||0)>neighbor[2])continue;
            const corners=[[0,0],[1,0],[1,1],[0,1]].map(([u,v])=>{
                const p=base.slice();p[axis]+=+(delta>0);p[(axis+1)%3]+=u;p[(axis+2)%3]+=v;
                return p;
            });
            const start=vertices.length;
            vertices.push(...(delta>0?corners:corners.reverse()));
            faces.push([start,start+1,start+2],[start,start+2,start+3]);tags.push(z,z);
        }
    }
    return prepare({lo:[0,0,0],hi:[nx,ny,nz],vertices,faces,tags,gridFaces:true});
}
