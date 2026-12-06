// engine.js — motor único de Compa Brújula (idéntico al de la app V19).
// Su hash va en cada fila del registro: si lo cambias, sube la version en strategy.json.
const ENG=function(){
const K=3,ema=(v,n)=>{const k=2/(n+1);let e=v[0];return v.map(x=>e=x*k+e*(1-k))};
const atr=c=>{const a=[];let p=null;for(let i=0;i<c.length;i++){const tr=i?Math.max(c[i][2]-c[i][3],Math.abs(c[i][2]-c[i-1][4]),Math.abs(c[i][3]-c[i-1][4])):c[i][2]-c[i][3];p=p==null?tr:(p*13+tr)/14;a.push(p)}return a};
const sd=(c,e,n)=>{let r=[];for(let i=e-n+1;i<=e;i++)r.push(Math.log(c[i][4]/c[i-1][4]));const m=r.reduce((a,b)=>a+b,0)/n;return Math.sqrt(r.reduce((a,b)=>a+(b-m)*(b-m),0)/n)};
function state(c,hz,P){P=P||{er:.2,k:.9};const n=c.length;if(n<80)return null;const A=atr(c),a=A[n-1],cl=c.map(x=>x[4]),e20=ema(cl,20),e50=ema(cl,50),px=cl[n-1];
let s=0;for(let i=n-20;i<n;i++)s+=Math.abs(cl[i]-cl[i-1]);const er=s?Math.abs(px-cl[n-21])/s:0;
const vr=a/(A.slice(-100).reduce((x,y)=>x+y,0)/Math.min(100,n));
let pv=0,vv=0;for(let i=n-50;i<n;i++){pv+=(c[i][2]+c[i][3]+c[i][4])/3*c[i][5];vv+=c[i][5]}const vw=vv?pv/vv:px;
const piv=[];for(let i=K;i<n-K;i++){let h=1,l=1;for(let j=1;j<=K;j++){if(!(c[i][2]>c[i-j][2]&&c[i][2]>=c[i+j][2]))h=0;if(!(c[i][3]<c[i-j][3]&&c[i][3]<=c[i+j][3]))l=0}if(h)piv.push({i,p:c[i][2],t:'h'});if(l)piv.push({i,p:c[i][3],t:'l'})}
const at={};piv.forEach(p=>(at[p.i+K]=at[p.i+K]||[]).push(p));
let tr=0,lH=null,lL=null,ev=null;
for(let j=0;j<n;j++){(at[j]||[]).forEach(p=>{p.t=='h'?lH={p:p.p,b:0}:lL={p:p.p,b:0}});
if(lH&&!lH.b&&cl[j]>lH.p){lH.b=1;ev={k:tr<0?'CHoCH':'BOS',d:1,j};tr=1}
if(lL&&!lL.b&&cl[j]<lL.p){lL.b=1;ev={k:tr>0?'CHoCH':'BOS',d:-1,j};tr=-1}}
const s2=Math.sign(e20[n-1]-e50[n-1]),s3=Math.sign(px-vw);
const conf=tr?1+(s2==tr)+(s3==tr):0,sig=(tr&&conf>=2&&er>=P.er)?tr:0;
const regime=vr>1.5?'volátil':er<.2?'lateral':er>=.35?'con tendencia':'mixto';
let inv=null;if(tr>0&&lL)inv=lL.p-.2*a;if(tr<0&&lH)inv=lH.p+.2*a;
const bins=40,L=c.slice(-200),lo=Math.min(...L.map(x=>x[3])),hi=Math.max(...L.map(x=>x[2])),w=(hi-lo)/bins||1,V=Array(bins).fill(0),T=Array(bins).fill(0);
L.forEach(x=>{const a0=Math.floor((x[3]-lo)/w),b0=Math.min(bins-1,Math.floor((x[2]-lo)/w));for(let k=a0;k<=b0;k++)V[k]+=x[5]/(b0-a0+1)});
piv.filter(p=>p.i>=n-200).forEach(p=>T[Math.min(bins-1,Math.floor((p.p-lo)/w))]++);
const mv=Math.max(...V)||1,mt=Math.max(...T,1),sc=V.map((v,i)=>v/mv+.35*T[i]/mt),lv=[];
sc.forEach((x,i)=>{if(x>=(sc[i-1]||0)&&x>=(sc[i+1]||0)&&x>.35)lv.push({p:lo+w*(i+.5),s:Math.min(100,Math.round(x/1.35*100))})});
let band=null;if(hz&&n>=160){const q=[];for(let i=110;i<n-1-hz;i++)q.push(Math.abs(Math.log(cl[i+hz]/cl[i]))/(sd(c,i,100)*Math.sqrt(hz)||1));const sp=Math.floor(q.length*.7),tn=q.slice(0,sp).sort((x,y)=>x-y),f=Math.min(2,Math.max(.6,tn[Math.floor(tn.length*.68)])),te=q.slice(sp);band={s:sd(c,n-1,100)*Math.sqrt(hz)*f,f,cov:te.length?te.filter(x=>x<=f).length/te.length:null,m:te.length}}
return{n,px,a,er,vr,vw,tr,ev:ev&&{k:ev.k,d:ev.d,ago:n-1-ev.j},conf,sig,regime,inv,lv,band,t:c[n-1][0]}}
function resolve(c,i,d,a,hz,k){k=k||.9;const e=c[i][4],T=e+d*k*a,St=e-d*k*a;for(let j=i+1;j<=i+hz&&j<c.length;j++){const x=c[j],ht=d>0?x[2]>=T:x[3]<=T,hs=d>0?x[3]<=St:x[2]>=St;if(ht&&hs)return 0;if(ht)return 1;if(hs)return 0}return i+hz<c.length?(d*(c[i+hz][4]-e)>0?1:0):null}
function j0(c,i,hz){return i+hz<c.length?0:null}
function pre(c,hz){const o=[];for(let i=80;i<c.length-hz-1;i++){const s=state(c.slice(0,i+1));if(s)o.push({i,tr:s.tr,cf:s.conf,er:s.er,a:s.a})}return o}
function wf(c,hz,P,pr){const t=[];let sk=0;for(const s of pr){if(s.i<sk||!s.tr||s.cf<2||s.er<P.er)continue;const r=resolve(c,s.i,s.tr,s.a,hz,P.k);if(r==null)continue;t.push([s.i,r]);sk=s.i+hz+1}return t}
function sm(t){const n=t.length,w=t.reduce((a,x)=>a+x[1],0),p=n?w/n:0,z=1.96,d=1+z*z/n,ce=p+z*z/(2*n),ad=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n));return{n,w,p,lo:n?(ce-ad)/d:0,hi:n?(ce+ad)/d:0,R:n?2*p-1-.05:0,Rlo:n?2*((ce-ad)/d)-1-.05:0,Rhi:n?2*((ce+ad)/d)-1-.05:0}}
function job(m){const c=m.c,hz=m.h,P=m.P,pr=pre(c,hz),o={w:sm(wf(c,hz,P,pr))};if(m.tune){const B={er:.2,k:.9},cut=c.length*.6,ev=(Q,a,b)=>sm(wf(c,hz,Q,pr).filter(x=>x[0]>=a&&x[0]<b)),bt=ev(B,0,cut),bv=ev(B,cut,1e9);let best=null;for(const er of[.15,.2,.3])for(const k of[.7,.9,1.2]){const Q={er,k},tr=ev(Q,0,cut);if(tr.n>=15&&(!best||tr.R>best.tr.R))best={Q,tr}}
let ok=0,P2=B,vv=bv;if(best){const v=ev(best.Q,cut,1e9);if(v.n>=20&&v.R>=.2&&v.R>bv.R+.1&&best.tr.R>bt.R){ok=1;P2=best.Q;vv=v}}o.tn={P:P2,ok,nv:vv.n,Rv:vv.R,Rb:bv.R}}return o}
return{state,job,resolve,K}};
if(typeof module!=="undefined")module.exports=ENG;
