import {prepare} from './scene.js';
import {rad,add,mul,clamp} from './space.js';

/** 统一使用装配状态的全局坐标。爆炸时每个部件只作刚体平移，不改写底图。 */
export function separate(model,amount,hidden=[],sequential=false) {
    const vertices=[],faces=[],tags=[],normals=[],centers=[];
    const moving=model.components.map((p,i)=>p.explode.some(Boolean)?i:-1).filter(i=>i>=0).reverse();
    let vStart=0,fStart=0;
    for(const [i,part] of model.components.entries()){
        if(!hidden.includes(i)){
            const share=sequential?clamp(amount*moving.length-moving.indexOf(i),0,1):amount;
            const offset=mul(part.explode,share),shift=vertices.length-vStart;
            const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
            for(let j=vStart;j<part.verticesUntil;j++){
                const p=add(model.vertices[j],offset);
                vertices.push(p);
                for(let k=0;k<3;k++){low[k]=Math.min(low[k],p[k]);high[k]=Math.max(high[k],p[k]);}
            }
            centers.push({index:i,point:mul(add(low,high),.5),offset});
            for(let j=fStart;j<part.facesUntil;j++){
                faces.push(model.faces[j].map(v=>v+shift));
                normals.push(model.normals[j]);
                tags.push(i);
            }
        }
        vStart=part.verticesUntil;fStart=part.facesUntil;
    }
    if(!vertices.length)return null;
    return {...model,vertices,faces,tags,normals,centers};
}

/** 倾角变化时令弧上的中性层长度恒定，以真实板厚重建截面两侧。 */
export function bendFrames(sheet,t) {
    const frames=[], states=[];
    let x=0,z=0,a=0;
    const record=group=>frames.push({x,z,a,group});
    const run=(length,group)=>{x+=length*Math.cos(a);z+=length*Math.sin(a);record(group);};
    record(0);
    for(const [i,straight] of sheet.straights.entries()){
        run(straight,2*i);
        const bend=sheet.bends[i];
        if(!bend)break;
        const share=clamp(t*sheet.bends.length-i,0,1),beta=share*bend.angle*rad;
        states.push(beta/rad);
        if(Math.abs(beta)<1e-7){run(bend.length,2*i+1);continue;}
        const r=Math.sign(beta)*(bend.length/Math.abs(beta)+(.5-sheet.k)*sheet.thickness);
        const cx=x-r*Math.sin(a),cz=z+r*Math.cos(a);
        const steps=Math.ceil(Math.abs(beta)/(3*rad)),start=a;
        for(let j=1;j<=steps;j++){
            a=start+beta*j/steps;
            x=cx+r*Math.sin(a);z=cz-r*Math.cos(a);
            record(2*i+1);
        }
    }
    return {frames,states};
}

export function foldedModel(sheet,t) {
    const {frames,states}=bendFrames(sheet,t),vertices=[],faces=[],tags=[];
    const tri=(a,b,c,tag)=>{faces.push([a,b,c]);tags.push(tag);};
    for(const [i,{x,z,a,group}] of frames.entries()){
        for(const [dy,dn] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
            const offset=sheet.thickness*dn/2;
            vertices.push([x-offset*Math.sin(a),dy*sheet.width/2,z+offset*Math.cos(a)]);
        }
        if(!i)continue;
        for(let j=0;j<4;j++){
            const start=4*(i-1),l=start+j,r=start+(j+1)%4;
            tri(l,r,l+4,group);tri(r,r+4,l+4,group);
        }
    }
    const n=vertices.length-4;
    tri(0,2,1,0);tri(0,3,2,0);tri(n,n+1,n+2,frames.at(-1).group);tri(n,n+2,n+3,frames.at(-1).group);
    const limit=fn=>[0,1,2].map(i=>fn(...vertices.map(p=>p[i])));
    return prepare({vertices,faces,tags,states,lo:limit(Math.min),hi:limit(Math.max),tints:[[105,158,219],[237,164,76]]});
}
