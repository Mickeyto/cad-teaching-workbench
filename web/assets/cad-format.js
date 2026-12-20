/** 可离线使用的毫米制 DXF。只写课堂已使用的直线、圆、圆弧和固定图层。 */
import {boundsOf,digit,wrap} from './vector.js';

const layerTable={
    '0':['CONTINUOUS',7,25],
    VISIBLE:['CONTINUOUS',7,50], HIDDEN:['HIDDEN',3,25], CENTER:['CENTER',1,18],
    OUTLINE:['CONTINUOUS',7,50],BEND_UP:['CENTER',5,18],BEND_DOWN:['CENTER',1,18],TANGENT:['HIDDEN',8,18],
    CORRECT:['CONTINUOUS',3,25], MISSING:['CONTINUOUS',1,35], EXTRA:['CONTINUOUS',5,25], CHECK:['CONTINUOUS',30,35],
};
const ltypes={BYBLOCK:[],BYLAYER:[],CONTINUOUS:[],HIDDEN:[3,-1.5],CENTER:[10,-2,2,-2]};
export const layerOf=e=>e.layer&&Object.hasOwn(layerTable,e.layer)?e.layer:e.style.toUpperCase();

export function dxfFile(list,reference=list) {
    const lines=[];
    function put(...values){
        for(const value of values){
            if(typeof value==='number'&&!Number.isFinite(value))throw new Error('DXF 坐标应为有限数值。');
            lines.push(typeof value==='number'?String(digit(value)):String(value));
        }
    }
    let next=256;
    const handle=()=> (next++).toString(16).toUpperCase();
    const table=(name,id,n)=>put(0,'TABLE',2,name,5,id,330,0,100,'AcDbSymbolTable',70,n);
    const entry=(kind,parent,record)=>put(0,kind,5,handle(),330,parent,100,'AcDbSymbolTableRecord',100,record);
    const [[x1,y1],[x2,y2]]=boundsOf(reference);
    const height=Math.max(1,y2-y1,(x2-x1)*.8)*1.35;
    put(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,9,'$MEASUREMENT',70,1,
        9,'$EXTMIN',10,x1,20,y1,30,0,9,'$EXTMAX',10,x2,20,y2,30,0,9,'$LTSCALE',40,Math.max(.01,height/90),
        9,'$CLAYER',8,'VISIBLE',9,'$CELTYPE',6,'BYLAYER',9,'$CECOLOR',62,256,9,'$CELWEIGHT',370,-1,
        9,'$ANGBASE',50,0,9,'$ANGDIR',70,0,9,'$AUNITS',70,0,9,'$LUNITS',70,2,
        9,'$HANDSEED',5,'FFE000',0,'ENDSEC');
    put(0,'SECTION',2,'TABLES');
    table('VPORT','8',1);
    entry('VPORT','8','AcDbViewportTableRecord');
    put(2,'*Active',70,0,10,0,20,0,11,1,21,1,12,(x1+x2)/2,22,(y1+y2)/2,16,0,26,0,36,1,40,height,41,1.6,0,'ENDTAB');
    table('LTYPE','2',Object.keys(ltypes).length);
    for(const [name,pattern] of Object.entries(ltypes)){
        entry('LTYPE','2','AcDbLinetypeTableRecord');
        put(2,name,70,0,3,name,72,65,73,pattern.length,40,pattern.reduce((n,x)=>n+Math.abs(x),0));
        for(const x of pattern)put(49,x,74,0);
    }
    put(0,'ENDTAB');
    table('LAYER','3',Object.keys(layerTable).length);
    for(const [name,[kind,color,weight]] of Object.entries(layerTable)){
        entry('LAYER','3','AcDbLayerTableRecord');
        put(2,name,70,0,62,color,6,kind,370,weight,390,'13');
    }
    put(0,'ENDTAB');
    // AutoCAD 对空图也会读取注册应用、标准文字和标注样式。保持表记录与所有者句柄完整。
    table('STYLE','5',1);
    const textStyle=handle();
    put(0,'STYLE',5,textStyle,330,'5',100,'AcDbSymbolTableRecord',100,'AcDbTextStyleTableRecord',
        2,'Standard',70,0,40,0,41,1,50,0,71,0,42,2.5,3,'txt',4,'',0,'ENDTAB');
    table('VIEW','7',0);put(0,'ENDTAB');
    table('UCS','6',0);put(0,'ENDTAB');
    table('APPID','9',1);
    entry('APPID','9','AcDbRegAppTableRecord');
    put(2,'ACAD',70,0,0,'ENDTAB');
    table('DIMSTYLE','A',1);
    put(100,'AcDbDimStyleTable',0,'DIMSTYLE',105,handle(),330,'A',100,'AcDbSymbolTableRecord',
        100,'AcDbDimStyleTableRecord',2,'Standard',70,0,40,1,41,2.5,42,.625,43,3.75,44,1.25,
        140,2.5,144,1,147,.625,271,2,277,2,340,textStyle,0,'ENDTAB');
    table('BLOCK_RECORD','4',2);
    const spaces=[['1F','*Model_Space'],['1B','*Paper_Space']];
    for(const [id,name] of spaces)put(0,'BLOCK_RECORD',5,id,330,'4',100,'AcDbSymbolTableRecord',100,'AcDbBlockTableRecord',2,name);
    put(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'BLOCKS');
    for(const [id,name] of spaces){
        put(0,'BLOCK',5,handle(),330,id,100,'AcDbEntity',8,'0',100,'AcDbBlockBegin',2,name,70,0,10,0,20,0,30,0,3,name,1,'');
        put(0,'ENDBLK',5,handle(),330,id,100,'AcDbEntity',8,'0',100,'AcDbBlockEnd');
    }
    put(0,'ENDSEC',0,'SECTION',2,'ENTITIES');
    for(const item of list){
        const layer=layerOf(item);
        if(!Object.hasOwn(layerTable,layer)||!['line','circle','arc'].includes(item.type))throw new Error('未知图元或图层。');
        const annotated=['CORRECT','MISSING','CHECK','EXTRA'].includes(layer);
        const stroke=annotated&&['hidden','center'].includes(item.style)?item.style.toUpperCase():'BYLAYER';
        put(0,item.type.toUpperCase(),5,handle(),330,'1F',100,'AcDbEntity',8,layer,6,stroke);
        if(item.type==='line')put(100,'AcDbLine',10,item.a[0],20,item.a[1],30,0,11,item.b[0],21,item.b[1],31,0);
        else{
            put(100,'AcDbCircle',10,item.center[0],20,item.center[1],30,0,40,item.radius);
            if(item.type==='arc')put(100,'AcDbArc',50,wrap(item.start),51,wrap(item.start+item.sweep));
        }
    }
    // LAYER 390 指向命名对象字典内的 Normal 打印样式，不指向空句柄。
    put(0,'ENDSEC',0,'SECTION',2,'OBJECTS',
        0,'DICTIONARY',5,'C',330,0,100,'AcDbDictionary',281,1,3,'ACAD_GROUP',350,'D',3,'ACAD_PLOTSTYLENAME',350,'12',
        0,'DICTIONARY',5,'D',330,'C',100,'AcDbDictionary',281,1,
        0,'ACDBDICTIONARYWDFLT',5,'12',330,'C',100,'AcDbDictionary',281,1,3,'Normal',350,'13',
        100,'AcDbDictionaryWithDefault',340,'13',
        0,'ACDBPLACEHOLDER',5,'13',330,'12',0,'ENDSEC',0,'EOF');
    return lines.join('\r\n')+'\r\n';
}

