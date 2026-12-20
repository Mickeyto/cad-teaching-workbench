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
import{readFileSync as e}from"node:fs";function t([e,t]){let n=Math.cos(e),r=Math.sin(e),i=Math.cos(t),a=Math.sin(t);return[[n,r,0],[-r*a,n*a,i],[r*i,-n*i,a]]}function n(e,t){return e[0]*t[0]+e[1]*t[1]+e[2]*t[2]}function r(e,t,n){let r=t[0]-e[0],i=t[1]-e[1],a=t[2]-e[2],o=n[0]-e[0],s=n[1]-e[1],c=n[2]-e[2],l=[i*c-a*s,a*o-r*c,r*s-i*o],u=Math.hypot(...l)||1;return l.map(e=>e/u)}function i(e){return e.center=e.lo.map((t,n)=>(t+e.hi[n])/2),e.size=e.hi.map((t,n)=>t-e.lo[n]),e.normals=e.faces.map(([t,n,i])=>r(e.vertices[t],e.vertices[n],e.vertices[i])),e}function a(e,r,i,a,o,s=null){let c=t(r),l=1/0,u=1/0,d=-1/0,f=-1/0;function p(t){let r=t.map((t,n)=>t-e.center[n]);return[n(c[0],r),n(c[1],r),n(c[2],r)]}let m=e.vertices.map(p),h=s?s.map(p):e.reference?e.reference.vertices.map(p):m;for(let[e,t]of h)l=Math.min(e,l),d=Math.max(e,d),u=Math.min(t,u),f=Math.max(t,f);let g=Math.min(i/(d-l),a/(f-u))*o,_=(i-(l+d)*g)/2,v=(a+(f+u)*g)/2;for(let e of m)e[0]=_+e[0]*g,e[1]=v-e[1]*g,e[2]*=g;return{axes:c,scale:g,ox:_,oy:v,coords:m}}function o(e,t,n,r,i){let a=new Float32Array(n*r).fill(-1/0),o=new Int32Array(n*r),s=i?.axis??0,c=i?(i.at-e.center[s])*t.scale:0,l=t.axes[0][s],u=t.axes[1][s],d=t.axes[2][s];for(let s=0;s<e.faces.length;s++){let f=e.faces[s],p=t.coords[f[0]],m=t.coords[f[1]],h=t.coords[f[2]],g=m[0]-p[0],_=m[1]-p[1],v=h[0]-p[0],y=h[1]-p[1],b=g*y-_*v;if(Math.abs(b)<1e-8||!i&&b>0)continue;let x=Math.max(0,Math.ceil(Math.min(p[0],m[0],h[0]))),S=Math.min(n-1,Math.floor(Math.max(p[0],m[0],h[0]))),C=Math.max(0,Math.ceil(Math.min(p[1],m[1],h[1]))),w=Math.min(r-1,Math.floor(Math.max(p[1],m[1],h[1]))),T=m[2]-p[2],E=h[2]-p[2],D=b>0?-s-1:s+1;for(let e=C;e<=w;e++){let r=e-p[1],s=e*n;for(let n=x;n<=S;n++){let f=n-p[0],m=(f*y-r*v)/b,h=(r*g-f*_)/b;if(m<-1e-8||h<-1e-8||m+h>1.00000001)continue;let x=p[2]+m*T+h*E,S=s+n;x<=a[S]||i&&i.sign*((n-t.ox)*l+(t.oy-e)*u+x*d-c)>1e-7||(a[S]=x,o[S]=D)}}}if(i)for(let e=0;e<o.length;e++)o[e]>=0||(i.sign*d>1e-7?(a[e]=(c-(e%n-t.ox)*l-(t.oy-Math.floor(e/n))*u)/d,o[e]=-1):o[e]=0);return{ids:o,depth:a}}function s(e,t){let r=n(e,t[0]),i=n(e,t[1]),a=n(e,t[2]),o=Math.max(0,-.46*r+.75*i+.46*a),s=Math.max(0,-.27*r+.5*i+.82*a)**18,c=Math.max(0,r*.82+a*.45+i*.2),l=Math.max(0,1-a)**4,u=o*.85+.28*c+.12*l;return[29+113*u+s*45,63+125*u+s*26,107+117*u+s*15]}function c(e,t,n,r,i){let a=s(t,r),o=e.tags?.[n],c=i!==void 0&&i===o;if(!c&&!e.plan)return a;let l=c?[251,155,68]:[[204,183,150],[176,202,221],[137,175,203],[215,184,148],[115,187,193],[193,162,119]][[`slab`,`exterior`,`inside`,`doors`,`windows`,`details`].indexOf((e.reference||e).steps?.[o]?.after)]||[181,202,219],u=.3+a[1]/220;return l.map((e,t)=>e*u+(t===2?15:7))}function l(e,t,r,i,a){let o=r[e],s=r[t];return o===s?!1:s>0&&o>0?Math.abs(i[e]-i[t])>7||n(a[o-1],a[s-1])<.92:!0}function u(e,t,n,r,{cut:i,mode:s=`solid`,zoom:u=.8,ratio:d=1,selected:f,fit:p}={}){let m=a(e,t,n,r,u,p),{ids:h,depth:g}=o(e,m,n,r,i),_=new Uint8ClampedArray(n*r*4),v=e.normals.map((t,n)=>c(e,t,n,m.axes,f)),y=s!==`solid`,b=y?[26,47,73]:[26,56,92],x=Math.max(1,Math.round(d*(y?.88:.55))),S=Math.round(6*d);if(s===`slice`)for(let e=0;e<h.length;e++)h[e]>0&&(h[e]=0);for(let t=0;t<h.length;t++){let i=h[t];if(!i)continue;let a=t%n,o=Math.floor(t/n),s,c=1;if(l(t,t-x,h,g,e.normals)||l(t,t+x,h,g,e.normals)||l(t,t-n*x,h,g,e.normals)||l(t,t+n*x,h,g,e.normals))s=b;else if(i<0)s=(a+o)%Math.round(8*d)<1.15*d?[172,77,20]:y?[255,237,211]:[255,178,94];else if(y)s=[255,255,255];else{s=v[i-1];let e=g[t],a=Math.max(g[t+S]??e,g[t-S]??e,g[t+S*n]??e,g[t-S*n]??e)-e;c=1.065-.145*o/r-.12*Math.min(1,Math.max(0,(a/S-1.3)/3))}let u=t*4;_[u]=s[0]*c,_[u+1]=s[1]*c,_[u+2]=s[2]*c,_[u+3]=255}return{pixels:_,ids:h,depth:g,cam:m,w:n,h:r,ratio:d}}function d(e,t,n){let r=t===2||t===0&&e.third?1:-1;return{view:[e.third?`right`:`left`,`front`,`top`][t],axis:t,sign:r,at:e.lo[t]+e.size[t]*n,base:t===2?`front`:`top`}}const{model:f,width:p,height:m,axis:h,station:g}=JSON.parse(e(0,`utf8`));i(f);const _=d(f,h,(g-f.lo[h])/f.size[h]),v=h===0&&!f.third?[-.88,.45]:f.plan?[.51,.79]:[.64,.51];for(let e of[null,_]){let t=u(f,v,p,m,{cut:e,ratio:2,zoom:.9});process.stdout.write(Buffer.from(t.pixels))}export{};