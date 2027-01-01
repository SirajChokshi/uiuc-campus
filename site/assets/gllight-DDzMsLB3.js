import{$_ as $,$k as t,CA as n,Dn as r,FA as i,G_ as a,Gk as o,HA as s,IA as c,K_ as l,LE as u,OA as d,O_ as f,Sj as p,VA as m,WA as h,W_ as g,Xk as _,Y_ as v,aj as y,bj as b,br as x,cv as S,dv as C,ej as w,fv as T,hA as E,kA as D,k_ as O,lA as ee,mA as te,nA as ne,oA as k,ov as re,qA as ie,q_ as ae,rA as oe,rv as se,sA as A,tA as j,tv as M,uA as ce,uj as le,uv as N,wA as ue,wj as de,xA as et,xj as tt,xr as nt,yj as rt,zA as it}from"./index-DHVzTlKt.js";var at=e=>Math.min(1,Math.max(0,e)),P=(e,t,n)=>{let r=at((n-e)/(t-e));return r*r*(3-2*r)},F=(e,t)=>typeof e==`number`&&Number.isFinite(e)?e:t,I=e=>Array.isArray(e)&&e.length>=3?[Math.max(0,F(e[0],0)),Math.max(0,F(e[1],0)),Math.max(0,F(e[2],0))]:null,L=e=>e?Math.max(e[0],e[1],e[2]):0,ot=e=>.2126*e[0]+.7152*e[1]+.0722*e[2],st=e=>{let t=e/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4},ct=e=>{let t=Math.imul(e^0x9e3779b9,0x85ebca6b);return t^=t>>>13,(((t=Math.imul(t,0xc2b2ae35))^t>>>16)>>>0)/4294967296},lt=e=>new Response(new Blob([e]).stream().pipeThrough(new DecompressionStream(`deflate-raw`))).arrayBuffer(),ut={standard:0,facade:1,ground:2,foliage:3,glass:4,decal:5},R=e=>typeof e?.family==`number`?e.family&255:ut[e?.family??`standard`]??0,z=(e,t)=>{let n=e.tex?.[t];return typeof n==`number`&&n>=0?n:-1},dt=e=>{let t=R(e);return(t>=112&&t<=127||t>=168&&t<=173)&&!!((e.param??0)&1)},en=class e{size;x0;z0;M;files=new Map;constructor(e){if(e?.version!==1||!e.tiles?.at)throw Error(`unsupported lamp layout ${e?.version}`);this.M=e,this.size=e.tiles.n*(e.cell??1),this.x0=e.x0,this.z0=e.z0}static async open(t){let n=await t(`night/lamps.json`);if(!n)return null;let r=new e(await n.json()),i=new Set(Object.values(r.M.tiles.at).map(e=>e[2]??r.M.tiles.file??`lamps.bin`));return await Promise.all([...i].map(async e=>{let n=await t(`night/${e}`);n&&r.files.set(e,new Uint8Array(await n.arrayBuffer()))})),r}near(e,t,n){let r=this.size,i=[];for(let a=Math.floor((e-n-this.x0)/r);a<=Math.floor((e+n-this.x0)/r);a++)for(let e=Math.floor((t-n-this.z0)/r);e<=Math.floor((t+n-this.z0)/r);e++)this.M.tiles.at[`${a}_${e}`]&&i.push(`${a}_${e}`);return i}gap(e,t,n){let[r,i]=e.split(`_`).map(Number),a=this.size,o=this.x0+(r+.5)*a,s=this.z0+(i+.5)*a;return Math.hypot(Math.max(0,Math.abs(t-o)-a/2),Math.max(0,Math.abs(n-s)-a/2))}async tile(e){let[t,n,r]=this.M.tiles.at[e],[i,a]=e.split(`_`).map(Number),o=this.files.get(r??this.M.tiles.file??`lamps.bin`);return o?function(e,t,n,r){let i=new DataView(e),a=i.getUint32(0,!0),o=i.getUint32(4,!0),s=16+o*16,c=s+a*12,{keys:l=[]}=JSON.parse(new TextDecoder().decode(new Uint8Array(e,c,i.getUint32(8,!0)))||`{}`),u=Array.from({length:o},(e,t)=>{let n=16+t*16,a=i.getFloat32(n+4,!0),o=i.getFloat32(n+8,!0);return{r:st(i.getUint8(n)),g:st(i.getUint8(n+1)),b:st(i.getUint8(n+2)),kind:r[i.getUint8(n+3)]??`other`,intensity:a,range:o,power:function(e,t){let n=Math.max(1,t/3);return(e<0?1.1:e<=0?0:.32*Math.log2(1+e*2.5))*n*n}(a,o)}}),d=[];for(let e=0;e<a;e++){let r=s+e*12,a=u[i.getUint16(r+6,!0)],o=i.getUint16(r+8,!0);a&&a.power>0&&a.range>0&&d.push({...a,x:t+i.getUint16(r,!0)/100,z:n+i.getUint16(r+2,!0)/100,y:i.getInt16(r+4,!0)/100,share:i.getUint8(r+10)/255,height:i.getUint8(r+11)/4,owner:o?l[o-1]??``:``})}return d}(await lt(o.subarray(t,t+n)),this.x0+i*this.size,this.z0+a*this.size,this.M.kinds??[]):[]}},tn=[[.45,.35,.3,.3,.3,.35,.5,.8,1.2,1.4,1.4,1.4,1.4,1.4,1.4,1.4,1.3,1.2,1.1,1,.95,.85,.7,.55],[.7,.5,.35,.28,.25,.3,.45,.7,.7,.6,.5,.5,.5,.5,.5,.55,.7,.85,.95,1,1.05,1.05,1,.85],[.6,.45,.35,.3,.3,.3,.45,.7,.9,1,1,1,1,1,1,1,1,1,1,1,1,.95,.85,.75],[.75,.7,.65,.65,.65,.7,.8,.9,1,1,1,1,1,1,1,1,1,1,1,1,1,.95,.9,.8]],nn=e=>(e%24+24)%24;function rn(e,t=[0,0,0,0]){let n=nn(e),r=Math.floor(n),i=n-r;for(let e=0;e<4;e++)t[e]=tn[e][r]+(tn[e][(r+1)%24]-tn[e][r])*i;return t}function an(e){let t=nn(e);return t>=12||t<.5?1:t<2.5?1-(t-.5)/2*.55:t<8?.45:t<9?.45+(t-8)*.55:1}var on=[[7,21.5],[11,24],[16,26],[10,21],[10,20],[10,20],[8.5,19],[7.5,23.5],[0,40],[0,40]];function sn(e){if(!Array.isArray(e))return null;let t=[];for(let n of e){let e=F(n?.[0],NaN),r=F(n?.[1],NaN);if(!(r>e))continue;if(r-e>=24)return null;let i=-24*Math.floor(e/24);for(let n of[-24,0,24])t.push([e+i+n,r+i+n])}t.sort((e,t)=>e[0]-t[0]);let n=[];for(let e of t){let t=n[n.length-1];t&&e[0]<=t[1]?t[1]=Math.max(t[1],e[1]):n.push([e[0],e[1]])}return n.some(([e,t])=>t-e>=24)?null:n}function cn(e,t,n=.05){if(!e)return 1;let r=nn(t),i=0;for(let[t,a]of e){let e=Math.min(n,(a-t)/2);i=Math.max(i,P(-e,e,Math.min(r-t,a-r)))}return i}var ln={facade:[.15,.6],hero:[.15,.8],shop:[.05,.6],dress:[.15,.75],linear:null,always:[.15,.8],shell:[.2,.75],model:[.1,.6]},un=(e,t)=>{let n=ln[e];return n?P(n[0],n[1],t):t},B={none:0,glow:1,wall:2,room:3,shop:4,deck:5},V={none:0,albedo:1,texel:2,mask:3,shell:4,carried:5},H={back:8,cover:16,flicker:32,flats:64},U={room:.3,upper:.36,shop:.45,closed:.2,model:1,top:3};async function dn(e,t){let n=async e=>{try{let n=await t(e);return n?await n.json():null}catch{return null}},r=async(e,n=!1)=>{try{let r=await t(e);if(!r)return null;let i=await r.arrayBuffer();return n&&(i=await lt(i).catch(()=>i)),new Float32Array(i,0,i.byteLength>>2)}catch{return null}},i=(e,...t)=>(e.materials??[]).some(e=>t.includes(R(e))),a=e.find(e=>e.bldg?.styles),[o,s,c,l]=await Promise.all([Promise.all(e.map(e=>e.night!==!1&&(e.night||/furn|facade|bldg|shop|sign|hero|landmark/i.test(e.name??``))?n(`${e.name}/${typeof e.night==`string`?e.night:`night.json`}`):null)),a?r(`${a.name}/${a.bldg.styles}`):null,e.some(e=>i(e,33))?r(`ultra/facade/table.bin`,!0):null,e.some(e=>i(e,97,98))?Promise.all([n(`ultra/shops/views.json`),r(`ultra/shops/table.bin`)]).then(([e,t])=>e&&t?{table:t,base:e.base??96,rooms:e.rooms??(e.end-e.base)/8}:null):null]);return{layers:e,files:o,styles:s,facade:c,shops:l}}var W={none:0,paving:1,soft:2,any:3},G={fixed:0,painted:1,pane:2,room:3,styled:4};function er(e){let t=R(e),n=(e.param??0)>>>0;if(t>=16&&t<=19)return[W.paving,0,0];if(t===2){let e=n&255;return[e===1||e===5||n&65536?W.soft:e===7?W.none:e?W.paving:W.any,0,0]}return t===3?[W.soft,1,0]:t===33||t===34||t===97||t===98?[W.none,0,1]:t===4?[W.none,0,+((e.color?.[3]??1)>=.99&&(e.metal??0)>.5)]:t===99||t===100||t===120||t===121||t===5?[W.none,0,0]:t===101||/roof|shingle/i.test(e.name??``)?[W.soft,0,0]:[W.any,0,0]}var tr=class{data;rows;count;index;byMat=[];how=[];glows=[];rooms=[];hours=[null];open=new Float32Array;masks=[];names=[];fallback=new Map;base=[];styleAt=0;nStyle=0;facadeAt=0;nFacade=0;roomAt=0;nRoom=0;plainAt=0;nMat=0;stats={glows:0,masks:0,styles:0,panes:0,rooms:0,files:0};constructor(e){let t=[],n=new Map,r=new Map,i=e=>{let t=on[e];return!t||t[0]<=0?0:(r.has(e)||r.set(e,this.hours.push(sn([t]))-1),r.get(e))},a=[],o=0;for(let t of e.layers)o+=t.materials?.length??0;this.index=Math.ceil((o+1024)/4),this.nMat=this.index*4;let s=o;for(let e=0;e<this.index;e++)t.push([]);o=0,e.layers.forEach((r,i)=>{let s=r.materials??[],c=e.files[i],l=c?.materials??null,u=new Int32Array(s.length),d=new Uint8Array(s.length);this.byMat.push(u),this.how.push(d),this.base.push(o),this.names.push(r.name),c&&this.stats.files++;let f=new Map,p=e=>!Number.isInteger(e)||e<0||!Array.isArray(c?.hours?.[e])?0:(f.has(e)||f.set(e,this.hours.push(sn(c.hours[e]))-1),f.get(e)),m=/furn|road|prop|detail/i.test(r.name??``),h=!l&&/shop|sign|hero|landmark/i.test(r.name??``);for(let e=0;e<s.length;e++){let a=s[e],c=R(a);if(!a)continue;if(c===1){a.param&&(d[e]=G.painted);continue}if(c===33){d[e]=G.pane;continue}if(c===97||c===98){d[e]=G.room;continue}if(c===4){(a.color?.[3]??1)>=.99&&(a.metal??0)>.9&&z(a,`color`)<0&&(d[e]=G.styled);continue}if(c>=16&&c<=19||c===99||c===2||c===3)continue;let f=this.glow(r,a,c,l?.[e],m,h);if(!f)continue;let g=p(f.hours);f.mask>=0&&(this.masks.push([i,e,f.mask]),this.stats.masks++);let _=(e,r)=>{let i=JSON.stringify([e,f.when,f.day,g,f.blend,r,f.bits,f.knee,f.back]),a=n.get(i);return a===void 0&&(a=t.push([0,0,0,f.knee,...f.back??[0,0,0,1],B.glow,r|f.bits,0,0,0,0,0,0]),n.set(i,a),this.glows.push({at:a,c:e,when:f.when,day:f.day,hours:g,blend:f.blend})),a};u[e]=_(f.c,f.src),f.mask>=0&&this.fallback.set(o+e,f.src===V.shell?0:_(c===118?f.c:f.c.map(e=>Math.min(e*.25,2)),V.texel))}if(o+=s.length,c&&Array.isArray(c.rooms)){let e=c.roomFields??[`threshold`,`glow`,`hours`,`r`,`g`,`b`],t=t=>e.indexOf(t),n=Math.max(0,Math.floor(F(c.roomBase,0))),r=t(`threshold`),i=t(`glow`),o=t(`hours`),s=t(`r`),l=t(`g`),u=t(`b`),d=t(`fixed`),f=t(`scaled`);c.rooms.forEach((e,t)=>{if(!Array.isArray(e))return;let c=(t,n)=>t>=0?F(e[t],n):n,m=c(r,-1),h=c(i,-1),g=p(c(o,-1)),_=s>=0?I([e[s],e[l],e[u]]):null;m<0&&!(h>0)&&!g&&!(_&&L(_)>0)||(a[n+t]={th:m,gl:h,h:g,tint:_&&L(_)>0?_:null,fixed:c(d,0),scaled:c(f,-1)})})}});let c=(e,t,n,r,i,a,o,s,c,l,u,d)=>{let f=Math.max(e,.3),p=Math.max(t,.5),m=Math.min(7,Math.max(0,Math.round(a)-1)),h=Math.min(3,Math.max(0,Math.round(c))),g=(m===3||m===4)&&l>-1.5,_=f*Math.max(1,Math.floor((g?[6,4.5,8,8][h]:3.4)/f+.5)),v=m===6||d<-.5,y=d<-.5?Math.max(1,Math.round(-d)%64%8):1,b=g?_/2:Math.min(Math.max(n,.2),f)/2,x=Math.min(Math.max(r,.2),p)/2;return[_,p,b,x,g?_/2:f/2,i+x,o%997,s,v?B.deck:B.wall,v?y:h,!!g|(l>.01?2:0)|(m===4?4:0),i+r/2-t/2,f,Math.max(1,u),0,0]};this.plainAt=t.push(c(3.2,3.6,1.6,1.8,.9,1,17,.4,0,0,1,0));let l=e.styles;if(l){this.styleAt=t.length+1,this.nStyle=l.length>>5;for(let e=0;e+32<=l.length;e+=32)t.push(c(l[e+31]>.05?l[e+31]:3.2,l[e],l[e+1],l[e+2],l[e+3],l[e+4],l[e+16],l[e+17],l[e+18],l[e+27],l[e+23],l[e+15]))}let u=e.facade;if(u){this.facadeAt=t.length+1,this.nFacade=u.length>>5;for(let e=0;e+32<=u.length;e+=32)t.push(c(u[e],u[e+1],u[e+2],u[e+3],u[e+4],u[e+16],u[e+18],Math.round(u[e+24])&4?0:u[e+25],u[e+19],u[e+26],u[e+15],0))}let d=e.shops?e.shops.rooms:a.length;this.roomAt=t.length+1,this.nRoom=d;for(let n=0;n<d;n++){let r=e.shops?.table,o=((e.shops?.base??0)+n*8)*4,s=a[n],c=r?r[o+4]:1+ct(n)*996,l=r?Math.min(9,Math.max(0,r[o+3]|0)):3,u=r?r[o+12]:0,d=r?r[o+13]:.5,f=r?r[o+14]:4,p=r?r[o+15]:3,m=Math.max((f-u)/2,.1),h=Math.max((p-d)/2,.1),g=s?s.th>=0:r?d>=1.6||h<.6||l>=8:!1,_=ct(n*3+1),v=ct(n*3+2),y,b=0,x=0,S=s?.h??0,C=_;if(g){let e=s?.gl??-1;x=s?.fixed??0,s?.scaled>=0?e=s.scaled:x>0&&e>.19&&Math.abs(e-.19)>.002&&(e*=.2);let t=e<0?1:Math.min(e/.19,3);b=s&&s.th>=0?s.th:c/(997*.3);let n=C=(b*27.5+.37)%1,r=at(n*1.3);y=n>.9?[1,.93,.84]:[1,.52+.18*r,.22+.2*r];let i=s?.tint&&Math.abs(s.tint[0]-1)+Math.abs(s.tint[1]-.72)+Math.abs(s.tint[2]-.42)>=.02?s.tint:null;if(i){let e=ot(y)/Math.max(ot(i),.1);y=[i[0]*e,i[1]*e,i[2]*e]}let a=t*(x?1:.7+.55*v)*U.upper;y=[y[0]*a,y[1]*a,y[2]*a]}else{let e=s?.gl>=0?Math.min(Math.sqrt(s.gl/.65),1.6):1,t=.5+.3*v;if(s||(S=i(l)),y=[1,.85-.19*t,.7-.32*t],s?.tint){let e=Math.max(ot(s.tint),.1);y=y.map((t,n)=>t*(.5+.5*Math.min(s.tint[n]/e,2)))}let n=e*(.75+.25*v)*U.shop;y=[y[0]*n,y[1]*n,y[2]*n]}let w=r&&r[o+30]>.5?r[o+30]:Math.max(m*2/Math.max(1,Math.round(m*2/3.5)),1),T=t.push([0,0,0,c,(u+f)/2,(d+p)/2,m,h,g?B.room:B.shop,w,0,0,0,0,0,0]);L(y)>0&&(b<1.02||x>=2)&&this.rooms.push({at:T,c:y,shop:!g,th:b,fixed:x,hours:S,wake:C})}this.count=t.length+1,this.rows=Math.max(1,Math.ceil(this.count/256)),this.data=new Float32Array(this.rows*256*4*4),t.forEach((e,t)=>this.data.set(e,(t+1)*16));for(let e=s;e<this.nMat;e++)this.data[16+e*4+2]=W.any;e.layers.forEach((e,t)=>(e.materials??[]).forEach((e,n)=>{if(!e)return;let r=16+(this.base[t]+n)*4,i=this.how[t][n],[a,o,s]=er(e),c=(e.param??0)>>>0;this.data[r]=i?this.first(i):this.byMat[t][n],this.data[r+1]=i,this.data[r+2]=a|o<<2|s<<3,i===G.painted&&(this.data[r+3]=c&65535)})),this.open=new Float32Array(this.hours.length).fill(1),Object.assign(this.stats,{glows:this.glows.length,styles:this.nStyle,panes:this.nFacade,rooms:this.rooms.length})}glow(e,t,n,r,i,a){let o=dt(t)?z(t,`emissive`):z(t,`color`),s=z(t,`emissive`),c=dt(t)?0:L(t.emissive),l=t.name??``,u=(e,t,n,r={})=>({c:e,src:t,when:n,day:0,hours:-1,blend:!1,bits:0,knee:0,back:null,mask:-1,...r});if(r&&typeof r==`object`){let a=I(r.emissive),d=Array.isArray(r.gain)?F(r.gain[0],0):F(r.gain,0),f=r.when in ln?r.when:i?`linear`:`hero`,p=Number.isInteger(r.tex)&&r.tex>=0&&r.tex<(e.textures?.length??0)?r.tex:-1;p>=0&&(/farshell/.test(l)||/farshells\//.test(e.textures[p]?.src??``))&&(f=`shell`);let m=Array.isArray(r.back)&&r.back.length>=3?[...I(r.back),F(r.back[3],1)]:null,h=F(r.flicker,0)>.5||r.flicker===!0?H.flicker:0;if(f===`shell`)return p>=0&&a&&s<0?u(a,V.shell,f,{mask:p}):null;if(a&&L(a)>0){let e=a,d=p<0?V.none:p===o?V.texel:V.mask,m=i?0:U.top;d===V.mask&&(dt(t)||s>=0||c>0)&&(d=o>=0?V.texel:V.none,n!==118&&(e=e.map(e=>Math.min(e*.25,2))));let g=I(r.near);if(g&&(e=g),p<0&&o>=0&&!i){let r=L(e);if(n===100)d=V.albedo,e=e.map(e=>e/r*Math.min(r,1)),/flat|upper|_up_|apart|office|resid/i.test(l)&&(h|=H.flats);else if(r>.5&&z(t,`normal`)>=0)return null}return n===100&&(m=1.2*U.model,h|=H.cover),u(e,d,f,{day:F(r.day,0),hours:r.hours,bits:h,knee:m,mask:d===V.mask?p:-1})}if(d===0&&Array.isArray(r.gain)&&F(r.gain[1],0)>0)return u([0,0,0],V.none,f);if(d>0){let e=Array.isArray(r.gain)?F(r.gain[1],0)/d:F(r.day,0),t=!!m||!!(h&H.flicker)||/(^|\/)sign$/.test(l),n=!i&&/(^|\/)deck/.test(l),a=m&&m[3]<=1.001&&o>=0;return a&&(h|=H.back),n&&(h|=H.cover),u(n?[d,d*.93,d*.82]:[d,d,d],a?V.texel:V.albedo,f,{day:e,hours:r.hours,blend:t,bits:h,knee:n?1:i?0:U.top,back:a?m:null})}return null}if(n===100){let e=((t.param??0)&255)/64,n=((t.param??0)>>>8&255)/255,r=e*.64*U.model;return c>0&&e>.2&&e<.45?u([U.model,U.model,U.model],V.carried,`model`,{knee:1.2,bits:H.cover}):u([r,(.9-.16*n)*r,(.8-.3*n)*r],V.albedo,`model`,{knee:1.2,bits:H.cover})}if(a&&n===0&&c>.02&&!((t.flags??0)&4)&&(t.color?.[3]??1)>=.99){let e=Math.min(2.5,Math.max(.25,.9/c))*(s===o?1:1.2);return u([e,e,e],V.carried,`hero`)}return null}fit(e,t){let n=new Map(this.names.map((e,t)=>[e,t])),r=this.data,i=r.slice(16,16+this.nMat*4);for(let a of e){let e=16+a.id*4,o=n.get(a.layer);if(a.id>=this.nMat)break;if(o===void 0||a.local>=this.how[o].length){let[t,n,i]=er(a.src);r.set([0,0,t|n<<2|i<<3,0],e);continue}let s=this.base[o]+a.local;r.set(i.subarray(s*4,s*4+4),e);let c=this.fallback.get(s);c!==void 0&&!t(a)&&(r[e]=c)}}get ranges(){return{materials:this.nMat,plain:this.plainAt,styles:[this.styleAt,this.nStyle],panes:[this.facadeAt,this.nFacade],rooms:[this.roomAt,this.nRoom]}}first(e){return e===G.pane?this.facadeAt:e===G.room?this.roomAt:this.styleAt}entry(e,t,n){switch(this.how[e]?.[t]){case void 0:return 0;case G.fixed:return this.byMat[e][t]??0;case G.pane:return n<this.nFacade?this.facadeAt+n:this.plainAt;case G.room:return n<this.nRoom?this.roomAt+n:this.plainAt;default:return n>0&&n<=this.nStyle?this.styleAt+n-1:this.plainAt}}drive(e,t){let n=this.data,r=P(0,.08,t),i=an(e);for(let t=1;t<this.hours.length;t++)this.open[t]=cn(this.hours[t],e);for(let e of this.glows){let i=un(e.when,t),a=e.hours?.4+.6*this.open[e.hours]:1,o=Math.min(e.day,1),s=e.when===`shell`||e.when===`model`?i:e.blend?(o+(1-o)*i)*a:o+(1-o)*i*a,c=e.at*16;for(let t=0;t<3;t++)n[c+t]=e.c[t]*s*r}for(let e of this.rooms){let r;if(e.shop)r=(U.closed+(1-U.closed)*this.open[e.hours])*P(.05+e.wake*.15,.45+e.wake*.15,t);else{let n=e.fixed>=2?P(0,.3,t):e.fixed?P(.15,.8,t):P(e.wake*.45+.2,e.wake*.45+.32,t);r=(e.th<=0||e.fixed>=2?1:P(e.th-.015,e.th+.015,(e.fixed?1:i)*1.03-.015))*n*(.2+.8*this.open[e.hours])}let a=e.at*16;for(let t=0;t<3;t++)n[a+t]=e.c[t]*r}}},K=e=>Number.isInteger(e)?`${e}.0`:String(e),q={key:0,keyDir:1,sky:2,ground:3,fog:4,fogSun:5,air:6,wet:7,occ:8,night:9,grid:10,sunDir:11,horizon:12,zenith:13,tune:14,moving:15},nr=`
vec4 glLight(sampler2D st, sampler2D tab, sampler2D noise, sampler2D lamps, vec3 P, vec3 N, vec3 G, vec3 eye, vec3 alb, vec3 emis, vec3 mat, vec4 win, vec4 given, vec3 texel, vec3 mask, float open, vec3 key, vec3 other, vec3 irr, vec3 rad, float hasEnv, vec4 more) {
  gMore = more;
  glPrepare(st, tab, noise, P, N, G, eye, alb, emis, mat, win, given, texel, mask, open);
  glKey(st, key);
  gD += other;
  glLamps(st, lamps);
  return glFinish(st, irr, rad, hasEnv);
}`,rr=`
vec4 glPart(float k, vec4 after) {
  if (k < 0.5) return vec4(gOutI, gShare);
  if (k < 1.5) return vec4(gOutR, gLeaf);
  if (k < 2.5) return vec4(gOutS, mix(gRough, 1.0, gSoft));
  if (k < 3.5) return vec4(gE, gMetal);
  return vec4(gAlb, gGloss);
}`,J=2048,ir=16;(80-ir/2-2)*4;var ar=1,Y=320,X=25600,or=(e,t,n)=>Math.abs(e.x-t)<Y+e.range&&Math.abs(e.z-n)<Y+e.range,sr=e=>`${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.z)}`,cr=class{cells=new Float32Array(X*4).fill(-1);lamps;open=new Uint8Array(X);x0=0;z0=0;count=0;near=0;list=[];slots=[];spare=[];by=new Map;lit=[];arriving=[];wt=new Float32Array(X*4);dirty=new Uint8Array(X);gi=0;gj=0;rev=-1;wait=0;placed=!1;pass=0;fromX=0;fromZ=0;src;beams=null;constructor(e,t){this.src=e,this.lamps=new Float32Array(J*(t?16:8)),t&&(this.beams=t(this.lamps))}update(e,t,n,r){let i=Math.round(e/64)*ir-80,a=Math.round(t/64)*ir-80;this.wait-=n;let o=this.src.revision(),s=0,c=!1;(!this.placed||i!==this.gi||a!==this.gj||o!==this.rev&&(this.wait<=0||r))&&(c=this.build(i,a,r||!this.placed),this.rev=o,this.wait=2);let l=this.lit;for(let e of l)e.live=0;this.lit=[],this.src.live((e,t)=>{let n=this.by.get(e);n&&(n.live=t,this.lit.push(n),t>0&&(n.arrived=1),e.share!==n.share&&(n.share=e.share,n.I=n.power*n.share,n.held>0&&(this.fill(n),s=1)))});let u=e=>{this.write(e)&&(s=1)};for(let e of this.arriving)e.arrived=r?1:Math.min(1,e.arrived+(c?0:n/ar)),u(e);l.forEach(u),this.lit.forEach(u);for(let e of this.list)e.l.power!==e.power&&(e.power=e.l.power,e.I=e.power*e.share,e.held>0&&(this.fill(e),s=1));if(this.arriving.length&&(this.arriving=this.arriving.filter(e=>e.arrived<1)),this.beams?.update(r)&&(s=1),c||s||Math.abs(e-this.fromX)+Math.abs(t-this.fromZ)>4){let n=280;for(let r of this.list){if(r.held<=0)continue;let i=r.l.x-e,a=r.l.z-t,o=n+r.l.range;i*i+a*a<o*o&&(n=Math.sqrt(i*i+a*a)-r.l.range)}this.near=Math.max(0,n-4),this.fromX=e,this.fromZ=t}return c?2:s}write(e){let t=g(0,1,e.arrived)*(1-e.live);if(t===e.held)return!1;let n=t>0!=e.held>0;return e.held=t,n&&this.over(e,!1),this.fill(e),!0}fill(e){let t=(J+e.i)*4,n=e.I*e.held,r=e.l.color,i=this.lamps;i[t]=r.r*n,i[t+1]=r.g*n,i[t+2]=r.b*n}mark(e){let t=0;for(let n=0;n<4;n++){let r=this.cells[e*4+n];if(r<0)break;this.slots[r].held>0&&(t|=1<<n)}this.open[e]=t}over(e,t){let n=Math.max(0,e.a0-this.gi),r=Math.min(159,e.a1-this.gi),i=Math.min(159,e.b1-this.gj);for(let a=Math.max(0,e.b0-this.gj);a<=i;a++)for(let e=n;e<=r;e++)t?this.clear(a*160+e):this.cells[(a*160+e)*4]>=0&&this.mark(a*160+e)}build(e,t,n){let r=this.x0+Y,i=this.z0+Y,a=e*4+Y,o=t*4+Y,s=e-this.gi,c=t-this.gj,l=!this.placed||s!==0||c!==0,u=[];this.src.around(a,o,440,e=>{or(e,a,o)&&u.push(e)}),u.length>2048&&(u=u.sort((e,t)=>Math.hypot(e.x-a,e.z-o)-Math.hypot(t.x-a,t.z-o)).slice(0,J));let d=++this.pass,f=[];for(let e of u){let t=this.by.get(e);t?t.seen=d:f.push(e)}if(!l&&!f.length&&u.length===this.list.length)return!1;let p=this.cells,m=this.wt,h=this.open,_=this.dirty,v=!this.placed||Math.abs(s)>=80||Math.abs(c)>=80;v?(p.fill(-1),m.fill(0),h.fill(0),_.fill(1)):l&&this.shift(s,c),this.gi=e,this.gj=t,this.x0=e*4,this.z0=t*4,this.placed=!0;let y=new Map,b=l;f.length!==u.length-this.list.length&&(this.list=this.list.filter(e=>e.seen===d||(this.by.delete(e.l),this.slots[e.i]=void 0,this.spare.push(e.i),this.beams?.drop(e.i),n||y.set(sr(e.l),e.arrived),v||(this.over(e,!0),b=!0),!1)),this.arriving=this.arriving.filter(e=>e.seen===d),this.lit=this.lit.filter(e=>e.seen===d));let x=f.map(e=>{let t=this.spare.pop()??this.slots.length,a=this.src.shareOf(e),o=e.power*a,s=e.range,c=n?1:(y.size?y.get(sr(e)):void 0)??+!or(e,r,i),l={l:e,i:t,share:a,power:e.power,I:o,rank:o,arrived:c,live:0,held:g(0,1,c),seen:d,a0:Math.floor((e.x-s)/4),a1:Math.floor((e.x+s)/4),b0:Math.floor((e.z-s)/4),b1:Math.floor((e.z+s)/4)},u=this.lamps,f=this.src.kneeOf(e);return u[t*4]=e.x,u[t*4+1]=e.y,u[t*4+2]=e.z,u[t*4+3]=s,u[(J+t)*4+3]=f,this.beams?.add(e,t,f),this.fill(l),this.slots[t]=l,this.list.push(l),this.by.set(e,l),c<1&&this.arriving.push(l),l});if(b)for(let e of this.list)this.place(e,!0);if(!v)for(let e of x)this.place(e,!1);if(b)for(let e=0;e<X;e++)_[e]&&(_[e]=0,p[e*4]>=0&&this.mark(e));return this.count=this.list.length,!0}clear(e){this.dirty[e]=1,this.open[e]=0;for(let t=e*4,n=t+4;t<n;t++)this.cells[t]=-1,this.wt[t]=0}shift(e,t){let n=Math.max(0,-e),r=Math.min(160,160-e),i=Math.max(0,-t),a=Math.min(160,160-t),o=(o,s)=>{for(let c=0;c<a-i;c++){let l=t>0?i+c:a-1-c,u=((l+t)*160+n+e)*s;o.copyWithin((l*160+n)*s,u,u+(r-n)*s)}};o(this.cells,4),o(this.wt,4),o(this.open,1);for(let e=0;e<160;e++)if(e<i||e>=a)for(let t=0;t<160;t++)this.clear(e*160+t);else{for(let t=0;t<n;t++)this.clear(e*160+t);for(let t=r;t<160;t++)this.clear(e*160+t)}}place(e,t){let{x:n,z:r,range:i}=e.l,a=i*i,o=1/a,s=this.cells,c=this.wt,l=this.dirty,u=+!!t,d=Math.max(0,e.a0-this.gi),f=Math.min(159,e.a1-this.gi),p=Math.min(159,e.b1-this.gj);for(let i=Math.max(0,e.b0-this.gj);i<=p;i++){let p=Math.abs(this.z0+(i+.5)*4-r),m=Math.max(0,p-2),h=Math.max(0,p-1);for(let r=d;r<=f;r++){let d=i*160+r;if(l[d]!==u)continue;let f=Math.abs(this.x0+(r+.5)*4-n),p=Math.max(0,f-2);if(p*p+m*m>=a)continue;let g=Math.max(0,f-1),_=g*g+h*h,v=Math.min(.98,(_+4)*o),y=1-v*v,b=Math.fround(e.rank*y*y/(_+6)+1e-9),x=d*4,S=3;if(!(c[x+S]>=b)){for(;S>0&&c[x+S-1]<b;)c[x+S]=c[x+S-1],s[x+S]=s[x+S-1],S--;c[x+S]=b,s[x+S]=e.i,t||this.mark(d)}}}}},Z=1024,lr=Math.ceil(25600/Z)*Z,ur=lr+J*2,dr=420,ei=560,ti=600,ni=(e,t)=>{t.needsUpdate=!0,e.initTexture(t)},ri=(e,n,r,a)=>{let o=new t(e,n,r,w,A);return o.minFilter=o.magFilter=i,o.generateMipmaps=!1,o.needsUpdate=!0,o.name=a,o};function ii(e){switch(e.kind){case`street`:case`signal`:case`post`:return e.height>=5.5?.16:.14;case`lot`:return .18;case`flood`:return .35;case`bollard`:return .08;case`beacon`:return .1;case`busstop`:case`shelter`:case`infra:fuel`:return .15;case`door`:case`site`:return .08;case`shop`:case`dressing`:return 0;case`landmark`:return e.height>=2&&e.height<16&&e.power>=12&&e.range>=10?.12:0;case`infra:construction`:return e.power>=100?.25:.08;default:return e.height>=3&&e.range>=12&&e.height<16?.14:.08}}var ai={emergency:[1,.8,12,90],search:[1.5,6,200,1e4],torch:[1,3,40,80],flash:[1,3,20,100],fire:[1.5,1.5,18,100],tail:[.6,.3,8,40]},oi=class{grid;data=new Float32Array(ur*4).fill(-1);sent;halos;stats={held:0,tiles:0,grid:0,moving:0,halos:0};ctx;pool;src;tiles=null;live=new Map;owned=new Map;gone=()=>!1;moving;link={night:0,lampLevel:0,lampRange:100,lampMax:24,lamps:{count:0,max:24,list:Array.from({length:24},()=>({pos:[0,0,0],color:[0,0,0],dir:[0,0,0]}))}};at=new rt(1e9,1e9);haloAt=new rt(1e9,1e9);haloU=v.uniform(new tt).setGroup(v.renderGroup);haloStale=!0;shown=0;budget;loading=[];gain=1;constructor(e,t,n,i){this.ctx=e,this.pool=t.host.lamps,this.budget=Math.min(n,8),this.src=this.pool.source(),this.grid=new cr({...this.src,live:()=>{}}),this.sent=i,this.moving=new r(e,t),this.moving.open();let a=new E;a.setAttribute(`position`,new k([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3)),a.setIndex([0,1,2,0,2,3]);let o=new te(new Float32Array(ti*4),4),c=new te(new Float32Array(ti*4),4);o.setUsage(oe),c.setUsage(oe),a.setAttribute(`haloA`,o),a.setAttribute(`haloB`,c),a.instanceCount=0,a.boundingSphere=new le(new b,1e5);let l=new it;l.name=`gllight.halos`,l.transparent=!0,l.depthWrite=!1,l.fog=!1,l.side=ne,l.blending=_,l.blendSrc=s,l.blendDst=s,l.blendSrcAlpha=de,l.blendDstAlpha=s;let u=v.glslFn(`vec4 glHaloAt(vec2 c, vec4 a, vec4 u, mat4 view, mat4 proj, vec3 eye) {
      vec3 v = eye - a.xyz; float d = max(length(v), 1e-3);
      float r = max(a.w * (5.0 + 9.0 * u.y), d * u.z * 5.0);
      vec4 p = view * vec4(a.xyz + v / d * min(0.6 + d * 0.004, d * 0.5), 1.0);
      p.xy += c * r;
      return proj * p;
    }`),d=v.glslFn(`vec4 glHaloTint(vec4 a, vec4 b, vec4 u, vec3 eye) {
      float d = length(eye - a.xyz), r0 = a.w * (5.0 + 9.0 * u.y), r = max(r0, d * u.z * 5.0);
      float k = u.x * (r0 * r0) / (r * r) * exp(-d * u.w * 0.6) * (1.0 - smoothstep(${224 .toFixed(1)}, ${308 .toFixed(1)}, d));
      return vec4(b.rgb * k, b.w);
    }`),f=v.glslFn(`vec4 glHalo(vec2 c, vec4 t, float haze) {
      float q = dot(c, c); if (q > 1.0) discard;
      float core = exp(-q * 90.0) * 14.0, glow = exp(-q * 14.0) * 0.5 + (1.0 - q) * (1.0 - q) / (1.0 + q * 20.0) * (0.12 + 0.5 * haze);
      return vec4(t.rgb * (core * t.a + glow), 0.0);
    }`),p=v.attribute(`haloA`,`vec4`),m=v.attribute(`haloB`,`vec4`),h=v.positionGeometry.xy;l.vertexNode=u(h,p,this.haloU,v.cameraViewMatrix,v.cameraProjectionMatrix,v.cameraPosition),l.fragmentNode=f(v.varying(h),v.varying(d(p,m,this.haloU,v.cameraPosition)),this.haloU.y),this.halos=new D(a,l),this.halos.name=`gllight.halos`,this.halos.frustumCulled=!1,this.halos.visible=!1,this.halos.renderOrder=9,this.halos.matrixAutoUpdate=!1,e.scene.add(this.halos)}setTiles(e){this.tiles=e,this.at.set(1e9,1e9)}watch(e){if(e?.onChange){this.gone=t=>!!e.gone?.(t),e.onChange(e=>{for(let t of this.owned.get(e)??[])this.light(t,!this.gone(e))});for(let[e,t]of this.owned)if(this.gone(e))for(let e of t)this.light(e,!1)}}light(e,t){if(t===!!e.off)return;if(this.haloStale=!0,!t){e.off(),e.off=null,this.stats.held--;return}let n=e.b;e.off=this.pool.add({x:n.x,y:n.y,z:n.z},new o(n.r,n.g,n.b),n.intensity<0?void 0:n.intensity,n.range,!1);let r=this.pool.full?.get(e.off)?.[0];r&&(r.share=n.share,r.rev=1/0,r.knee=Math.min(Math.max(1,n.range/3)**2/3,n.height*n.height)),this.stats.held++}follow(e,t){let n=this.tiles;if(!n||Math.hypot(e-this.at.x,t-this.at.y)<24)return this.loading.length?Promise.all(this.loading).then(()=>{}):null;this.at.set(e,t);for(let[r,i]of this.live)if(!(!i||n.gap(r,e,t)<ei)){for(let e of i){this.light(e,!1);let t=this.owned.get(e.b.owner);t&&(t.splice(t.indexOf(e),1),t.length||this.owned.delete(e.b.owner))}this.live.delete(r)}for(let r of n.near(e,t,dr)){if(this.live.has(r)||n.gap(r,e,t)>dr)continue;this.live.set(r,null);let i=n.tile(r).then(e=>{if(this.tiles!==n)return;let t=e.map(e=>({b:e,off:null,head:ii(e)}));for(let e of t){let t=!1;for(let n of this.pool.around(e.b.x,e.b.z,.5))if(Math.abs(n.x-e.b.x)<.3&&Math.abs(n.z-e.b.z)<.3&&Math.abs(n.y-e.b.y)<.5){t=!0;break}if(!t){if(e.b.owner){let t=this.owned.get(e.b.owner);t?t.push(e):this.owned.set(e.b.owner,[e])}this.light(e,!(e.b.owner&&this.gone(e.b.owner)))}}this.live.set(r,t),this.fresh=!0}).catch(e=>{console.warn(`[gllight] lamps`,e),this.live.set(r,[])});this.loading.push(i),i.then(()=>{this.loading.splice(this.loading.indexOf(i),1)})}return this.stats.tiles=this.live.size,this.loading.length?Promise.all(this.loading).then(()=>{}):null}fresh=!1;update(e,t,n,r,i,a,o,s,c){let l=Math.min(1,Math.max(0,this.src.level())),u=this.shown<=.001;this.shown=i?l:this.shown+Math.max(-r*2.5,Math.min(r*2.5,l-this.shown));let d=this.shown>.001;if(d){let e=this.grid.update(t,n,r,u||i||this.fresh);this.fresh=!1,e&&(e>1&&this.data.set(this.grid.cells),this.data.set(this.grid.lamps,lr*4),this.sent()),this.stats.grid=this.grid.count,(this.haloStale||Math.hypot(t-this.haloAt.x,n-this.haloAt.y)>30)&&this.placeHalos(t,n),this.haloU.value.set(this.shown,o,s,c)}this.halos.visible=d&&this.stats.halos>0;let f=0;if(this.budget>0){this.link.night=a,this.moving.gather(this.link);let r=this.link.lamps;for(let i=0;i<r.count&&f<this.budget;i++){let a=r.list[i],o=ai[a.kind];if(!o||a.kind===`fire`&&a.id===16777217||Math.hypot(a.pos[0]-t,a.pos[2]-n)>o[3])continue;let s=Math.min(a.range,o[2]),c=Math.max(1,s/3)**2,l=Math.max(a.color[0],a.color[1],a.color[2]);if(l<=0)continue;let u=Math.min(o[0],o[1]*c/l),d=(q.moving+f*3)*4,p=a.kind===`emergency`?.3*l:0,m=a.kind===`emergency`?.7:1;e[d]=a.pos[0],e[d+1]=a.pos[1],e[d+2]=a.pos[2],e[d+3]=s;for(let t=0;t<3;t++)e[d+4+t]=(a.color[t]*m+p)*u,e[d+8+t]=a.dir[t];e[d+7]=c/2,e[d+11]=a.cone,f++}}this.stats.moving=f;let p=q.grid*4;e[p]=this.grid.x0,e[p+1]=this.grid.z0,e[p+2]=d?this.shown*this.gain:0,e[p+3]=f}placeHalos(e,t){this.haloStale=!1,this.haloAt.set(e,t);let n=[];for(let r of this.live.values())for(let i of r??[]){if(!i.off||!i.head)continue;let r=Math.hypot(i.b.x-e,i.b.z-t);r<338&&n.push([r,i])}n.length>ti&&n.sort((e,t)=>e[0]-t[0]);let r=this.halos.geometry,i=r.getAttribute(`haloA`),a=r.getAttribute(`haloB`),o=Math.min(n.length,ti);for(let e=0;e<o;e++){let{b:t,head:r}=n[e][1],o=Math.max(t.r,t.g,t.b,.001),s=(.5+.5*P(4,100,t.power))/o;i.setXYZW(e,t.x,t.y,t.z,r),a.setXYZW(e,(t.r*.7+o*.3)*s,(t.g*.7+o*.3)*s,(t.b*.7+o*.3)*s,1)}i.needsUpdate=a.needsUpdate=!0,r.instanceCount=o,this.stats.halos=o}dispose(){for(let e of this.live.values())for(let t of e??[])this.light(t,!1);this.live.clear(),this.owned.clear(),this.tiles=null,this.moving.close(),this.halos.removeFromParent(),this.halos.geometry.dispose(),this.halos.material.dispose()}},si=260,ci=.2,Q=e=>v.uniform(e).setGroup(v.renderGroup),li=[[-.7,-.3],[.7,.3],[.3,-.7],[-.3,.7]],ui=class{target;depth;strength=Q(1);stats={redraws:0,ms:0};r;plan;maps;cast;toLight=Q(new b(0,1,0));orient=new d;inv=new d;c=new b;fwd=new b;flip;reversed;constructor(e,t,n){this.r=e,this.plan=t,this.cast=n,this.reversed=!!this.r.reversedDepthBuffer;let r=Math.max(2,t.radii.length),i=t.size,a=new j(i,i,void 0,void 0,void 0,void 0,void 0,void 0,void 0,void 0,r);a.compareFunction=this.reversed?ce:et,a.isArrayTexture=!0,a.minFilter=a.magFilter=ue,a.name=`gllight.shadow`;let o=new y(i,i,{count:0,depth:r,useArrayDepthTexture:!0});o.depthTexture=a,this.target=o,this.depth=a,this.r._textures?.updateRenderTarget?.(o),this.flip=new d().set(.5,0,0,.5,0,.5,0,.5,0,0,this.reversed?1:.5,this.reversed?0:.5,0,0,0,1),this.maps=t.radii.map(e=>({cam:new h,frustum:new ee,m:new d,info:new tt(1,1,0,0),at:new b,dir:new b,valid:!1,stale:!1,age:0,radius:e}))}invalidate(e,t){for(let n of this.maps){if(e&&t&&n.valid){let r=Math.max(e[0]-n.at.x,n.at.x-t[0],0),i=Math.max(e[2]-n.at.z,n.at.z-t[2],0);if(Math.hypot(r,i)>n.radius*1.5+60)continue}n.stale=!0}}update(e,t,n,r,i){let a=e.matrixWorld.elements;this.fwd.set(-a[8],0,-a[10]);let o=this.fwd.length();o>.001&&this.fwd.multiplyScalar(1/o);let s=0;for(let e=0;e<this.maps.length;e++){let c=this.maps[e],l=c.radius;c.age+=r;let u=l*.55*Math.min(1,o*1.5);this.c.set(a[12]+this.fwd.x*u,n,a[14]+this.fwd.z*u);let d=Math.hypot(this.c.x-c.at.x,this.c.z-c.at.z)>l*ci||Math.abs(n-c.at.y)>30,f=c.dir.dot(t);!(!c.valid||d||f<.995||f<.99995&&c.age>1+e*2||c.stale&&(i||c.age>1+e*2))||s&&!i&&c.valid&&f>.9||(this.draw(e,t),s++)}this.toLight.value.copy(t)}draw(e,t){let n=this.maps[e],r=n.radius,i=2*r/this.plan.size,a=n.cam;n.at.copy(this.c),n.dir.copy(t),n.valid=!0,n.stale=!1,n.age=0;let o=Math.abs(t.y)>.99?new b(0,0,1):m.DEFAULT_UP;this.orient.lookAt(t,new b,o),this.inv.copy(this.orient).transpose();let s=this.c.applyMatrix4(this.inv);s.x=Math.round(s.x/i)*i,s.y=Math.round(s.y/i)*i,s.z=Math.ceil(s.z/8)*8+r+si,s.applyMatrix4(this.orient),a.position.copy(s),a.quaternion.setFromRotationMatrix(this.orient),a.left=a.bottom=-r,a.right=a.top=r,a.near=1,a.far=2*r+si+40,a.coordinateSystem=this.r.coordinateSystem??p,a._reversedDepth=this.reversed,a.updateProjectionMatrix(),a.updateMatrixWorld(!0),n.m.multiplyMatrices(a.projectionMatrix,a.matrixWorldInverse),n.frustum.setFromProjectionMatrix(n.m,a.coordinateSystem,this.reversed),n.m.premultiply(this.flip),n.info.set(i,a.far-a.near,1,0);let c=this.r,l=c.getRenderTarget(),u=c.autoClear,d=c.getRenderObjectFunction?.()??null,f=c.getMRT?.()??null,h=performance.now();c.setRenderTarget(this.target,e),c.autoClear=!0,f&&c.setMRT(null);try{this.cast({camera:a,frustum:n.frustum,index:e,radius:r,texel:i,minRadius:Math.max(.25,i*6),center:n.at})}finally{c.setRenderObjectFunction?.(d),f&&c.setMRT(f),c.autoClear=u,c.setRenderTarget(l)}this.stats.redraws++,this.stats.ms+=performance.now()-h}vis(e,t,n=this.plan.taps,r){let i=this.plan.size,a=this.reversed?-1:1,o=this.maps.length,s=n<=1?[[0,0]]:li.slice(0,n);return l(()=>{let n=$(1).toVar(),c=C(e).toVar(),l=C(t).toVar(),u=()=>{let e=v.dot(l,this.toLight).toVar(),t=l.mul(e.lessThan(0).select($(-1),$(1))).toVar(),r=v.sqrt(re(e.mul(e).oneMinus())).toVar(),u=$(0).toVar();for(let e=0;e<o;e++){let l=Q(this.maps[e].m),d=Q(this.maps[e].info);ae(u.lessThan(.5).and(d.z.greaterThan(0)),()=>{let f=l.mul(T(c.add(t.mul(d.x.mul(r.mul(1.5).add(.6)))).add(this.toLight.mul(d.x.mul(.8))),1)).xyz.toVar(),p=M(v.abs(f.x.sub(.5)),v.abs(f.y.sub(.5))).toVar();ae(p.lessThan(.49),()=>{let t=N(f.x,f.y.oneMinus()),r=f.z.sub(d.x.mul(.5*a).div(d.y)),c=e===o-1&&o>1?s.slice(0,2):s,l=c.map(([n,a])=>v.texture(this.depth,t.add(N(n*1.2/i,a*1.2/i))).depth(v.int(e)).compare(r)).reduce((e,t)=>e.add(t)).mul(1/c.length);n.assign(e===o-1?se(l,1,S(.4,.49,p)):l),u.assign(1)})})}};return r?ae(r,u):u(),se($(1),n,this.strength)})()}at(e){let t=this.maps.length;return l(()=>{let n=T(0,0,0,-1).toVar(),r=T(e,1).toVar();for(let e=t-1;e>=0;e--){let t=Q(this.maps[e].m).mul(r).toVar(),i=M(v.abs(t.x.sub(.5)),v.abs(t.y.sub(.5)));n.assign(v.select(i.lessThan(.49).and(Q(this.maps[e].info).z.greaterThan(0)),T(t.xyz,e),n))}let i=v.texture(this.depth,N(n.x,n.y.oneMinus())).depth(v.int(M(n.w,0))).compare(n.z);return se($(1),i,v.step(0,n.w).mul(this.strength))})()}dispose(){this.target.dispose(),this.depth.dispose()}},di={low:{shadow:null,perCell:3,moving:3,cheap:!0},medium:{shadow:{size:1536,radii:[40,160],taps:2},perCell:4,moving:5,cheap:!1},high:{shadow:{size:2048,radii:[40,200],taps:4},perCell:4,moving:8,cheap:!1},ultra:{shadow:{size:2048,radii:[40,220],taps:4},perCell:4,moving:8,cheap:!1}},ea=e=>.2126*e[0]+.7152*e[1]+.0722*e[2],ta=q.moving+24,na=ta+ur,e=class e{stats={frames:0,ms:0};tune={fill:1,bounce:.5,knee:2.5,glow:1,lamps:1};hooks;night;shadow=null;lamps=null;gl;ctx;env=null;plan;tiles;hiding=null;S=new Float32Array(ta*4);tabNode;fns=null;own=null;send=()=>{};occ=[1,1,1,1];driven=[NaN,NaN];dead=!1;side=v.property(`float`,`glSide`);win=v.varyingProperty(`vec4`,`vGlWin`);dir=new b(0,1,0);undo=[];static async open(t){let n=e=>t.get(e).catch(()=>null),r=performance.now(),[i,a]=await Promise.all([en.open(n).catch(e=>(console.warn(`[gllight] lamps`,e),null)),dn(t.layers,n)]),o=new e(t,new tr(a),i);return o.stats.loadMs=Math.round(performance.now()-r),o}constructor(e,t,n){this.gl=e,this.ctx=e.ctx,this.night=t,this.tiles=n,e.query;let r=this.plan={...di[e.config.tier]??di.high};e.config.shadows?r.shadow??={size:1024,radii:[80],taps:1}:r.shadow=null,this.lend(e.layers),Object.assign(this.stats,{night:t.stats}),u.notes.gllight=this.stats,e.shared.gllight=this,globalThis.__gllight=this,this.hooks={side:na+t.data.length/4,vertex:e=>{e.shadow||this.win.assign(this.place().entry(this.tabNode,e.id,e.extra,e.rawUv))},material:(e,t,n,r)=>this.material(e,t,n,r),gameShadows:!1,changed:(e,t)=>this.shadow?.invalidate(e,t)},this.await()}place(){var e;if(this.fns)return this.fns;let{gl:t,night:n,plan:r}=this,i=na+n.data.length/4,a=t.table.side?.(`light`),o,s=0,c=Z,l;if(a)({data:o,at:s,stride:c}=a),l=t.table.texture,this.send=(e,n)=>{a.touch(e,n),t.table.flush?.()};else{let e=Math.ceil(i/Z);o=new Float32Array(e*Z*4);let t=this.own=ri(o,Z,e,`gllight.table`);l=t,this.send=()=>ni(this.ctx.renderer,t)}this.tabNode=v.texture(l),this.store=o,this.sendNight(),this.sendLamps();let u={stride:c,state:s,lamps:s+ta,night:s+na},d=n.ranges,f=v.glsl(((e={perRow:256,room:U.room,cheap:r.cheap,ranges:d,at:u}).ranges,`
vec3 gOutI, gOutR, gOutS;
float gShare;
vec3 gP, gN, gG, gV, gAlb, gDiff, gF0, gD, gS, gE, gKey;
// From glshade: wrap, sky gain, specular gain, 1 when given.
vec4 gMore = vec4(0.0, 1.0, 1.0, 0.0);
float gOwn = 0.0;
float gRough, gMetal, gAo, gGlass, gLeaf, gSoft, gGloss, gDist, gNv, gSun, gKeep, gPave, gWater;

vec4 gAt(sampler2D t, int i) { return texelFetch(t, ivec2(i % ${e.at.stride}, i / ${e.at.stride}), 0); }
vec4 gU(sampler2D t, int i) { return gAt(t, ${e.at.state} + i); }
float gSat(float x) { return clamp(x, 0.0, 1.0); }
float gLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float gSq(float x) { return x * x; }
vec3 gHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
vec4 gRow(sampler2D t, int e, int k) { return gAt(t, ${e.at.night} + e * 4 + k); }
float gUnder(float d, float s) { return smoothstep(d - 0.015, d + 0.015, s * 1.03 - 0.015); }

// Light arriving along L, added to gD and gS.
void gAdd(vec3 E, vec3 L, float streak) {
  float nl = dot(gN, L);
  float d = gSat(nl);
  if (gLeaf > 0.0) {
    float back = gSat(-dot(gV, L));
    float wrapd = gSat((nl + 0.6) / 1.6);
    d = mix(d, wrapd * 0.9 + 0.25 + 0.6 * back * back * back, gLeaf);
  }
  if (d <= 0.0) return;
  gD += E * d;
  if (streak < 0.0 || gLeaf > 0.5) return;
  vec3 H = normalize(L + gV);
  float nh = gSat(dot(gN, H));
  float a = gRough * gRough, a2 = a * a;
  float den = nh * nh * (a2 - 1.0) + 1.0;
  if (streak > 0.0) {
    // Wet paving stretches highlights toward the eye.
    vec3 T = normalize(vec3(gV.x, 0.0, gV.z) + vec3(1e-4, 0.0, 0.0));
    vec3 B = vec3(-T.z, 0.0, T.x);
    float at = mix(a, 0.55, streak * 0.8), ab = mix(a, 0.05, streak * 0.7);
    float q = gSq(dot(H, T) / at) + gSq(dot(H, B) / ab) + nh * nh;
    float fr0 = 1.0 - gSat(dot(gV, H)); fr0 = fr0 * fr0 * fr0 * fr0 * fr0;
    gS += E * (gF0 + (1.0 - gF0) * fr0) * min(d / (3.14159 * at * ab * q * q) * 0.25 / max(d * gNv + 0.1, 0.2), 24.0);
    return;
  }
  float fr = 1.0 - gSat(dot(gV, H)); float f2 = fr * fr; fr = f2 * f2 * fr;
  float vis = 0.5 / max(d * (gNv * (1.0 - a) + a) + gNv * (d * (1.0 - a) + a), 1e-3);
  gS += E * (gF0 + (1.0 - gF0) * fr) * min(a2 / (3.14159 * den * den) * vis * d, 16.0);
}

// Soft light pooled from one side of an opening. Mean near 1.
float gSoftLight(vec2 u, vec3 r, float aspect) {
  float sx = r.x > 0.5 ? mix(0.7, 1.15, r.x * 2.0 - 1.0) : mix(-0.15, 0.3, r.x * 2.0);
  float sy = fract(r.z * 9.7) > 0.7 ? mix(0.05, 0.4, fract(r.y * 7.7)) : mix(0.55, 1.1, r.y);
  float n = gSat(1.0 - length(vec2((u.x - sx) * aspect, u.y - sy)) / mix(1.05, 1.6, r.z));
  return mix(0.08, 1.0, n * (n * 0.6 + 0.4)) * 2.4;
}

// A plain room behind glass: walls, a ceiling with fittings, a floor and furniture. Mean near 1.
float gRoom(vec2 at, vec2 hs, vec2 sl, vec3 r, float aa, float deep) {
  float hw = max(hs.x + 0.8, 1.6), lo = -hs.y - 0.8, hi = hs.y + 0.4;
  vec2 s = vec2(abs(sl.x) < 1e-3 ? 1e-3 : sl.x, abs(sl.y) < 1e-3 ? 1e-3 : sl.y);
  float tx = ((s.x > 0.0 ? hw : -hw) - at.x) / s.x, ty = ((s.y > 0.0 ? hi : lo) - at.y) / s.y;
  float t = max(min(min(tx, ty), deep), 0.0);
  vec2 p = at + sl * t;
  float up = gSat((p.y - lo) / (hi - lo));
  float c = (tx < deep ? 0.8 : 1.15) * mix(0.6, 1.3, up);
  c *= mix(0.55, 1.0, smoothstep(0.45, 0.45 + aa, abs(fract((p.x + t) / 3.1 + r.y) - 0.5) * 3.1 - (up > 0.75 ? 9.0 : 0.0)));
  if (ty < min(tx, deep)) {
    vec2 g = abs(fract(vec2(p.x, t) / 2.2) - 0.5) * 2.2;
    c = s.y > 0.0 ? mix(0.8, 3.0, gSat((0.35 - max(g.x * 0.7, g.y * 1.6)) / (aa * 3.0) + 0.5)) : 0.45;
  }
  vec2 m = at + sl * (deep * 0.45);
  float desk = gSat((lo + 0.95 - m.y) / aa + 0.5) * step(0.25, fract(m.x / 2.6 + r.z)) * step(deep * 0.45, t);
  return mix(c, 0.4, desk);
}

// Emission of table entry e. Returns the share of the daytime surface that gives way.
float gNight(sampler2D tab, sampler2D st, int e, vec2 uv, vec3 texel, vec3 mask, vec3 carried, float px) {
  vec4 C = gRow(tab, e, 2);
  int kind = int(C.x + 0.5);
  vec4 A = gRow(tab, e, 0);
  vec4 N = gU(st, ${q.night});
  float dusk = N.x;
  if (kind == 1) {
    int bits = int(C.y + 0.5), src = bits & 7;
    vec3 v = vec3(1.0);
    if (src == 1) v = gAlb; else if (src == 2) v = texel; else if (src == 3) v = mask; else if (src == 5) v = carried;
    // Far shells store the square root of their glow, which the sRGB decode has nearly undone.
    else if (src == 4) v = vec3(mix(mask.b, mask.r, gSat((N.y - 0.45) / 0.55)));
    if ((bits & 8) != 0) {
      vec4 bk = gRow(tab, e, 1);
      float span = 0.03 + (max(bk.x, max(bk.y, bk.z)) + min(bk.x, min(bk.y, bk.z))) * 0.12;
      v *= mix(bk.w, 1.0, smoothstep(span * 0.4, span * 1.5 + 0.04, length(v - bk.xyz)));
    }
    vec3 c = A.rgb * v;
    if ((bits & 32) != 0) {
      float t = N.w + float(e % 97) * 1.37;
      c *= mix(1.0, mix(0.35, 1.0, step(0.35, fract(sin(floor(t * 13.0)) * 4375.85))), smoothstep(0.97, 0.99, sin(t * 0.45)));
    }
    if ((bits & 64) != 0) {
      vec3 q = floor(gP / vec3(5.0, 3.4, 5.0)); vec3 r = gHash(q.xz + q.y * 13.1);
      c *= mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.8, 0.58), r.y) * mix(0.06, mix(0.6, 1.2, r.z), gUnder(r.x, 0.45 * N.y));
    }
    float top = max(c.r, max(c.g, c.b));
    if (A.w > 0.0 && top > A.w) { float o = top / A.w - 1.0; c *= A.w * (1.0 + o / (1.0 + o)) / top; }
    gE = max(c, carried * (1.0 - smoothstep(0.0, 0.3, dusk)));
    return (bits & 16) != 0 ? 1.0 : 0.0;
  }
  float clear = gGlass;
  if (clear <= 0.01) return 0.0;
  vec4 B = gRow(tab, e, 1);
  vec3 T = normalize(vec3(gG.z, 0.0, -gG.x) + vec3(1e-5, 0.0, 0.0));
  float cosv = abs(dot(gV, gG));
  vec2 sl = vec2(-dot(gV, T), -gV.y) / max(cosv, 0.25);
  px /= sqrt(max(cosv, 0.1));
  vec3 col, mean, r;
  vec2 c, hs;
  float shows = 1.0, far = 0.0, coat = 1.0;
  if (kind == 2 || kind == 5) {
    if (uv == vec2(0.0)) uv = vec2(dot(gP, T), gP.y);
    vec4 D = gRow(tab, e, 3);
    int fl = int(C.z + 0.5);
    bool cont = (fl & 1) != 0;
    vec2 id = floor(uv / A.xy);
    hs = A.zw;
    c = uv - id * A.xy - B.xy;
    if (!cont) c.x = uv.x - (floor(uv.x / D.x)) * D.x - B.x;
    if (kind == 5) {
      float x = (fract((uv.x + sl.x * 5.0) / 7.2) - 0.5) * 7.2;
      float v = C.y > 3.5 ? 0.0 : C.y > 2.5 ? 0.04 : (0.045 + 0.06 / (x * x * 0.6 + 1.0)) * (C.y > 1.5 ? 0.4 : 1.0);
      gE += vec3(1.0, 0.9, 0.76) * v * smoothstep(0.15, 0.6, dusk) * clear;
      return clear;
    }
    int k = int(C.y + 0.5);
    float home = k == 1 ? 1.0 : 0.0, shown = k >= 2 ? 0.8 : 0.65;
    float share = gSat(B.w * gU(st, ${q.occ})[k] * (1.0 + 0.1 * home));
    if (share <= 0.0) return clear;
    if ((fl & 4) != 0) coat = 0.65;
    mean = vec3(1.0, 0.72, 0.48) * (share * (shown * 0.72 + 0.04) * smoothstep(0.05, 0.6, dusk) * ${K(e.room)});
    far = smoothstep(0.25, 0.7, px / max(min(hs.x, hs.y) * 2.0, 0.3));
    col = mean; r = vec3(0.5);
    if (far < 1.0) {
      float seed = B.z;
      if ((fl & 2) != 0) {
        // Lone panes share one seed across the city, so tell them apart by where they stand.
        vec2 at = floor((gP.xz - T.xz * uv.x) / 6.0);
        seed += at.x * 7.13 + at.y * 3.71;
        if (B.w < 0.8 && k < 2) id.y += floor((gP.y - uv.y + 0.1371) / 2.4) * 2.0;
      }
      vec2 so = fract(vec2(seed * 0.1371, seed * 0.2913)) * 97.0;
      vec3 b = gHash(so + 11.3), r1 = gHash(id + so), r2 = gHash(id * 1.37 + so.yx + 23.7);
      vec3 z = gHash(vec2(floor((id.x + id.y * home) / (3.0 - home)), id.y) + so + 5.1);
      float draw = k == 1 ? fract(id.x * 0.414 + id.y * 0.732 + b.x + r1.y * 0.2) : r1.y;
      if (fract(r1.z * 17.3 + r2.y * 3.1) < vec4(0.6, 0.5, 0.7, 0.8)[k]) draw = k == 1 ? fract(floor((id.x + id.y) / 2.0) * 0.618 + id.y * 0.414 + b.y + z.x * 0.15) : z.x;
      float on = gUnder(draw, share) * smoothstep(0.05 + r1.z * 0.3, 0.3 + r1.z * 0.3, dusk);
      r = vec3(fract(r2.y * 7.13 + r1.x * 3.1), fract(r2.z * 5.3), fract(r1.z * 6.1 + r2.x));
      vec3 l = mix(vec3(1.0, 0.8, 0.6), vec3(0.9, 0.95, 1.0), gSat(b.z * 1.2 + (r2.x - 0.5) * 0.5));
      if (k == 1) l = z.z > 0.8 ? vec3(0.86, 0.93, 1.0) : mix(vec3(1.0, 0.68, 0.42), vec3(1.0, 0.86, 0.7), min(mix(z.z, r2.x, 0.5) * 1.2, 1.0));
      else if (k == 2 && b.z < 0.5) l = mix(vec3(1.0, 0.68, 0.4), vec3(1.0, 0.9, 0.7), min(mix(z.z, r2.x, 0.3) * 1.3, 1.0));
      l = mix(l, vec3(1.0, 0.68, 0.4), k >= 2 ? 0.35 : 0.6);
      l = max(mix(vec3(gLum(l)), l, 1.3), 0.0);
      shows = step(fract(id.x * 0.7549 + id.y * 0.5698 + b.z + r2.x * 0.35), shown);
      col = l * on * mix(0.15, mix(0.5, 1.2, fract(r1.x * 7.31)), shows) * ${K(e.room)};
    }
  } else {
    col = mean = A.rgb;
    r = gHash(vec2(A.w, 3.7));
    c = uv - B.xy; hs = B.zw;
    if (kind == 4) {
      // One pool of light per bay of a shopfront.
      float bw = C.y, n = max(1.0, floor(hs.x * 2.0 / bw + 0.5)), w = hs.x * 2.0 / n;
      c.x = (fract(clamp((c.x + hs.x) / (hs.x * 2.0), 0.0, 0.999) * n) - 0.5) * w; hs.x = w * 0.5;
    } else far = smoothstep(0.3, 0.8, px / max(min(hs.x, hs.y) * 2.0, 0.3));
  }
  if (far < 1.0 && col.r + col.g + col.b > 0.0) {
    c = clamp(c, -hs, hs);
    vec2 u = c / (hs * 2.0) + 0.5;
    float soft = gSoftLight(u, r, clamp(hs.x / hs.y, 0.8, 1.8));
    float room = 1.0;
    ${e.cheap?``:`float reach = kind == 4 ? 80.0 : 40.0;
    float near = (1.0 - smoothstep(reach * 0.7, reach, gDist)) * shows;
    if (near > 0.0) {
      room = gRoom(c, hs, sl, r, px * 1.5, kind == 4 ? 7.0 : 3.5 + 2.0 * r.x);
      float b = fract(r.y * 5.17 + r.z);
      if (kind != 4 && b < 0.4) room = mix(room, 0.9, gSat((u.y - 1.0 + b * 2.2) * hs.y * 2.0 / px));
      room = mix(1.0, room, near);
    }`}
    float edge = min(hs.x - abs(c.x), hs.y - abs(c.y));
    float fall = kind == 4 ? mix(0.8, 1.15, u.y) : mix(1.0, soft, kind == 3 ? 0.3 : 0.75);
    col *= room * fall * mix(0.75, 1.05, smoothstep(0.0, max(px * 2.0, 0.25), edge));
  }
  float g2 = gSq(1.0 - cosv);
  col = mix(col, mean, far) * 0.95 * coat * (1.0 - 0.5 * min(g2 * g2 * 1.3, 1.0)) * clear;
  float v = gLum(col) / 1.1;
  gE += col * inversesqrt(1.0 + v * v);
  return clear;
}

float gLampFall(float d2, float range, float k2) {
  float q = d2 / (range * range), w = gSat(1.0 - q * q), u = max(k2 - d2, 0.0);
  return w * w / max(d2 + u * u / max(2.0 * k2, 0.01), 0.6);
}

// What glass and wet ground mirror: sky above, a dim street below.
vec3 gMirror(sampler2D st, vec3 R, float rough, float wallK) {
  vec4 H = gU(st, ${q.horizon}), Z = gU(st, ${q.zenith}), G = gU(st, ${q.ground});
  float y = R.y;
  vec3 sky = mix(H.rgb, Z.rgb, sqrt(gSat(y)));
  vec4 S = gU(st, ${q.sunDir});
  sky += gU(st, ${q.fogSun}).rgb * pow(gSat(dot(R, S.xyz)), 6.0) * 1.5;
  float edge = 0.04 + rough * 0.6;
  // Buildings across the street stand in front of the low sky.
  float az = atan(R.z, R.x);
  float block = H.w * wallK * (0.55 + 0.3 * sin(az * 7.0 + gP.x * 0.03) + 0.15 * sin(az * 23.0 + gP.z * 0.05));
  vec3 wall = G.rgb * 0.9 + gU(st, ${q.sky}).rgb * 0.12;
  return mix(mix(G.rgb, wall, smoothstep(-0.3, 0.0, y)), sky, smoothstep(block - edge, block + edge, y));
}
`)),p=v.glsl(((e,t,n,r,i,a,o)=>`
vec4 gL(sampler2D t, int i) { return gAt(t, ${o} + i); }
void glPrepare(sampler2D st, sampler2D tab, sampler2D noise, vec3 P, vec3 N, vec3 G, vec3 eye, vec3 alb, vec3 emis, vec3 mat, vec4 win, vec4 given, vec3 texel, vec3 mask, float open) {
  gP = P; gN = normalize(N); gG = normalize(G);
  vec3 v = eye - P; gDist = max(length(v), 1e-3); gV = v / gDist;
  gAlb = max(alb, 0.0); gRough = clamp(mat.x, 0.05, 1.0); gMetal = gSat(mat.y); gAo = gSat(mat.z);
  gE = max(emis, 0.0);
  gD = vec3(0.0); gS = vec3(0.0); gKey = vec3(0.0); gGloss = 0.0; gKeep = 1.0;
  int cls = int(win.w + 0.5), wetc = cls & 3, e = int(win.z + 0.5), hint = int(given.y + 0.5);
  // Hints from shading win; its default of paving on every surface leaves the choice to the material.
  if (hint == 0 || hint == 2) wetc = hint;
  gLeaf = gSat(given.z); gGlass = max(gSat(given.x), float((cls >> 3) & 1)); gSun = given.w;
  if (gMore.w > 0.5) {
    // glshade lights its own glass and leaves frames out of the mask.
    gGlass = gSat(given.x); gOwn = 1.0;
    gE *= 1.0 - gGlass * smoothstep(0.1, 0.8, gU(st, ${q.night}).x) * 0.7;
  } else if (gGlass > 0.0) {
    // Glass mirrors its surroundings whatever stand-in colour the shading gave it.
    gAlb = mix(gAlb, vec3(0.02, 0.025, 0.03), gGlass);
    gRough = mix(gRough, 0.08, gGlass); gMetal *= 1.0 - gGlass;
    gE *= 1.0 - gGlass;
  }
  gWater = wetc == 0 && gGlass < 0.5 && gMore.z > 0.5 && gG.y > 0.95 && gRough < 0.3 ? 1.0 : 0.0;
  float green = smoothstep(0.008, 0.04, gAlb.g - max(gAlb.r, gAlb.b)) * smoothstep(-0.005, 0.01, gAlb.r - gAlb.b);
  gSoft = max(gLeaf, wetc == 2 ? 1.0 : wetc == 3 ? green * step(0.7, gG.y) : 0.0);
  gPave = wetc == 1 ? 1.0 : wetc == 3 ? (1.0 - green) * smoothstep(0.9, 0.98, gG.y) : 0.0;

  vec4 night = gU(st, ${q.night});
  float px = gDist * gU(st, ${q.air}).w;
  if (night.x > 0.001 && e > 0) gKeep = mix(1.0, 0.2, gNight(tab, st, e, win.xy, texel, mask, gE, px) * smoothstep(0.1, 0.8, night.x));
  if (night.x > 0.001) gE *= mix(1.0, night.z, smoothstep(0.0, 0.3, night.x));

  vec4 W = gU(st, ${q.wet});
  if (W.x + W.z > 0.002 && wetc != 0) {
    vec4 n = textureLod(noise, P.xz * 0.045, 0.0);
    float fine = textureLod(noise, (P.xz + P.y * 0.7) * 0.31, 1.0).g;
    float wet = gSat(W.x * open * mix(0.35, 1.0, smoothstep(-0.3, 0.8, gG.y)) * (0.8 + fine * 0.3)) * (1.0 - gGlass);
    float porous = smoothstep(0.35, 0.8, gRough) * (1.0 - gMetal);
    float level = smoothstep(0.93, 0.99, gG.y) * gPave * open;
    float puddle = smoothstep(0.58, 0.86, n.r * 0.5 + n.b * 0.5 + (W.x - 1.0) * 0.3 + (fine - 0.5) * 0.12) * level * smoothstep(0.4, 0.9, W.x) * 0.85;
    float film = wet * level * (0.35 + 0.4 * smoothstep(0.3, 0.75, n.g * 0.3 + n.b * 0.5 + fine * 0.2));
    vec3 c = gAlb * mix(1.0, 0.58, wet * porous) * mix(1.0, 0.8, puddle);
    gAlb = max(mix(vec3(gLum(c)), c, 1.0 + wet * porous * 0.15), 0.0);
    gRough = mix(gRough, min(gRough, mix(mix(0.4, 0.24, fine), 0.7, gSoft)), wet * 0.85);
    float pr = 0.1;
    if (puddle > 0.0 && W.y > 0.0 && gDist < 25.0) {
      vec2 g = P.xz * 2.2; vec3 h = gHash(floor(g));
      float ph = fract(W.w * 1.3 + h.x);
      float rad = length(fract(g) - 0.5 - (h.xy - 0.5) * 0.3);
      pr += (1.0 - smoothstep(0.0, 0.06, abs(rad - ph * 0.4))) * (1.0 - ph) * W.y * (1.0 - smoothstep(8.0, 25.0, gDist)) * 0.3;
    }
    gRough = mix(gRough, pr, puddle);
    gN = normalize(mix(gN, gG, gSat(puddle * 2.0)));
    gGloss = max(film, puddle);
    if (W.z > 0.002) {
      float snow = smoothstep(0.15, 0.6, gSat(W.z * 1.5 - n.r * 0.25 - fine * 0.25) * smoothstep(0.35, 0.75, gG.y) * open);
      gAlb = mix(gAlb, vec3(0.82, 0.85, 0.9) * (0.92 + fine * 0.12), snow);
      gRough = mix(gRough, 0.75, snow); gMetal *= 1.0 - snow; gGloss *= 1.0 - snow; gSoft *= 1.0 - snow;
    }
  }
  // Greenery gives up colour after dark.
  if (night.x > 0.3) {
    float inv = 1.0 / max(gAlb.g, 0.01);
    float k = smoothstep(-0.05, 0.15, (gAlb.g - gAlb.r) * inv) * smoothstep(0.1, 0.35, (gAlb.g - gAlb.b) * inv) * max(gSoft, step(0.7, gG.y) * 0.8) * 0.5 * smoothstep(0.3, 1.0, night.x);
    gAlb = mix(gAlb, vec3(gLum(gAlb)), k);
  }
  gAo = mix(gAo, 0.6 + 0.4 * gAo, gLeaf);
  gDiff = gAlb * (1.0 - gMetal) * 0.31831;
  gF0 = mix(vec3(mix(mix(0.04, 0.015, gSoft), 0.14, gGlass * (1.0 - gOwn))), gAlb, gMetal) * gMore.z;
  gNv = max(gSat(dot(gN, gV)), 1e-3);
}
void glKey(sampler2D st, vec3 E) {
  vec3 L = gU(st, ${q.keyDir}).xyz;
  E *= gSun;
  vec3 d0 = gD, s0 = gS;
  if (gMore.x > 0.5) gD += E; else gAdd(E, L, gGloss > 0.01 ? gGloss : 0.0);
  gS = s0 + (gS - s0) * gU(st, ${q.key}).w * (1.0 - gSoft * 0.8);
  gKey = gD - d0;
}
void glLamps(sampler2D st, sampler2D tab) {
  vec4 Gd = gU(st, ${q.grid});
  float streak = gGloss > 0.01 ? gGloss : (gRough > 0.6 && gMetal < 0.5 ? -1.0 : 0.0);
  vec3 d0 = gD, s0 = gS;
  if (Gd.z > 0.001) {
    ivec2 c = ivec2(floor((gP.xz - Gd.xy) / ${K(t)}));
    float away = length((gV * gDist).xz);
    if (c.x >= 0 && c.y >= 0 && c.x < ${e} && c.y < ${e} && away < ${K(n)}) {
      vec4 row = gL(tab, c.y * ${e} + c.x);
      float k = Gd.z * (1.0 - smoothstep(${K(n*.75)}, ${K(n)}, away));
      for (int i = 0; i < ${r}; i++) {
        if (row[i] < 0.0) break;
        int id = int(row[i]);
        vec4 s = gL(tab, ${i} + id);
        vec3 v = s.xyz - gP; float d2 = dot(v, v);
        if (d2 >= s.w * s.w) continue;
        vec4 o = gL(tab, ${i+a} + id);
        vec3 E = o.rgb * (gLampFall(d2, s.w, o.w) * k);
        if (gLeaf > 0.0) E /= 1.0 + max(E.r, max(E.g, E.b)) / 7.0;
        gAdd(E, v / sqrt(max(d2, 1e-4)), streak);
      }
    }
  }
  int n = int(Gd.w + 0.5);
  for (int i = 0; i < 8; i++) {
    if (i >= n) break;
    vec4 s = gU(st, ${q.moving} + i * 3);
    vec3 v = s.xyz - gP; float d2 = dot(v, v);
    if (d2 >= s.w * s.w) continue;
    vec4 o = gU(st, ${q.moving} + i * 3 + 1), b = gU(st, ${q.moving} + i * 3 + 2);
    vec3 L = v / sqrt(max(d2, 1e-4));
    float w = b.w > -0.5 ? smoothstep(b.w, mix(b.w, 1.0, 0.4), -dot(L, b.xyz)) : 1.0;
    gAdd(o.rgb * (gLampFall(d2, s.w, o.w) * w), L, streak);
  }
  // Strong lamp light on the ground rolls off.
  vec3 d = gD - d0;
  float top = max(d.r, max(d.g, d.b)), knee = gU(st, ${q.tune}).z;
  if (top > knee) d *= (knee + (top - knee) / (1.0 + (top - knee) / knee)) / top;
  gD = d0 + d * mix(1.0, 0.7, gSoft * (1.0 - gLeaf));
  gS = s0 + min(gS - s0, vec3(12.0));
}
vec4 glFinish(sampler2D st, vec3 irr, vec3 rad, float hasEnv) {
  vec4 Tn = gU(st, ${q.tune}), Sk = gU(st, ${q.sky});
  vec3 G = gU(st, ${q.ground}).rgb;
  vec3 amb = hasEnv > 0.5 ? irr * 0.31831 : mix(G, Sk.rgb * 1.3, gN.y * 0.5 + 0.5);
  amb *= Tn.x;
  // Light bounced off sunlit ground reaches walls and undersides.
  vec4 K = gU(st, ${q.key});
  amb += K.rgb * vec3(0.16, 0.14, 0.12) * 0.31831 * gSat(0.6 - gN.y * 0.6) * Tn.y;
  // Crowns gather light from all around.
  amb = gMore.x > 0.5 ? amb * gMore.y : mix(amb, max(amb, Sk.rgb) * 1.7, gLeaf) * gMore.y;

  vec3 R = reflect(-gV, gN);
  float fr = 1.0 - gNv; float f5 = fr * fr * fr * fr * fr;
  vec3 F = (gF0 + (max(vec3(1.0 - gRough), gF0) - gF0) * f5) * mix(gMore.z, 1.0, gGloss);
  vec3 env = hasEnv > 0.5 ? rad : gMirror(st, R, gRough, 0.4);
  float mirror = max(max(gGlass * (1.0 - gOwn), gGloss), gWater);
  if (mirror > 0.0) env = mix(env, gMirror(st, R, gRough, mix(0.4, 1.0, gGlass)) * mix(Sk.w, 1.0, gGlass), mirror);
  gOutI = amb * 3.14159 * gAo * gDiff * gKeep;
  gOutR = env * F * mix(gAo, 1.0, gGlass * (1.0 - gOwn)) * mix(1.0, 0.3, gSoft) * mix(0.6, 1.0, max(mirror, gMetal)) * gKeep;
  gOutS = gS * gKeep * mix(gMore.z, 1.0, gGloss);
  vec3 d = gD * gDiff * gKeep;
  gKey *= gDiff * gKeep;
  float total = gLum(d + gOutI + gOutR + gOutS + gE) + 1e-4;
  gShare = gLum(gKey) / total;
  return vec4(d, mix(gShare, gGloss, Tn.w));
}`)(160,4,280,r.perCell,lr,J,u.lamps),[f]);return this.fns={entry:v.glslFn(((e,t)=>`
vec4 glEntry(sampler2D tab, float id, float extra, vec2 uv) {
  int i = int(id + 0.5) + 4, x = int(extra + 0.5);
  if (i >= ${e.materials+4}) return vec4(uv, 0.0, 3.0);
  vec4 M = gAt(tab, ${t.night} + i);
  int how = int(M.y + 0.5), e = int(M.x + 0.5);
  if (how == 1 || how == 4) e = x > 0 && x <= ${e.styles[1]} ? e + x - 1 : ${e.plain};
  else if (how == 2) e = x < ${e.panes[1]} ? e + x : ${e.plain};
  else if (how == 3) e = x < ${e.rooms[1]} ? e + x : ${e.plain};
  if (how == 1) {
    // Painted windows store uv scaled to a quantized cell and centred in it.
    int q = int(M.w + 0.5);
    vec2 cell = max(vec2(q & 255, q >> 8) * 0.1, vec2(0.5));
    uv = uv * vec2(gRow(tab, e, 3).x, gRow(tab, e, 0).y) / cell + vec2(0.0, gRow(tab, e, 2).w);
  }
  return vec4(uv, float(e), M.z);
}`)(d,u),[f]),light:v.glslFn(nr,[p]),part:v.glslFn(rr,[f])}}store=null;copy(e,t){this.store&&(this.store.set(t,e*4),this.send(e,t.length/4))}sendNight(){this.copy(na,this.night.data)}sendLamps(){this.lamps&&this.copy(ta,this.lamps.data)}lend(e){let t=new Map;for(let[n,r,i]of this.night.masks){let a=e[n].materials[r],o={...a.tex};if(o.emissive>=0||a.emissive&&Math.max(...a.emissive)>0)continue;let s=o.color??o.normal??o.orm;if(o.emissive=i,a.tex=o,s>=0){let e=t.get(n)??t.set(n,new Map).get(n);(e.get(s)??e.set(s,[]).get(s)).push(i)}}for(let[n,r]of t)for(let t of e[n].cells??[]){if(!t.tex)continue;let e=t.tex.flatMap(e=>r.get(e)??[]);e.length&&(t.tex=[...new Set([...t.tex,...e])])}}await(){let e=this.ctx.services;if(e.env){this.bind();return}if(!Object.isExtensible(e)||Object.getOwnPropertyDescriptor(e,`env`))return;let t;Object.defineProperty(e,"env",{configurable:!0,enumerable:!1,get:()=>t,set:n=>{t=n,Object.defineProperty(e,"env",{configurable:!0,enumerable:!0,writable:!0,value:n}),this.bind()}}),this.undo.push(()=>{Object.getOwnPropertyDescriptor(e,`env`)?.get&&delete e.env})}watch(e){this.hiding=e,e&&this.lamps?.watch(e),this.night.fit(this.gl.materials,e=>(e.src.tex?.emissive??-1)>=0),this.place(),this.sendNight(),this.undo.push(this.gl.store.watch(e=>{e.model>=0||!e.nClusters?this.shadow?.invalidate():this.shadow?.invalidate(e.lo,e.hi)}))}bind(){let e=this.ctx.services.env;if(this.env||this.dead||!e?.host?.sun||e.movers)return!!this.env;this.env=e;try{this.join(e)}catch(e){this.dispose(),this.env=null,this.stats.error=String(e),console.warn(`[gllight] off:`,e),this.gl.rebuild?.()}return!!this.env}join(e){let t=this.ctx.renderer,n=this.ctx.scene,r=this.gl,i=t.drawingPipeline;if(i&&!i.gllight&&(O(t,n),i.gllight=!0),this.lamps=new oi(this.ctx,e,this.plan.moving,()=>this.sendLamps()),this.sendLamps(),this.lamps.setTiles(this.tiles),this.hiding&&this.lamps.watch(this.hiding),this.lamps.follow(r.frame.eye[0],r.frame.eye[2]),this.plan.shadow){let e=function(e,t,n){let r=e,i=t,a=new it;a.colorNode=T(0,0,0,1),a.isShadowPassMaterial=!0,a.name=`ShadowMaterial`,a.blending=c,a.fog=!1;let o=(e,t,i,a,o,s,c,l,u)=>{e.castShadow&&e.parent===n&&r.renderObject(e,t,i,a,o,s,c,l,u)};return e=>{let t=i.overrideMaterial,n=i.name,s=i.matrixWorldAutoUpdate,c=i.background;i.overrideMaterial=a,i.name=`Shadow Map / gllight`,i.matrixWorldAutoUpdate=!1,i.background=null,r.setRenderObjectFunction(o);try{r.render(i,e.camera)}finally{i.overrideMaterial=t,i.name=n,i.matrixWorldAutoUpdate=s,i.background=c}}}(this.ctx.renderer,n,r.meshes);this.shadow=new ui(this.ctx.renderer,this.plan.shadow,t=>r.casters(t.camera,()=>e(t),{minRadius:t.minRadius}))}Object.assign(this.stats,{lamps:this.lamps.stats,shadow:this.shadow?.stats??null});let a=t.lighting?.getNode?.(n),o=e.host.sun.light,s=this.shadow;if(a?.setupDirectLight&&s){let t=a.setupDirectLight;a.setupDirectLight=(e,n,r)=>(n.light===o&&!e.context.glModel&&e.object?.receiveShadow!==!1&&(r={...r,lightColor:r.lightColor.mul(s.vis(v.positionWorld,v.normalWorldGeometry,2))}),t.call(a,e,n,r)),this.undo.push(()=>{a.setupDirectLight=t});let n=e.host.shared,r=n.sunVis;n.sunVis=e=>typeof r==`function`?v.min(r(e),s.at(e)):s.at(e),this.undo.push(()=>{r?n.sunVis=r:delete n.sunVis})}if(e.host.preset.ao&&n.fogNode){let e=n.fogNode,t=this.side,r=l(n=>n.material?.userData?.gllight&&!n.material.transparent?T(T(e).rgb,v.saturate(t).oneMinus()):e)();n.fogNode=r,this.undo.push(()=>{n.fogNode===r&&(n.fogNode=e)})}let u=e.fx?.features,d={preRender:e=>{try{this.frame(e)}catch(e){this.fail(e)}}};u&&(u.push(d),this.undo.push(()=>{let e=u.indexOf(d);e>=0&&u.splice(e,1)}))}fail(e){this.stats.error||(this.stats.error=String(e),this.gl.fail(e))}put(e,t,n,r,i=0){let a=e*4,o=this.S;o[a]=t,o[a+1]=n,o[a+2]=r,o[a+3]=i}put3(e,t,n=0){this.put(e,t.x,t.y,t.z,n)}frame(e){let t=performance.now(),n=this.env,r=n.host,i=r.state,a=r.sky.u,o=r.sun.light,s=i.weather,c=this.ctx.camera,l=c.matrixWorld.elements,u=!!e.snap||!!this.ctx.config.capture,d=i.night,p=n.bolt?.flash??0,m=this.ctx.time%600,h=o.intensity,g=[o.color.r*h,o.color.g*h,o.color.b*h];this.dir.copy(o.position).normalize(),this.put(q.key,g[0],g[1],g[2],f(s.sun,p)),this.put3(q.keyDir,this.dir,r.sun.strength.value),this.put3(q.sky,n.uniforms.ambientColor.value,Math.min(this.ctx.scene.environmentIntensity,1.5)),this.put(q.ground,i.ground[0],i.ground[1],i.ground[2],e.groundY),this.put3(q.fog,a.fogColor.value,a.fogDensity.value),this.put3(q.fogSun,a.fogSun.value,a.fogHeight.value);let _=2/(c.projectionMatrix.elements[5]*Math.max(e.height,1));this.put(q.air,a.fogBase.value,a.fogStart.value,s.sun,_),this.put(q.wet,n.wetness,n.rain,n.snow??0,m),this.put3(q.sunDir,n.sunDirection,d);let v=r.atmo,y=a.skyGain.value.x,b=a.veilAmount.value,x=a.veil.value,S=(e,t,n,r)=>(e[n]*y+t.getComponent(n))*(1-b)+x.getComponent(n)*r*b,C=a.fogColor.value,w=[0,1,2].map(e=>S(v.zenith,a.nightZenith.value,e,1.15)),T=[0,1,2].map(e=>S(v.horizon,a.nightHorizon.value,e,.85)),E=Math.min(4,Math.max(.25,ea([C.x,C.y,C.z])/Math.max(ea(T),1e-5)));this.put(q.horizon,C.x,C.y,C.z,.3),this.put(q.zenith,w[0]*E,w[1]*E,w[2]*E,0);let D=rn(i.hour,this.occ);this.put(q.occ,D[0],D[1],D[2],D[3]),this.put(q.night,d,an(i.hour),this.tune.glow,m),this.put(q.tune,this.tune.fill,(r.sky.shading?.4:1)*this.tune.bounce*Math.max(this.dir.y,.1),this.tune.knee,+!!n.surf?.gloss?.value),d>.001&&!(Math.abs(this.driven[0]-i.hour)<(u?.001:.05)&&Math.abs(this.driven[1]-d)<(u?.001:.02)&&(d<1||this.driven[1]===1))&&(this.night.drive(i.hour,d),this.sendNight(),this.driven[0]=i.hour,this.driven[1]=d);let O=this.lamps;O.follow(l[12],l[14]),O.gain=this.tune.lamps;let ee=Math.max(P(.001,.006,s.fog),P(.05,.5,s.rain),P(.05,.6,s.snow));O.update(this.S,l[12],l[14],e.dt,u,d,ee,_,s.fog),this.copy(0,this.S),this.shadow&&(this.shadow.strength.value=r.sun.strength.value,ea(g)>.01&&this.gl.root.parent&&this.gl.root.visible&&this.shadow.update(c,this.dir,e.groundY,e.dt,u)),this.stats.frames++,this.stats.ms+=performance.now()-t}material(e,t,n,r){let i=r();return this.dead||(this.gl.shared.glshade&&(this.gl.shared.glshade.honoured=!0),i.userData.gllight=!0,i.userData.ownLight=!0,i.userData.weather=!1,i.emissiveNode=null,i.aoNode=null,i.metalnessNode=null,i.setupLightingModel=()=>this.bind()?this.model(e,t,n):new ie),i}model(e,t,r){let i=this,o=this.place(),s=this.env.host,c=this.tabNode,l=v.texture(s.noise),u=this.tabNode,d=s.sun.light,f=s.shared.shelter,p=s.lamps.node,m=s.env.uniforms.night,h=e.pass===x.blend,g=!!this.env.fx?.needs?.size;class _ extends n{start(n){let d=n.context;d.glModel=!0;let _=C(t.pos).toVar(),y=C(r.n).toVar(),b=C(e.pass===x.opaque?t.n:v.select(r.foliage.greaterThan(.5),t.n,t.n.mul(v.faceDirection))).toVar(),S=C(r.albedo).toVar(),w=C(r.emissive).toVar(),E=C(r.rough,r.metal,r.ao).toVar(),D=T(i.win).toVar(),O=T(r.glass,r.wet,r.foliage,r.sun).toVar(),ee=C(t.tex(nt.color).rgb).toVar(),te=C(0).toVar();ae(m.greaterThan(.001).and(D.z.greaterThan(.5)).and(t.has(nt.emissive)),()=>{te.assign(t.tex(nt.emissive).rgb)});let ne=f?.cover?$(f.cover(_.add(b.mul(.5)))).oneMinus().toVar():$(1);d.glN=y,d.glLeaf=O.z,d.glKey=C(0).toVar(),d.glOther=C(0).toVar();let k=r.more??{},re=k.wrap?T(k.wrap,k.fill,k.spec,1).toVar():T(0,1,1,0),ie=k.lift&&i.shadow?_.add(i.shadow.toLight.mul(k.lift)):_;d.glVis=i.shadow?$(i.shadow.vis(ie,b,h?1:void 0,v.dot(y,i.shadow.toLight).greaterThan(0).or(O.z.greaterThan(0)).or(re.x.greaterThan(.5)))).toVar():$(1);let oe=n.lightsNode.getLightNodes(n).filter(e=>e!==p),se=oe.some(e=>e.type===`EnvironmentNode`||e.constructor?.type===`EnvironmentNode`);n.lightsNode.setupLights(n,oe);let A=T(o.light(c,i.tabNode,l,u,_,y,b,v.cameraPosition,S,w,E,D,O,ee,te,ne,d.glKey,d.glOther,d.irradiance,d.radiance,$(+!!se),re)).toVar(),j=e=>T(o.part($(e),A)).toVar(),M=d.reflectedLight,ce=j(0),le=j(1),N=j(2),ue=j(3);if(M.directDiffuse.assign(A.rgb),M.indirectDiffuse.assign(ce.rgb),M.indirectSpecular.assign(le.rgb),M.directSpecular.assign(N.rgb.add(ue.rgb)),i.side.assign(A.a.mul(v.exp(v.positionView.z.mul(s.sky.u.fogDensity)))),g&&!h){let e=j(4);v.roughness.assign(N.a),v.metalness.assign(ue.a),v.diffuseColor.assign(T(e.rgb,v.diffuseColor.a)),d.envWritten=v.floor(v.saturate(ce.a).mul(63).add(.5)).add(v.step(.5,le.a).mul(128)).div(2048).oneMinus(),d.envOwnLight=!1,a(n)}}direct(e,t){let n=t.context;if(e.lightNode?.light===d)n.glKey.assign(C(e.lightColor).mul(n.glVis));else{let t=v.dot(n.glN,v.cameraWorldMatrix.transformDirection(e.lightDirection));n.glOther.addAssign(C(e.lightColor).mul(v.mix(v.saturate(t),v.saturate(t.add(.45).div(1.45)),n.glLeaf)))}}}return new _}dispose(){this.dead=!0;for(let e of this.undo.reverse())e();this.undo=[],this.lamps?.dispose(),this.shadow?.dispose(),this.own?.dispose(),globalThis.__gllight===this&&delete globalThis.__gllight}};export{e as SceneryLight};