/** 不压缩的标准 ZIP，使用短路径、固定时间与 CRC-32。浏览器和 Node 生成相同字节。 */
const crcTable=Uint32Array.from({length:256},(_,i)=>{
    let x=i;
    for(let n=0;n<8;n++)x=x&1?0xedb88320^(x>>>1):x>>>1;
    return x;
});

export function zipFiles(entries) {
    const encoder=new TextEncoder(),files=[],directory=[];
    let offset=0,dirSize=0;
    function header(size){
        const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
        const w=(n,x)=>view.setUint16(n,x,true), dw=(n,x)=>view.setUint32(n,x,true);
        return {bytes,w,dw};
    }
    for(const [path,content] of entries){
        if(!/^[a-z0-9._/-]+$/i.test(path)||path.includes('..')||path.startsWith('/'))throw new Error('归档路径无效。');
        const name=encoder.encode(path),body=typeof content==='string'?encoder.encode(content):content;
        if(offset+body.length>96*1024*1024||files.length>=30000)throw new Error('阶段图过多，请下载单幅或当前阶段。');
        let crc=0xffffffff;
        for(const byte of body)crc=crcTable[(crc^byte)&255]^(crc>>>8);
        crc=(crc^0xffffffff)>>>0;
        const h=header(30),c=header(46);
        h.dw(0,0x04034b50);h.w(4,20);h.w(6,2048);h.w(12,33);h.dw(14,crc);
        h.dw(18,body.length);h.dw(22,body.length);h.w(26,name.length);
        c.dw(0,0x02014b50);c.w(4,20);c.bytes.set(h.bytes.subarray(4),6);c.dw(42,offset);
        files.push(h.bytes,name,body);directory.push(c.bytes,name);
        offset+=h.bytes.length+name.length+body.length;dirSize+=c.bytes.length+name.length;
    }
    const end=header(22);
    end.dw(0,0x06054b50);end.w(8,directory.length/2);end.w(10,directory.length/2);end.dw(12,dirSize);end.dw(16,offset);
    const output=new Uint8Array(offset+dirSize+22);
    let position=0;
    for(const chunk of [...files,...directory,end.bytes]){output.set(chunk,position);position+=chunk.length;}
    return output;
}
