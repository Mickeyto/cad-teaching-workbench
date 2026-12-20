/*
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


Mapbox Earcut 3.0.2 (via Three.js)
ISC License
Copyright (c) 2024, Mapbox
Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.
THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE
OF THIS SOFTWARE.
*/
import{readFileSync as e}from"node:fs";function t([e,t]){let n=Math.cos(e),r=Math.sin(e),i=Math.cos(t),a=Math.sin(t);return[[n,r,0],[-r*a,n*a,i],[r*i,-n*i,a]]}function n(e,t){return e[0]*t[0]+e[1]*t[1]+e[2]*t[2]}function r(e,t,n){let r=t[0]-e[0],i=t[1]-e[1],a=t[2]-e[2],o=n[0]-e[0],s=n[1]-e[1],c=n[2]-e[2],l=[i*c-a*s,a*o-r*c,r*s-i*o],u=Math.hypot(...l)||1;return l.map(e=>e/u)}function i(e){return e.center=e.lo.map((t,n)=>(t+e.hi[n])/2),e.size=e.hi.map((t,n)=>t-e.lo[n]),e.normals=e.faces.map(([t,n,i])=>r(e.vertices[t],e.vertices[n],e.vertices[i])),e}function a(e,r,i,a,o,s=null){let c=t(r),l=1/0,u=1/0,d=-1/0,f=-1/0;function p(t){let r=t.map((t,n)=>t-e.center[n]);return[n(c[0],r),n(c[1],r),n(c[2],r)]}let m=e.vertices.map(p),h=s?s.map(p):e.reference?e.reference.vertices.map(p):m;for(let[e,t]of h)l=Math.min(e,l),d=Math.max(e,d),u=Math.min(t,u),f=Math.max(t,f);let g=Math.min(i/(d-l),a/(f-u))*o,_=(i-(l+d)*g)/2,v=(a+(f+u)*g)/2;for(let e of m)e[0]=_+e[0]*g,e[1]=v-e[1]*g,e[2]*=g;return{axes:c,scale:g,ox:_,oy:v,coords:m}}function o(e,t,r,i,a,o=null){let s=new Float32Array(r*i).fill(-1/0),c=new Int32Array(r*i),l=a?.axis??0,u=a?.normal,d=a?(a.at-(u?n(e.center,u):e.center[l]))*t.scale:0,[f,p,m]=t.axes.map(e=>u?n(e,u):e[l]);for(let n=0;n<e.faces.length;n++){let l=e.faces[n],u=t.coords[l[0]],h=t.coords[l[1]],g=t.coords[l[2]],_=h[0]-u[0],v=h[1]-u[1],y=g[0]-u[0],b=g[1]-u[1],x=_*b-v*y;if(Math.abs(x)<1e-8||!a&&!o&&x>0)continue;let S=Math.max(0,Math.ceil(Math.min(u[0],h[0],g[0]))),C=Math.min(r-1,Math.floor(Math.max(u[0],h[0],g[0]))),w=Math.max(0,Math.ceil(Math.min(u[1],h[1],g[1]))),T=Math.min(i-1,Math.floor(Math.max(u[1],h[1],g[1]))),E=h[2]-u[2],D=g[2]-u[2],O=x>0&&!o?-n-1:n+1;for(let e=w;e<=T;e++){let n=e-u[1],i=e*r;for(let r=S;r<=C;r++){let l=r-u[0],h=(l*b-n*y)/x,g=(n*_-l*v)/x;if(h<-1e-8||g<-1e-8||h+g>1.00000001)continue;let S=u[2]+h*E+g*D,C=i+r;S<=s[C]||o&&S>=o[C]-.001||a&&a.sign*((r-t.ox)*f+(t.oy-e)*p+S*m-d)>1e-7||(s[C]=S,c[C]=O)}}}if(a&&!o)for(let e=0;e<c.length;e++)c[e]>=0||(a.sign*m>1e-7?(s[e]=(d-(e%r-t.ox)*f-(t.oy-Math.floor(e/r))*p)/m,c[e]=-1):c[e]=0);return{ids:c,depth:s}}function s(e,t){let r=n(e,t[0]),i=n(e,t[1]),a=n(e,t[2]),o=Math.max(0,-.46*r+.75*i+.46*a),s=Math.max(0,-.27*r+.5*i+.82*a)**18,c=Math.max(0,r*.82+a*.45+i*.2),l=Math.max(0,1-a)**4,u=o*.85+.28*c+.12*l;return[29+113*u+s*45,63+125*u+s*26,107+117*u+s*15]}function c(e,t,n,r,i){let a=s(t,r),o=e.tags?.[n],c=i!==void 0&&i===o,u=e.tints||(e.components?l:null);if(!c&&!e.plan&&!u)return a;let d=c?[251,155,68]:u?u[o%u.length]:[[204,183,150],[176,202,221],[137,175,203],[215,184,148],[115,187,193],[193,162,119]][[`slab`,`exterior`,`inside`,`doors`,`windows`,`details`].indexOf((e.reference||e).steps?.[o]?.after)]||[181,202,219],f=.3+a[1]/220;return d.map((e,t)=>e*f+(t===2?15:7))}const l=[[93,148,213],[72,177,174],[234,177,89],[167,142,201],[203,132,124],[123,166,106],[140,164,190]];function u(e,t,r,i,a){let o=r[e],s=r[t];return o===s?!1:s>0&&o>0?Math.abs(i[e]-i[t])>7||n(a[o-1],a[s-1])<.92:!0}function d(e,t,n,r,{cut:i,mode:s=`solid`,zoom:l=.8,ratio:d=1,selected:f,fit:p,opacity:m=1,transparentGroup:h}={}){let g=a(e,t,n,r,l,p),{ids:_,depth:v}=o(e,g,n,r,i),y=new Uint8ClampedArray(n*r*4),b=e.normals.map((t,n)=>c(e,t,n,g.axes,f)),x=s!==`solid`,S=x?[26,47,73]:[26,56,92],C=Math.max(1,Math.round(d*(x?.88:.55))),w=Math.round(6*d),T=[];if(m<1&&!x)for(let t=0;t<3;t++){let t=o(e,g,n,r,i,T.at(-1)?.depth??v);if(T.push(t),!t.ids.some(Boolean))break}if(s===`slice`)for(let e=0;e<_.length;e++)_[e]>0&&(_[e]=0);for(let t=0;t<_.length;t++){let i=_[t];if(!i)continue;let a=t%n,o=Math.floor(t/n),s,c=1;if(u(t,t-C,_,v,e.normals)||u(t,t+C,_,v,e.normals)||u(t,t-n*C,_,v,e.normals)||u(t,t+n*C,_,v,e.normals))s=S;else if(i<0)s=(a+o)%Math.round(8*d)<1.15*d?[172,77,20]:x?[255,237,211]:[255,178,94];else if(x)s=[255,255,255];else{s=b[i-1];let a=v[t],l=Math.max(v[t+w]??a,v[t-w]??a,v[t+w*n]??a,v[t-w*n]??a)-a;c=1.065-.145*o/r-.12*Math.min(1,Math.max(0,(l/w-1.3)/3)),e.gridFaces&&(Math.floor((_[t-C]-1)/2)!==Math.floor((i-1)/2)||Math.floor((_[t-n*C]-1)/2)!==Math.floor((i-1)/2))&&(s=[195,219,247])}let l=t*4;if(y[l]=s[0]*c,y[l+1]=s[1]*c,y[l+2]=s[2]*c,y[l+3]=255,T.length&&i>0&&s!==S&&(h===void 0||e.tags?.[i-1]===h)){let r=1-m;for(let e=0;e<3;e++)y[l+e]*=m;for(let i of T){let a=i.ids[t];if(!a)break;let o=u(t,t-C,i.ids,i.depth,e.normals)||u(t,t+C,i.ids,i.depth,e.normals)||u(t,t-n*C,i.ids,i.depth,e.normals)||u(t,t+n*C,i.ids,i.depth,e.normals),s=h!==void 0&&e.tags?.[a-1]!==h,c=r*(o||s?1:.27),d=o?S:b[a-1];for(let e=0;e<3;e++)y[l+e]+=d[e]*c;if(r-=c,r<.001)break}let i=1-r;for(let e=0;e<3;e++)y[l+e]/=i||1;y[l+3]=i*255}}return{pixels:y,ids:_,depth:v,cam:g,w:n,h:r,ratio:d}}function f(e,t,n){let r=t===2||t===0&&e.third?1:-1;return{view:[e.third?`right`:`left`,`front`,`top`][t],axis:t,sign:r,at:e.lo[t]+e.size[t]*n,base:t===2?`front`:`top`}}const{model:p,width:m,height:h,axis:g,station:_}=JSON.parse(e(0,`utf8`));i(p);const v=f(p,g,(_-p.lo[g])/p.size[g]),y=g===0&&!p.third?[-.88,.45]:p.plan?[.51,.79]:[.64,.51];for(let e of[null,v]){let t=d(p,y,m,h,{cut:e,ratio:2,zoom:.9});process.stdout.write(Buffer.from(t.pixels))}export{};