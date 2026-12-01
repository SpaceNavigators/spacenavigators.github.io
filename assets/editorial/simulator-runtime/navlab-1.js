

'use strict';
// NavLab: Synthetic 3-D strapdown INS with loosely coupled ENU ESKF and tightly coupled ECEF ESKF.
// All internal positions and velocities are local East-North-Up SI quantities.
// Quaternion q_WB maps body vectors to world vectors, scalar first, Hamilton product.
const $=id=>document.getElementById(id), RAD=Math.PI/180, DEG=180/Math.PI, G0=9.80665, N=15;
const numbKeys=['duration','speed','radius','altitude','climb','gravity','imuHz','accNoise','gyroARW','accBias','gyroBias','accRW','gyroRW','accScale','gyroScale','gnssHz','gnssH','gnssV','gnssVel','outageAt','outageLen','dropout','outlierPct','outlierAmp','gnssLatency','qScale','rScale','nisGate','initPos','initVel','initAtt','pAtt','pPos','pVel','pBa','pBg','seed','baroHz','baroSigma','baroBias','baroDrift','baroGate','magHz','magSigma','magBias','magFaultAt','magFaultLen','magFaultDeg','magGate','zuptHz','zuptSigma','zuptGate','spoofAt','spoofLen','spoofRate','multipathAmp'];
const boolKeys=['gnssFusion','gateEnabled','baroFusion','magFusion','zuptFusion','spoofEnable'];
const presets={
  consumer:{accNoise:3.5,gyroARW:0.9,accBias:110,gyroBias:500,accRW:12,gyroRW:60},
  industrial:{accNoise:0.7,gyroARW:0.18,accBias:12,gyroBias:28,accRW:1,gyroRW:4},
  tactical:{accNoise:0.09,gyroARW:0.028,accBias:1.8,gyroBias:2.2,accRW:0.15,gyroRW:0.3}
};
const scriptExamples={
spiral:`// Expanding, smooth spiral around the local ENU origin.\nconst w = 0.06, r = 50 + 0.28*t, dr = 0.28;\nconst s = Math.sin(w*t), k = Math.cos(w*t);\nreturn {\n  p:[r*s, r*(1-k), c.altitude + 0.25*t],\n  v:[dr*s+r*w*k, dr*(1-k)+r*w*s, 0.25],\n  a:[2*dr*w*k-r*w*w*s, 2*dr*w*s+r*w*w*k, 0]\n};`,
sweep:`// Constant forward motion with vertically oscillating altitude.\nconst w = 0.14, A = 12;\nreturn {\n  p:[c.speed*t,0,c.altitude + A*Math.sin(w*t)],\n  v:[c.speed,0,A*w*Math.cos(w*t)],\n  a:[0,0,-A*w*w*Math.sin(w*t)]\n};`,
circle:`// Analytic circular turn.\nconst w = c.speed/c.radius, s = Math.sin(w*t), k = Math.cos(w*t);\nreturn {\n  p:[c.radius*s,c.radius*(1-k),c.altitude],\n  v:[c.speed*k,c.speed*s,0],\n  a:[-c.speed*w*s,c.speed*w*k,0]\n};`
};
const norm=a=>Math.hypot(...a);
const plus=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), scale=(a,s)=>a.map(v=>v*s), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const qc=q=>[q[0],-q[1],-q[2],-q[3]];
function qm(a,b){return [a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]]}
function qnormalize(q){const n=Math.hypot(...q);return n>1e-12?q.map(x=>x/n):[1,0,0,0]}
function qexp(v){const a=norm(v);if(a<1e-10)return qnormalize([1,...scale(v,.5)]);const s=Math.sin(.5*a)/a;return [Math.cos(.5*a),v[0]*s,v[1]*s,v[2]*s]}
function qlog(q){const a=q[0]<0?scale(q,-1):q;const vv=norm(a.slice(1));if(vv<1e-10)return scale(a.slice(1),2);return scale(a.slice(1),2*Math.atan2(vv,a[0])/vv)}
function qEuler(roll,pitch,yaw){return qnormalize(qm(qm([Math.cos(yaw/2),0,0,Math.sin(yaw/2)],[Math.cos(pitch/2),0,Math.sin(pitch/2),0]),[Math.cos(roll/2),Math.sin(roll/2),0,0]))}
function rot(q,v){const u=q.slice(1),t=scale(cross(u,v),2);return plus(v,plus(scale(t,q[0]),cross(u,t)))}
function matR(q){const e1=rot(q,[1,0,0]),e2=rot(q,[0,1,0]),e3=rot(q,[0,0,1]);return [e1[0],e2[0],e3[0],e1[1],e2[1],e3[1],e1[2],e2[2],e3[2]]}
function eye(n){const A=new Float64Array(n*n);for(let i=0;i<n;i++)A[i*n+i]=1;return A}
function mm(A,B,m,n,p){const C=new Float64Array(m*p);for(let i=0;i<m;i++){const ii=i*p,an=i*n;for(let k=0;k<n;k++){const v=A[an+k];if(v!==0){const kp=k*p;for(let j=0;j<p;j++)C[ii+j]+=v*B[kp+j]}}}return C}
function tr(A,m,n){const B=new Float64Array(n*m);for(let i=0;i<m;i++)for(let j=0;j<n;j++)B[j*m+i]=A[i*n+j];return B}
function inverse(A,n){const M=new Float64Array(n*2*n);for(let i=0;i<n;i++)for(let j=0;j<n;j++){M[i*2*n+j]=A[i*n+j];M[i*2*n+n+j]=i===j?1:0}for(let k=0;k<n;k++){let best=k;for(let i=k+1;i<n;i++)if(Math.abs(M[i*2*n+k])>Math.abs(M[best*2*n+k]))best=i;if(Math.abs(M[best*2*n+k])<1e-20)return null;if(best!==k){for(let j=0;j<2*n;j++){const tmp=M[k*2*n+j];M[k*2*n+j]=M[best*2*n+j];M[best*2*n+j]=tmp}}const pivot=M[k*2*n+k];for(let j=0;j<2*n;j++)M[k*2*n+j]/=pivot;for(let i=0;i<n;i++){if(i===k)continue;const f=M[i*2*n+k];for(let j=0;j<2*n;j++)M[i*2*n+j]-=f*M[k*2*n+j]}}const R=new Float64Array(n*n);for(let i=0;i<n;i++)for(let j=0;j<n;j++)R[i*n+j]=M[i*2*n+n+j];return R}
function simpleRng(seed){let s=(Math.floor(seed)>>>0)||1,spare=null;return {uniform(){s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},gauss(){if(spare!==null){const x=spare;spare=null;return x}const u=Math.max(1e-12,this.uniform()),v=this.uniform(),r=Math.sqrt(-2*Math.log(u));spare=r*Math.sin(2*Math.PI*v);return r*Math.cos(2*Math.PI*v)}}}
function getConfig(){const c={mission:$('mission').value,navArchitecture:$('navArchitecture').value};for(const id of numbKeys){const el=$(id),v=Number(el.value),lo=el.min===''?-Infinity:Number(el.min),hi=el.max===''?Infinity:Number(el.max);if(!Number.isFinite(v))throw Error(`Invalid ${id}`);c[id]=Math.max(lo,Math.min(hi,v))}for(const id of boolKeys)c[id]=$(id).checked;return c}
function setConfig(c){if(c.navArchitecture)$('navArchitecture').value=c.navArchitecture;if(c.mission && [...$('mission').options].some(o=>o.value===c.mission))$('mission').value=c.mission;for(const id of numbKeys)if(typeof c[id]==='number' && Number.isFinite(c[id]))$(id).value=c[id];for(const id of boolKeys)if(typeof c[id]==='boolean')$(id).checked=c[id]}
function truthMotion(c,t,custom){const R=c.radius,V=c.speed,w=V/R,z=c.altitude;let p,v,a,o;if(c.mission==='custom'){o=custom(t,c);if(!o || !['p','v','a'].every(k=>Array.isArray(o[k])&&o[k].length===3&&o[k].every(Number.isFinite)))throw Error('Custom trajectory must return three finite arrays p, v, a');({p,v,a}=o)}else if(c.mission==='circle'||c.mission==='helix'){const s=Math.sin(w*t),k=Math.cos(w*t);p=[R*s,R*(1-k),z+(c.mission==='helix'?c.climb*t:0)];v=[V*k,V*s,c.mission==='helix'?c.climb:0];a=[-V*w*s,V*w*k,0]}else if(c.mission==='figure8'){const w8=V/(R*1.3),s=Math.sin(w8*t),k=Math.cos(w8*t),s2=Math.sin(2*w8*t),k2=Math.cos(2*w8*t);p=[R*s,R*.6*s2,z+6*Math.sin(.45*w8*t)];v=[R*w8*k,1.2*R*w8*k2,6*.45*w8*Math.cos(.45*w8*t)];a=[-R*w8*w8*s,-2.4*R*w8*w8*s2,-6*(.45*w8)**2*Math.sin(.45*w8*t)]}else if(c.mission==='slalom'){const ws=V/(R*1.1),A=R*.34,s=Math.sin(ws*t),k=Math.cos(ws*t);p=[V*t,A*s,z];v=[V,A*ws*k,0];a=[0,-A*ws*ws*s,0]}else if(c.mission==='straight'){p=[V*t,0,z];v=[V,0,0];a=[0,0,0]}else {p=[0,0,z];v=[0,0,0];a=[0,0,0]}
const yaw=Math.hypot(v[0],v[1])>.1?Math.atan2(v[1],v[0]):0,ca=Math.cos(yaw),sa=Math.sin(yaw),af=a[0]*ca+a[1]*sa,al=-a[0]*sa+a[1]*ca;
const roll=-Math.atan2(al,Math.max(2,c.gravity+a[2])),pitch=Math.atan2(af,Math.max(2,c.gravity+a[2]));
return {p,v,a,q:qEuler(roll,pitch,yaw),yaw,stationary:c.mission==='hover'||(c.mission==='custom'&&!!o?.stationary)};}
function navCopy(s){return {p:s.p.slice(),v:s.v.slice(),q:s.q.slice(),ba:s.ba.slice(),bg:s.bg.slice()}}
function mechanize(s,acc,gyro,dt,g){const f=sub(acc,s.ba),w=sub(gyro,s.bg),dq=qexp(scale(w,dt)),qMid=qnormalize(qm(s.q,qexp(scale(w,dt*.5))));const aw=plus(rot(qMid,f),[0,0,-g]);s.p=plus(s.p,plus(scale(s.v,dt),scale(aw,.5*dt*dt)));s.v=plus(s.v,scale(aw,dt));s.q=qnormalize(qm(s.q,dq));}
function initCov(c){const P=new Float64Array(N*N),vars=[c.pPos,c.pPos,c.pPos,c.pVel,c.pVel,c.pVel,c.pAtt*RAD,c.pAtt*RAD,c.pAtt*RAD,c.pBa*G0/1000,c.pBa*G0/1000,c.pBa*G0/1000,c.pBg*RAD/3600,c.pBg*RAD/3600,c.pBg*RAD/3600];for(let i=0;i<N;i++)P[i*N+i]=vars[i]**2;return P}
function covarianceStep(P,s,acc,gyro,dt,c){const C=matR(s.q),f=sub(acc,s.ba),w=sub(gyro,s.bg),A=eye(N);for(let i=0;i<3;i++)A[i*N+3+i]=dt;const skewF=[0,-f[2],f[1],f[2],0,-f[0],-f[1],f[0],0];for(let i=0;i<3;i++)for(let j=0;j<3;j++){let cf=0;for(let k=0;k<3;k++)cf+=C[i*3+k]*skewF[k*3+j];A[(3+i)*N+(6+j)]-=cf*dt;A[(3+i)*N+(9+j)]-=C[i*3+j]*dt}const skewW=[0,-w[2],w[1],w[2],0,-w[0],-w[1],w[0],0];for(let i=0;i<3;i++)for(let j=0;j<3;j++)A[(6+i)*N+(6+j)]-=skewW[i*3+j]*dt;for(let i=0;i<3;i++)A[(6+i)*N+(12+i)]-=dt;
let Q=mm(mm(A,P,N,N,N),tr(A,N,N),N,N,N);const accPSD=(c.accNoise*G0/1000)**2*c.qScale,gyroPSD=(c.gyroARW*RAD/60)**2*c.qScale,baPSD=(c.accRW*G0/1000/60)**2*c.qScale,bgPSD=(c.gyroRW*RAD/3600/60)**2*c.qScale;
for(let i=0;i<3;i++){Q[i*N+i]+=accPSD*dt**3/3;Q[i*N+3+i]+=accPSD*dt*dt/2;Q[(3+i)*N+i]+=accPSD*dt*dt/2;Q[(3+i)*N+3+i]+=accPSD*dt;Q[(6+i)*N+6+i]+=gyroPSD*dt;Q[(9+i)*N+9+i]+=baPSD*dt;Q[(12+i)*N+12+i]+=bgPSD*dt}
for(let i=0;i<N;i++)for(let j=0;j<i;j++){const v=.5*(Q[i*N+j]+Q[j*N+i]);Q[i*N+j]=Q[j*N+i]=v}return Q;}
// Generalized direct/linearized measurement update. H is row-major m x 15.
// Innovation residual z - h(xhat). Synthetic aiding channels remain independent.
function applyAid(S,residual,H,variances,gate,type){
 const m=residual.length,P=S.P,R=variances.map(v=>v*S.c.rScale),HP=mm(H,P,m,N,N),innovation=mm(HP,tr(H,m,N),m,N,m);
 for(let i=0;i<m;i++)innovation[i*m+i]+=R[i];
 const invS=inverse(innovation,m);
 const out={accepted:false,nis:NaN,r:residual.slice(),kind:type};
 if(!invS){S.invalid++;return out}
 let nis=0;for(let i=0;i<m;i++)for(let j=0;j<m;j++)nis+=residual[i]*invS[i*m+j]*residual[j];out.nis=nis;
 if(S.c.gateEnabled&&nis>gate){if(type==='gnss')S.rejected++;else S.aid[type].rejected++;return out}
 const PHt=tr(HP,m,N),K=mm(PHt,invS,N,m,m),dx=new Float64Array(N);
 for(let i=0;i<N;i++)for(let j=0;j<m;j++)dx[i]+=K[i*m+j]*residual[j];
 S.ekf.p=plus(S.ekf.p,Array.from(dx.slice(0,3)));
 S.ekf.v=plus(S.ekf.v,Array.from(dx.slice(3,6)));
 S.ekf.q=qnormalize(qm(S.ekf.q,qexp(Array.from(dx.slice(6,9)))));
 S.ekf.ba=plus(S.ekf.ba,Array.from(dx.slice(9,12)));
 S.ekf.bg=plus(S.ekf.bg,Array.from(dx.slice(12,15)));
 const KH=mm(K,H,N,m,N),M=eye(N);
 for(let i=0;i<N*N;i++)M[i]-=KH[i];
 let post=mm(mm(M,P,N,N,N),tr(M,N,N),N,N,N);
 for(let i=0;i<N;i++)for(let j=0;j<N;j++)for(let k=0;k<m;k++)post[i*N+j]+=K[i*m+k]*R[k]*K[j*m+k];
 const d=[dx[6],dx[7],dx[8]],skewD=[0,-d[2],d[1],d[2],0,-d[0],-d[1],d[0],0],G=eye(N);
 for(let i=0;i<3;i++)for(let j=0;j<3;j++)G[(6+i)*N+6+j]-=.5*skewD[i*3+j];
 post=mm(mm(G,post,N,N,N),tr(G,N,N),N,N,N);
 for(let i=0;i<N;i++)for(let j=0;j<i;j++){const v=.5*(post[i*N+j]+post[j*N+i]);post[i*N+j]=post[j*N+i]=v}
 S.P=post;
 if(type==='gnss')S.accepted++;else S.aid[type].accepted++;
 out.accepted=true;return out;
}
function gnssUpdate(S,z,c){
 const H=new Float64Array(6*N);for(let i=0;i<6;i++)H[i*N+i]=1;
 const r=[...sub(z.p,S.ekf.p),...sub(z.v,S.ekf.v)];
 const R=[c.gnssH**2,c.gnssH**2,c.gnssV**2,c.gnssVel**2,c.gnssVel**2,c.gnssVel**2];
 return applyAid(S,r,H,R,c.nisGate,'gnss');
}
function baroUpdate(S,z){
 const H=new Float64Array(N);H[2]=1;
 return applyAid(S,[z-S.ekf.p[2]],H,[S.c.baroSigma**2],S.c.baroGate,'baro');
}
function wrapPi(a){return Math.atan2(Math.sin(a),Math.cos(a))}
function yawQ(q){const x=rot(q,[1,0,0]);return Math.atan2(x[1],x[0])}
function magUpdate(S,heading){
 const H=new Float64Array(N),eps=1e-5,nominal=yawQ(S.ekf.q);
 // Numerical derivative explicitly handles right attitude-error injection.
 for(let i=0;i<3;i++){
  const d=[0,0,0];d[i]=eps;
  H[6+i]=wrapPi(yawQ(qnormalize(qm(S.ekf.q,qexp(d))))-nominal)/eps;
 }
 return applyAid(S,[wrapPi(heading-nominal)],H,[(S.c.magSigma*RAD)**2],S.c.magGate,'mag');
}
function zuptUpdate(S){
 const H=new Float64Array(3*N);for(let i=0;i<3;i++)H[i*N+3+i]=1;
 return applyAid(S,scale(S.ekf.v,-1),H,[S.c.zuptSigma**2,S.c.zuptSigma**2,S.c.zuptSigma**2],S.c.zuptGate,'zupt');
}
function positionNEES(S){
 const err=sub(S.truth.p,S.ekf.p),P=S.P,Ppp=new Float64Array(9);
 for(let i=0;i<3;i++)for(let j=0;j<3;j++)Ppp[i*3+j]=P[i*N+j];
 const inv=inverse(Ppp,3);if(!inv)return NaN;
 let out=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)out+=err[i]*inv[i*3+j]*err[j];return out;
}
function build(c,custom,seed,captureRaw=false){
 if(!runInputs.has(c))runInputs.set(c,{
  ephemerides:c.ephemSource==='import'?extEphem:null,
  imu:c.imuSource!=='synthetic'?extImu:null,
  trajectory:c.mission==='custom'?compiledTrajectory:null,
 });
 const rng=simpleRng(seed),dt=1/c.imuHz,truth0=truthMotion(c,0,custom),rb=()=>rng.gauss(),baStd=c.accBias*G0/1000,bgStd=c.gyroBias*RAD/3600;
const trueBa=Array.from({length:3},()=>baStd*rb()),trueBg=Array.from({length:3},()=>bgStd*rb());
const init={p:plus(truth0.p,Array.from({length:3},()=>c.initPos*rb())),v:plus(truth0.v,Array.from({length:3},()=>c.initVel*rb())),q:qnormalize(qm(truth0.q,qexp(Array.from({length:3},()=>c.initAtt*RAD*rb())))),ba:[0,0,0],bg:[0,0,0]};
const S={t:0,dt,c,custom,rng,captureRaw,imuLog:[],covLog:[],truth:truth0,trueBa,trueBg,ekf:navCopy(init),ins:navCopy(init),P:initCov(c),accepted:0,rejected:0,invalid:0,missed:0,latest:null,gnssPhase:0,hist:[],gps:[],events:[],sampleStep:0,stepNo:0,rmsSum:0,rmsCount:0,maxErr:0,finished:false,aid:{baro:{accepted:0,rejected:0},mag:{accepted:0,rejected:0},zupt:{accepted:0,rejected:0}},baroPhase:0,magPhase:0,zuptPhase:0,baroTrueBias:c.baroBias+rb()*c.baroSigma*.15,lastBaro:null,lastMag:null,lastZupt:null,baroNis:NaN,magNis:NaN,zuptNis:NaN,spoofActive:false,magFaultActive:false,neesSum:0,neesCount:0};
S.tc=tcInit(S);S.events.push('T+0.0  Started: '+c.mission+' | IMU '+c.imuHz+' Hz');record(S);return S;}
function addEvent(S,msg){S.events.unshift(`T+${S.t.toFixed(1)}  ${msg}`);if(S.events.length>40)S.events.length=40}
function posErr(a,b){return norm(sub(a.p,b.p))}
function attitudeErr(est,truth){return norm(qlog(qnormalize(qm(qc(est.q),truth.q))))*DEG}
function record(S){
 if(S.hist.at(-1)?.t===S.t)return;
 const t=S.t,tcr=tcReadout(S),tight=S.c.navArchitecture==='tight',pe=tight?tcr.pe:posErr(S.ekf,S.truth),pi=posErr(S.ins,S.truth),ve=tight?tcr.ve:norm(sub(S.ekf.v,S.truth.v)),e=tight?tcr.att:attitudeErr(S.ekf,S.truth),P=S.P;
 const sig=tight?tcr.sig:Math.sqrt(Math.max(0,P[0]+P[N+1]+P[2*N+2])),horSig=Math.sqrt(Math.max(0,P[0]+P[N+1]));
 const nees=tight?tcPosNEES(S.tc):positionNEES(S);
 S.rmsSum+=pe*pe;S.rmsCount++;S.maxErr=Math.max(S.maxErr,pe);
 if(Number.isFinite(nees)){S.neesSum+=nees;S.neesCount++}
 const last=S.latest||{};
 S.hist.push({t,pe,pi,ve,att:e,sig,hsig:horSig,nees,nis:tight?S.tc.nis:(last.nis??NaN),res:tight?S.tc.prRms:(last.r?norm(last.r.slice(0,3)):NaN),
 baroNis:S.lastBaro?.nis??NaN,magNis:S.lastMag?.nis??NaN,zuptNis:S.lastZupt?.nis??NaN,
 baEst:(tight?S.tc.est.ba[0]:S.ekf.ba[0])*1000/G0,baTrue:S.trueBa[0]*1000/G0,bgEst:(tight?S.tc.est.bg[2]:S.ekf.bg[2])*DEG*3600,bgTrue:S.trueBg[2]*DEG*3600,
 p:tight?tcr.p.slice():S.ekf.p.slice(),u:S.ins.p.slice(),truth:S.truth.p.slice(),
 tcPe:tcr.pe,lcPe:posErr(S.ekf,S.truth),tcNis:S.tc.nis,tcSats:S.tc.used,tcHDOP:S.tc.hdop,tcPDOP:S.tc.pdop,tcClock:tcr.clockBias,tcClockError:tcr.clockError,hpl:S.tc.integrity.hpl,vpl:S.tc.integrity.vpl,integrityStatus:S.tc.integrity.status,excludedSV:Object.values(S.tc.exclusions).filter(t0=>t0>t).length,galBias:S.tc.est.isbE,bdsBias:S.tc.est.isbC,tcAccepted:S.tc.accepted,tcRejected:S.tc.rejected,z:S.gps.length?S.gps[S.gps.length-1]:null,acc:S.accepted,rej:S.rejected,
 baro:S.aid.baro.accepted,mag:S.aid.mag.accepted,zupt:S.aid.zupt.accepted,spoof:S.spoofActive?1:0});
 if(S.captureRaw && (!S.covLog.length||t-S.covLog[S.covLog.length-1].t>=.99))S.covLog.push({t,P:Array.from(S.tc.P)});
}
function simulationStep(S){
 if(S.finished)return;
 const c=S.c,dt=S.dt,t=S.t;
 if(t>=c.duration-1e-9){S.finished=true;return}
 const actualDt=Math.min(dt,c.duration-t),t2=t+actualDt,next=truthMotion(c,t2,S.custom),qDelta=qnormalize(qm(qc(S.truth.q),next.q));
 const gyroT=scale(qlog(qDelta),1/actualDt),mid=truthMotion(c,t+actualDt*.5,S.custom),specific=rot(qc(mid.q),plus(mid.a,[0,0,c.gravity]));
 const rand=()=>S.rng.gauss(),accStd=c.accNoise*G0/1000/Math.sqrt(actualDt),gyroStd=c.gyroARW*RAD/60/Math.sqrt(actualDt),baRw=c.accRW*G0/1000/60*Math.sqrt(actualDt),bgRw=c.gyroRW*RAD/3600/60*Math.sqrt(actualDt);
 for(let i=0;i<3;i++){S.trueBa[i]+=baRw*rand();S.trueBg[i]+=bgRw*rand()}
 let acc=specific.map((v,i)=>v*(1+c.accScale*1e-6)+S.trueBa[i]+accStd*rand()),gyro=gyroT.map((v,i)=>v*(1+c.gyroScale*1e-6)+S.trueBg[i]+gyroStd*rand());
  const runImu=runInputs.get(c)?.imu;
  if(c.imuSource!=='synthetic'&&runImu){const sample=interpolateIMU(runImu.rows,t2);acc=sample.acc;gyro=sample.gyro;}
  if(S.captureRaw)S.imuLog.push({t:t2,acc:acc.slice(),gyro:gyro.slice(),source:c.imuSource});
 tcStep(S,acc,gyro,actualDt,next,mid);S.P=covarianceStep(S.P,S.ekf,acc,gyro,actualDt,c);mechanize(S.ekf,acc,gyro,actualDt,c.gravity);mechanize(S.ins,acc,gyro,actualDt,c.gravity);
 S.truth=next;S.t=t2;S.stepNo++;
 if(c.gnssFusion){
  S.gnssPhase+=actualDt*c.gnssHz;
  while(S.gnssPhase>=1-1e-9){S.gnssPhase-=1;
   const outage=S.t>=c.outageAt && S.t<c.outageAt+c.outageLen;
   if(outage){if(!S.inOutage){addEvent(S,'GNSS outage: aiding unavailable');S.inOutage=true}S.missed++;S.latest=null;continue}
   if(S.inOutage){addEvent(S,'GNSS restored');S.inOutage=false}
   if(S.rng.uniform()<c.dropout/100){S.missed++;S.latest=null;continue}
   const old=truthMotion(c,Math.max(0,S.t-c.gnssLatency/1000),S.custom),z={t:S.t,p:old.p.map((v,i)=>v+(i===2?c.gnssV:c.gnssH)*rand()),v:old.v.map(v=>v+c.gnssVel*rand())};
   if(c.multipathAmp>0){z.p[0]+=c.multipathAmp*Math.sin(.17*S.t);z.p[1]+=c.multipathAmp*.7*Math.cos(.11*S.t)}
   const spoof=c.spoofEnable&&S.t>=c.spoofAt&&S.t<c.spoofAt+c.spoofLen;
   if(spoof!==S.spoofActive){addEvent(S,spoof?'GNSS ramp spoofing active':'GNSS spoofing ended');S.spoofActive=spoof}
   if(spoof){const shift=(S.t-c.spoofAt)*c.spoofRate;z.p[0]+=shift;z.p[1]+=.25*shift;z.v[0]+=c.spoofRate;z.v[1]+=.25*c.spoofRate}
   if(S.rng.uniform()<c.outlierPct/100){for(let i=0;i<3;i++)z.p[i]+=c.outlierAmp*rand();if(S.rejected<6)addEvent(S,'GNSS outlier injected')}
   S.latest=gnssUpdate(S,z,c);tcGnssEpoch(S);S.gps.push({t:S.t,p:z.p,accepted:S.latest.accepted});if(S.gps.length>1000)S.gps.shift();
   if(!S.latest.accepted&&S.rejected<=5)addEvent(S,'GNSS innovation rejected: NIS '+S.latest.nis.toFixed(1));
  }
 }
 if(c.baroFusion){
  S.baroTrueBias+=c.baroDrift*Math.sqrt(actualDt)*rand();S.baroPhase+=actualDt*c.baroHz;
  while(S.baroPhase>=1-1e-9){S.baroPhase-=1;const measured=S.truth.p[2]+S.baroTrueBias+c.baroSigma*rand();S.lastBaro=baroUpdate(S,measured);tcBaro(S,measured)}
 }
 if(c.magFusion){
  S.magPhase+=actualDt*c.magHz;
  while(S.magPhase>=1-1e-9){S.magPhase-=1;
   const fault=S.t>=c.magFaultAt&&S.t<c.magFaultAt+c.magFaultLen;
   if(fault!==S.magFaultActive){addEvent(S,fault?'Heading interference active':'Heading interference ended');S.magFaultActive=fault}
   const measured=wrapPi(yawQ(S.truth.q)+(c.magBias+(fault?c.magFaultDeg:0)+c.magSigma*rand())*RAD);
   S.lastMag=magUpdate(S,measured);tcMag(S,measured);
  }
 }
 if(c.zuptFusion){
  S.zuptPhase+=actualDt*c.zuptHz;
  while(S.zuptPhase>=1-1e-9){S.zuptPhase-=1;
   // Simulated external stationary flag. Never derive a perfect detector silently.
   if(S.truth.stationary&&norm(S.truth.v)<.05){S.lastZupt=zuptUpdate(S);tcZupt(S)}
  }
 }
 if(S.stepNo%Math.max(1,Math.round(.2*c.imuHz))===0||S.finished)record(S);
 if(!S.ekf.p.every(Number.isFinite)||!S.P.every(Number.isFinite)){S.finished=true;addEvent(S,'Numerical error: non-finite filter state')}
 if(S.t>=c.duration-1e-8){S.finished=true;addEvent(S,'Run completed')}
}
// A steady measurement record interval, expressed in sample counts.
function simulateSteps(S,seconds){const target=Math.min(S.c.duration,S.t+Math.max(0,seconds));const n=Math.ceil((target-S.t)/S.dt-1e-9);for(let i=0;i<n&&!S.finished;i++)simulationStep(S)}
function finishRun(S,duration){const target=Math.min(duration??S.c.duration,S.c.duration);const count=Math.ceil((target-S.t)/S.dt)+1;for(let i=0;i<count&&!S.finished&&S.t<target-1e-10;i++)simulationStep(S);record(S)}
function summary(S){const c=S.c,tcr=tcReadout(S),tight=c.navArchitecture==='tight',pe=tight?tcr.pe:posErr(S.ekf,S.truth),pi=posErr(S.ins,S.truth),ve=tight?tcr.ve:norm(sub(S.ekf.v,S.truth.v)),att=tight?tcr.att:attitudeErr(S.ekf,S.truth),RMS=Math.sqrt(S.rmsSum/Math.max(1,S.rmsCount));return {t:S.t,pe,pi,ve,att,rms:RMS,fixes:tight?S.tc.accepted:S.accepted,rejected:tight?S.tc.rejected:S.rejected,missed:S.missed,tc:tcr,legacyError:posErr(S.ekf,S.truth),baro:S.aid.baro.accepted,mag:S.aid.mag.accepted,zupt:S.aid.zupt.accepted,meanNEES:S.neesCount?S.neesSum/S.neesCount:NaN,sig:tight?tcr.sig:Math.sqrt(Math.max(0,S.P[0]+S.P[16]+S.P[32])),ba:tight?S.tc.est.ba:S.ekf.ba,bg:tight?S.tc.est.bg:S.ekf.bg,finished:S.finished};}
let baseline=null,c,sim,running=true,plotMode='errors',viewMode='xy',userMotion=new Function('t','c','"use strict";\n'+scriptExamples.spiral),mcData=[],mcBusy=false;
let compiledTrajectory=scriptExamples.spiral, batchRun=null;
const runInputs=new WeakMap();
const map=$('map'),chart1=$('plot1'),chart2=$('plot2');const camera={cx:0,cy:0,scale:1,follow:false,wasFit:false};let lastFrame=0,budget=0,dragging=null;
function setMessage(id,msg,kind=''){const el=$(id);el.textContent=msg;el.className='statusline '+(kind==='error'?'fail':kind==='good'?'good':'')}
function restart(){
 try {
  const next=getConfig();
  validateRunInputs(next);
  if(next.mission==='custom'){
   if($('script').value!==compiledTrajectory)throw Error('Apply the custom trajectory before running this configuration.');
   validateTrajectory(userMotion,next);
  }
  const nextRun=build(next,userMotion,next.seed,true);
  batchRun=null;
  c=next;sim=nextRun;budget=0;camera.wasFit=false;camera.follow=false;
  $('follow').textContent='Follow: off';$('follow').setAttribute('aria-pressed','false');
  running=true;fitCamera();render();setMessage('applyStatus','Configuration applied. Seed '+c.seed+'.','good');
  return true;
 } catch(error) {
  setMessage('applyStatus',error.message,'error');
  return false;
 }
}

function runToEnd(){
 if(batchRun){batchRun=null;record(sim);render();return;}
 if(!sim||sim.finished||mcBusy)return;
 const run=sim;
 running=false;batchRun=run;budget=0;render();
 function nextChunk(){
  if(batchRun!==run)return;
  const deadline=performance.now()+12;
  do {simulationStep(run);} while(!run.finished&&performance.now()<deadline);
  if(run.finished){batchRun=null;record(run);render();}
  else requestAnimationFrame(nextChunk);
 }
 requestAnimationFrame(nextChunk);
}

function updateTransport(){
 const advancing=Boolean(batchRun), finished=sim.finished, complete=finished&&sim.t>=c.duration-1e-8;
 $('status').className='state '+((running||advancing)&&!finished?'on':'');
 const status=finished?(complete?'Complete':'Stopped'):advancing?'Fast-forwarding':running?'Running':'Paused';
 if($('status').textContent!==status)$('status').textContent=status;
 $('clock').textContent='T+'+sim.t.toFixed(1)+' / '+c.duration+' s';
 $('run').textContent=finished?'Run again':running?'Pause':'Resume';
 $('run').disabled=advancing;
 $('step').disabled=advancing||finished;
 $('runAll').textContent=advancing?'Stop fast-forward':'Run to end';
 $('runAll').disabled=finished||mcBusy;
 $('saveBaseline').disabled=!complete;
 $('clearBaseline').disabled=!baseline;
 $('mcRun').disabled=advancing||mcBusy;
 const progress=$('runProgress');
 progress.hidden=!advancing;progress.max=c.duration;progress.value=sim.t;
}
function pp(p){if(viewMode==='xz')return[p[0],p[2]-c.altitude];if(viewMode==='iso')return[p[0]-.72*p[1],.37*p[0]+.37*p[1]+1.25*(p[2]-c.altitude)];return[p[0],p[1]]}
function coords(p,W,H){const a=pp(p);return[W/2+(a[0]-camera.cx)*camera.scale,H/2-(a[1]-camera.cy)*camera.scale]}
function fitCamera(){if(!sim)return;const W=map.clientWidth||700,H=map.clientHeight||420;let lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];for(let i=0;i<=240;i++){try{const p=pp(truthMotion(c,c.duration*i/240,userMotion).p);for(let j=0;j<2;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j])}}catch(e){break}}
if(!Number.isFinite(lo[0]))return;const dx=Math.max(30,hi[0]-lo[0]),dy=Math.max(30,hi[1]-lo[1]);camera.cx=(lo[0]+hi[0])/2;camera.cy=(lo[1]+hi[1])/2;camera.scale=Math.min((W-100)/dx,(H-95)/dy,15)*.90;camera.scale=Math.max(.005,camera.scale);camera.wasFit=true}
function resizeCanvas(canvas){const dpr=Math.min(2,window.devicePixelRatio||1),r=canvas.getBoundingClientRect(),w=Math.max(2,Math.round(r.width*dpr)),h=Math.max(2,Math.round(r.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return {ctx,W:r.width,H:r.height}}
const cssVar=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function linePath(ctx,pts,W,H,color,width,dash=[]){if(pts.length<2)return;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();let first=true;for(const p of pts){const [x,y]=coords(p,W,H);if(first){ctx.moveTo(x,y);first=false}else ctx.lineTo(x,y)}ctx.stroke();ctx.setLineDash([])}
function drawMap(){if(!sim)return;const {ctx,W,H}=resizeCanvas(map),dpr=Math.min(2,devicePixelRatio||1);ctx.clearRect(0,0,W,H);ctx.fillStyle=cssVar('--canvas');ctx.fillRect(0,0,W,H);if(camera.follow){const pos=pp(c.navArchitecture==='tight'?tcReadout(sim).p:sim.ekf.p);camera.cx+=(pos[0]-camera.cx)*.16;camera.cy+=(pos[1]-camera.cy)*.16}
const stepU=Math.pow(10,Math.floor(Math.log10(85/camera.scale))),tick=[1,2,5,10].map(x=>x*stepU).find(x=>x*camera.scale>=55)||10*stepU,grid=cssVar('--map-grid');ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.fillStyle=cssVar('--faint');ctx.font='10px Segoe UI, Arial';for(const axis of [0,1]){const size=axis===0?W:H,center=axis===0?camera.cx:camera.cy;const low=center-size/(2*camera.scale),high=center+size/(2*camera.scale),start=Math.ceil(low/tick)*tick;for(let v=start;v<=high;v+=tick){const q=axis===0?W/2+(v-camera.cx)*camera.scale:H/2-(v-camera.cy)*camera.scale;ctx.beginPath();if(axis===0){ctx.moveTo(q,0);ctx.lineTo(q,H)}else{ctx.moveTo(0,q);ctx.lineTo(W,q)}ctx.stroke();if(axis===0)ctx.fillText(v.toFixed(tick<1?1:0),q+4,53);else ctx.fillText(v.toFixed(tick<1?1:0),5,q-5)}}
ctx.strokeStyle=cssVar('--map-axis');ctx.lineWidth=1;ctx.beginPath();let xo=W/2-camera.cx*camera.scale,yo=H/2+camera.cy*camera.scale;ctx.moveTo(xo,0);ctx.lineTo(xo,H);ctx.moveTo(0,yo);ctx.lineTo(W,yo);ctx.stroke();
const truthPts=[];for(let i=0;i<=260;i++)truthPts.push(truthMotion(c,c.duration*i/260,userMotion).p);linePath(ctx,truthPts,W,H,'#718694',1.9,[5,4]);if(sim.hist.length>1){linePath(ctx,sim.hist.map(h=>h.u),W,H,'#ca8d52',1.75);linePath(ctx,sim.hist.map(h=>h.p),W,H,'#247fb5',2.1)}
for(const g of sim.gps){if(viewMode==='iso'&&g.t%3>1)continue;const [x,y]=coords(g.p,W,H);if(x<-4||y<-4||x>W+4||y>H+4)continue;ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.strokeStyle=g.accepted?'#8aaec4':'#bc6e65';ctx.lineWidth=1;ctx.stroke()}
if(viewMode==='xy'){const activeP=c.navArchitecture==='tight'?tcReadout(sim).p:sim.ekf.p,aa=c.navArchitecture==='tight'?dot(sim.tc.site.E,[sim.tc.P[0]*sim.tc.site.E[0]+sim.tc.P[1]*sim.tc.site.E[1]+sim.tc.P[2]*sim.tc.site.E[2],sim.tc.P[NT]*sim.tc.site.E[0]+sim.tc.P[NT+1]*sim.tc.site.E[1]+sim.tc.P[NT+2]*sim.tc.site.E[2],sim.tc.P[2*NT]*sim.tc.site.E[0]+sim.tc.P[2*NT+1]*sim.tc.site.E[1]+sim.tc.P[2*NT+2]*sim.tc.site.E[2]]):sim.P[0],bb=c.navArchitecture==='tight'?0:sim.P[1],dd=c.navArchitecture==='tight'?dot(sim.tc.site.N,[sim.tc.P[0]*sim.tc.site.N[0]+sim.tc.P[1]*sim.tc.site.N[1]+sim.tc.P[2]*sim.tc.site.N[2],sim.tc.P[NT]*sim.tc.site.N[0]+sim.tc.P[NT+1]*sim.tc.site.N[1]+sim.tc.P[NT+2]*sim.tc.site.N[2],sim.tc.P[2*NT]*sim.tc.site.N[0]+sim.tc.P[2*NT+1]*sim.tc.site.N[1]+sim.tc.P[2*NT+2]*sim.tc.site.N[2]]):sim.P[N+1],theta=.5*Math.atan2(2*bb,aa-dd),disc=Math.sqrt(Math.max(0,(aa-dd)**2+4*bb*bb)),r1=2*Math.sqrt(Math.max(0,(aa+dd+disc)/2)),r2=2*Math.sqrt(Math.max(0,(aa+dd-disc)/2)),[cx,cy]=coords(activeP,W,H);if(Number.isFinite(r1)&&r1*camera.scale<2500){ctx.beginPath();ctx.save();ctx.translate(cx,cy);ctx.rotate(-theta);ctx.ellipse(0,0,r1*camera.scale,r2*camera.scale,0,0,Math.PI*2);ctx.restore();ctx.strokeStyle='#247fb5';ctx.lineWidth=1;ctx.setLineDash([4,3]);ctx.stroke();ctx.setLineDash([])}}
for(const item of [{p:sim.truth.p,color:'#354d5b',r:5},{p:sim.ins.p,color:'#ce8d4e',r:4},{p:c.navArchitecture==='tight'?tcReadout(sim).p:sim.ekf.p,color:'#247fb5',r:4}]){const [x,y]=coords(item.p,W,H);ctx.fillStyle=item.color;ctx.beginPath();ctx.arc(x,y,item.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle=cssVar('--surface');ctx.lineWidth=1.3;ctx.stroke()}
const nose=rot(sim.truth.q,[12/Math.max(camera.scale,.3),0,0]),head=plus(sim.truth.p,nose),[tx,ty]=coords(sim.truth.p,W,H),[hx,hy]=coords(head,W,H);let dx=hx-tx,dy=hy-ty,len=Math.hypot(dx,dy);if(len>1e-8){dx/=len;dy/=len;ctx.strokeStyle='#354d5b';ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(tx,ty);ctx.lineTo(tx+dx*17,ty+dy*17);ctx.stroke()}
ctx.fillStyle=cssVar('--muted');ctx.font='11px Segoe UI, Arial';if(W>620)ctx.fillText(viewMode==='xy'?'Easting / Northing (m)':viewMode==='xz'?'Easting / Up (m)':'ENU isometric projection',W-190,H-37);
}
function drawChart(canvas,series,title,unit='',outage=true){const {ctx,W,H}=resizeCanvas(canvas);ctx.fillStyle=cssVar('--plot');ctx.fillRect(0,0,W,H);const left=43,right=10,top=46,bottom=24,plotW=Math.max(20,W-left-right),plotH=Math.max(20,H-top-bottom),arr=sim.hist,minX=0,maxX=Math.max(15,sim.c.duration),visible=arr.filter((h,i)=>i%Math.max(1,Math.ceil(arr.length/800))===0);let vals=[];for(const s of series)for(const h of visible){const v=s.fn(h);if(Number.isFinite(v))vals.push(v)}if(vals.length===0)vals=[0,1];let ymin=Math.min(0,...vals),ymax=Math.max(0,...vals);if(ymax-ymin<1e-7){ymin-=1;ymax+=1}else{const m=(ymax-ymin)*.09;ymin-=m;ymax+=m}
const xf=t=>left+t/maxX*plotW,yf=v=>top+plotH-(v-ymin)/(ymax-ymin)*plotH;
if(outage&&sim.c.gnssFusion&&sim.c.outageLen>0){const a=Math.max(0,sim.c.outageAt),b=Math.min(maxX,a+sim.c.outageLen);ctx.fillStyle=cssVar('--accent-light');ctx.fillRect(xf(a),top,Math.max(0,xf(b)-xf(a)),plotH)}
ctx.font='10px Segoe UI, Arial';ctx.strokeStyle=cssVar('--line');ctx.fillStyle=cssVar('--muted');ctx.lineWidth=1;for(let i=0;i<=4;i++){const y=top+i*plotH/4,val=ymax-i*(ymax-ymin)/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(W-right,y);ctx.stroke();ctx.fillText(val.toFixed(Math.abs(val)>100?0:Math.abs(val)>10?1:2),4,y+3)}for(let i=0;i<=4;i++){const t=maxX*i/4,x=xf(t);ctx.fillText(t.toFixed(0),x-8,H-9)}
for(const s of series){ctx.beginPath();ctx.strokeStyle=s.color;ctx.lineWidth=s.width||1.65;ctx.setLineDash(s.dash||[]);let started=false;for(const h of visible){const value=s.fn(h);if(!Number.isFinite(value))continue;const x=xf(h.t),y=yf(value);if(!started){ctx.moveTo(x,y);started=true}else ctx.lineTo(x,y)}ctx.stroke();ctx.setLineDash([])}
let x=left;for(const s of series){ctx.fillStyle=s.color;ctx.fillRect(x,34,12,2);ctx.fillStyle=cssVar('--muted');ctx.font='10px Segoe UI, Arial';ctx.fillText(s.name,x+16,37);x+=Math.min(150,ctx.measureText(s.name).width+36)}ctx.fillStyle=cssVar('--muted');ctx.fillText('Time (s)',W-55,H-9);
}
function drawPlots(){if(!sim)return;let a,b,inf='';const fused='#247fb5',raw='#ca8d52',low='#669881',red='#b46a63',ref='#898f96';if(plotMode==='integrity'){a={title:'Horizontal diagnostic bound · m',series:[{name:'HPL diagnostic',color:fused,fn:h=>h.hpl},{name:'Alert limit',color:red,fn:h=>c.hAlarmLimit,dash:[4,3]}]};b={title:'Vertical diagnostic bound · m',series:[{name:'VPL diagnostic',color:fused,fn:h=>h.vpl},{name:'Alert limit',color:red,fn:h=>c.vAlarmLimit,dash:[4,3]}]};inf='Covariance-scaled diagnostics; not certified protection levels.'}else if(plotMode==='satellites'){a={title:'Satellites and geometry',series:[{name:'Tracked satellites',color:fused,fn:h=>h.tcSats},{name:'PDOP',color:raw,fn:h=>h.tcPDOP,dash:[3,3]}]};b={title:'Receiver clock · metres',series:[{name:'Estimated clock',color:fused,fn:h=>h.tcClock},{name:'Clock estimation error',color:red,fn:h=>h.tcClockError,dash:[3,3]}]};inf='Synthetic circular-orbit constellation, elevation screening and Sagnac correction. Receiver clock is estimated jointly with navigation states.'}else if(plotMode==='errors'){a={title:'3D position error · m',series:[{name:'Fused',color:fused,fn:h=>h.pe},{name:'INS-only',color:raw,fn:h=>h.pi,dash:[4,2]},{name:c.navArchitecture==='tight'?'Legacy ENU':'Tight ECEF',color:ref,fn:h=>c.navArchitecture==='tight'?h.lcPe:h.tcPe,dash:[2,3]}]};b={title:'Position error and predicted σ · m',series:[{name:'Actual 3D error',color:fused,fn:h=>h.pe},{name:'2 × 3D σ',color:low,fn:h=>2*h.sig,dash:[4,3]}]};if(baseline){const interpolate=(h)=>{const a=baseline.hist;let lo=0,hi=a.length-1;while(lo<hi){const m=(lo+hi)>>1;if(a[m].t<h.t)lo=m+1;else hi=m}const j=Math.max(1,lo),p=a[j-1],q=a[j];const w=Math.max(0,Math.min(1,(h.t-p.t)/Math.max(1e-12,q.t-p.t)));return p.pe*(1-w)+q.pe*w};a.series.push({name:'Saved baseline',color:ref,fn:interpolate,dash:[2,3]});}inf='Fused EKF and unaided INS share the same measurements. Saved baseline is shown as dotted gray, when available.'}
else if(plotMode==='innovation'){a={title:c.navArchitecture==='tight'?'Mean per-channel NIS (expected 1)':'GNSS NIS (6 DOF)',series:[{name:'NIS',color:fused,fn:h=>h.nis},{name:c.navArchitecture==='tight'?'Expected mean':'Gate',color:red,fn:h=>c.navArchitecture==='tight'?1:sim.c.nisGate,dash:[5,4]}]};b={title:'Position innovation magnitude · m',series:[{name:'Pre-fit residual',color:raw,fn:h=>h.res}]};inf='GNSS innovation statistics are sampled at IMU logging times; non-finite intervals are omitted.'}
else if(plotMode==='bias'){a={title:'Body X accel bias · mg',series:[{name:'True',color:raw,fn:h=>h.baTrue},{name:'Estimated',color:fused,fn:h=>h.baEst}]};b={title:'Body Z gyro bias · deg/hour',series:[{name:'True',color:raw,fn:h=>h.bgTrue},{name:'Estimated',color:fused,fn:h=>h.bgEst}]};inf='Bias estimation convergence depends on trajectory excitation and GNSS observability.'}
else if(plotMode==='consistency'){a={title:'Position NEES · 3 degrees of freedom',series:[{name:'NEES',color:fused,fn:h=>h.nees},{name:'95% threshold',color:red,fn:h=>7.815,dash:[4,3]},{name:'Expected mean',color:low,fn:h=>3,dash:[2,3]}]};b={title:c.navArchitecture==='tight'?'Mean per-channel NIS · expected 1':'GNSS NIS · 6 degrees of freedom',series:[{name:'GNSS NIS',color:raw,fn:h=>h.nis},{name:c.navArchitecture==='tight'?'Expected mean':'99% threshold',color:red,fn:h=>c.navArchitecture==='tight'?1:16.812,dash:[4,3]}]};inf='Position NEES uses truth only for offline validation, not estimator feedback. A single run is not a consistency test.'}
else if(plotMode==='aiding'){a={title:'Barometer / magnetometer NIS',series:[{name:'Baro',color:fused,fn:h=>h.baroNis},{name:'Heading',color:raw,fn:h=>h.magNis}]};b={title:'Auxiliary measurements accepted · cumulative',series:[{name:'Barometer',color:fused,fn:h=>h.baro},{name:'Heading',color:low,fn:h=>h.mag},{name:'ZUPT',color:red,fn:h=>h.zupt}]};inf='Auxiliary aiding uses separate 1-DOF (baro/heading) or 3-DOF (ZUPT) innovation gates.'}
else {a={title:'3D position · 1σ / actual · m',series:[{name:'Predicted 1σ',color:low,fn:h=>h.sig},{name:'Actual error',color:fused,fn:h=>h.pe}]};b={title:'Attitude error · deg',series:[{name:'True angular error',color:red,fn:h=>h.att}]};inf='1σ is root-sum-square of position covariance diagonals; it is not a statistical confidence ellipsoid radius.'}
$('chartName1').textContent=a.title;$('chartName2').textContent=b.title;$('plotInfo').textContent=inf;drawChart(chart1,a.series,a.title);drawChart(chart2,b.series,b.title)}
const fmt=(v,n=2)=>Number.isFinite(v)?v.toFixed(n):'—';
function render(){if(!sim)return;
updateTransport();
const s=summary(sim),outage=c.gnssFusion&&sim.t>=c.outageAt&&sim.t<c.outageAt+c.outageLen;
const tight=c.navArchitecture==='tight',hasGps=c.gnssFusion&&(tight?sim.tc.accepted:sim.accepted)>0;
$('posError').textContent=fmt(s.pe,2);$('insError').textContent=fmt(s.pi,2);$('velError').textContent=fmt(s.ve,3);$('posSigma').textContent=fmt(s.sig,2);$('rmsNow').textContent=fmt(s.rms,2)+' m';$('attError').textContent=fmt(s.att,3)+'°';$('nisNow').textContent=tight?fmt(sim.tc.nis,2):(sim.latest?fmt(sim.latest.nis,2):'—');$('acceptReject').textContent=tight?(sim.tc.accepted+' / '+sim.tc.rejected):(sim.accepted+' / '+sim.rejected);$('fixCount').textContent=tight?(sim.tc.accepted+' channel measurements'):(sim.accepted+' accepted fixes');$('timeStep').textContent=fmt(sim.dt*1000,1)+' ms';$('gnssAvail').textContent=!c.gnssFusion?'Disabled':outage?'Outage':tight?(sim.tc.used+' tracked'):'Available';$('filterState').textContent=!c.gnssFusion?(c.baroFusion||c.magFusion||c.zuptFusion?'Aux aided':'INS only'):outage?(c.baroFusion||c.magFusion||c.zuptFusion?'Aux aided':'Coasting'):hasGps?'Aided':'Acquiring';$('navSummary').textContent=(tight?'Tight-coupled: ':'Loose-coupled: ')+fmt(s.pe,2)+' m';$('imuSummary').textContent='INS only: '+fmt(s.pi,2)+' m';$('gpsSummary').textContent='GNSS: '+(!c.gnssFusion?'off':outage?'outage':hasGps?'tracking':'acquiring');$('baEst').textContent=s.ba.map(v=>fmt(v*1000/G0,1)).join(' / ');$('bgEst').textContent=s.bg.map(v=>fmt(v*DEG*3600,1)).join(' / ');$('baTrue').textContent=sim.trueBa.map(v=>fmt(v*1000/G0,1)).join(' / ');$('bgTrue').textContent=sim.trueBg.map(v=>fmt(v*DEG*3600,1)).join(' / ');$('eventLog').textContent=sim.events.slice(0,14).join('\n');$('baroCount').textContent=sim.aid.baro.accepted+' / '+sim.aid.baro.rejected;
$('magCount').textContent=sim.aid.mag.accepted+' / '+sim.aid.mag.rejected;
$('zuptCount').textContent=sim.aid.zupt.accepted+' / '+sim.aid.zupt.rejected;
$('neesNow').textContent=fmt(s.meanNEES,2);
$('spoofStatus').textContent=sim.spoofActive?'ACTIVE':(!c.spoofEnable?'Off':'Idle');
$('scenarioSummary').textContent=(baseline?`Saved baseline RMS ${fmt(baseline.sum.rms,2)} m · Current ${fmt(s.rms,2)} m · Δ ${fmt(s.rms-baseline.sum.rms,2)} m`:'No baseline saved. Run to end, save a baseline, then compare revised settings.');
drawMap();drawPlots();tcRender()}
function loop(now){
 if(!lastFrame)lastFrame=now;
 const delta=Math.max(0,Math.min(.09,(now-lastFrame)/1000));lastFrame=now;
 if(sim&&running&&!sim.finished&&!mcBusy){
  budget=Math.min(1.5,budget+delta*Number($('playback').value));
  const steps=Math.min(160,Math.floor(budget/sim.dt));
  for(let k=0;k<steps&&!sim.finished;k++)simulationStep(sim);
  budget-=steps*sim.dt;
  if(sim.finished){running=false;record(sim);render();}
 }
 if(!mcBusy&&(running||batchRun)&&(now-(loop.lastPaint||0)>75)){render();loop.lastPaint=now;}
 requestAnimationFrame(loop);
}
function download(name,data,mime='text/plain'){const blob=new Blob([data],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function exportCsv(){if(!sim)return;
 const rows=['time_s,truth_E_m,truth_N_m,truth_U_m,ekf_E_m,ekf_N_m,ekf_U_m,ins_E_m,ins_N_m,ins_U_m,position_error_m,ins_error_m,velocity_error_m,attitude_error_deg,pos_sigma_3d_m,GNSS_NIS,position_NEES,baro_NIS,heading_NIS,gnss_accepted,gnss_rejected,baro_accepted,heading_accepted,zupt_accepted,spoof_active,tc_error_m,legacy_error_m,satellites_used,tc_HDOP,tc_PDOP,clock_est_m,clock_error_m,tc_code_doppler_accepted,tc_code_doppler_rejected'];
 for(const h of sim.hist)rows.push([h.t,...h.truth,...h.p,...h.u,h.pe,h.pi,h.ve,h.att,h.sig,h.nis,h.nees,h.baroNis,h.magNis,h.acc,h.rej,h.baro,h.mag,h.zupt,h.spoof,h.tcPe,h.lcPe,h.tcSats,h.tcHDOP,h.tcPDOP,h.tcClock,h.tcClockError,h.tcAccepted,h.tcRejected].map(v=>Number.isNaN(v)?'':v).join(','));
 download('navlab_telemetry_v3.csv',rows.join('\n'),'text/csv');
}
function selfTest(){try{const q=qEuler(0,0,Math.PI/2),v=rot(q,[1,0,0]),e=Math.hypot(v[0],v[1]-1,v[2]);let nav={p:[0,0,0],v:[0,0,0],q:[1,0,0,0],ba:[0,0,0],bg:[0,0,0]};for(let i=0;i<500;i++)mechanize(nav,[1,0,9.80665],[0,0,0],.01,9.80665);const err=Math.abs(nav.p[0]-12.5)+Math.abs(nav.v[0]-5)+Math.abs(nav.p[2]);const unit=Math.abs(norm(qm(q,qc(q)))-1);const h=Math.abs(wrapPi(yawQ(q)-Math.PI/2));const P=initCov({...getConfig(),pPos:2}),testS={P,ekf:{p:[0,0,0]},truth:{p:[2,0,0]}};const nees=positionNEES(testS);const tcCheck=tcModelSelfTest();if(h>1e-11||Math.abs(nees-1)>1e-9||e>1e-11||err>1e-9||unit>1e-11)throw Error('Quaternion / mechanics checks failed');setMessage('testOutput',`PASS · 90° yaw error ${e.toExponential(1)}; analytic INS error ${err.toExponential(1)}; position NEES ${nees.toFixed(3)}; ${tcCheck}`,'good')}catch(e){setMessage('testOutput',e.message,'error')}}
function pct(values,p){const a=values.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return NaN;const i=(a.length-1)*p,j=Math.floor(i),f=i-j;return a[j]*(1-f)+a[Math.min(j+1,a.length-1)]*f}
async function monteCarlo(){if(mcBusy)return;try{const cfg=getConfig(),trials=Math.floor(Number($('mcCount').value)),dur=Math.min(cfg.duration,Number($('mcDuration').value));if(!(trials>=1&&trials<=80&&dur>0))throw Error('Invalid Monte Carlo settings');let custom=userMotion;if(cfg.mission==='custom')truthMotion(cfg,0,custom);mcBusy=true;$('mcRun').disabled=true;mcData=[];$('mcOutput').textContent='Initializing trial campaign...';for(let i=0;i<trials;i++){const run=build(cfg,custom,cfg.seed+i*1009);finishRun(run,dur);const sm=summary(run);mcData.push({trial:i+1,seed:cfg.seed+i*1009,rms_m:sm.rms,final_error_m:sm.pe,ins_final_m:sm.pi,max_error_m:run.maxErr,fixes:sm.fixes,rejected:sm.rejected,invalid:run.invalid,mean_position_NEES:sm.meanNEES,baro_fixes:sm.baro,heading_fixes:sm.mag,zupt_fixes:sm.zupt,satellites_used:run.tc.used,tc_final_m:sm.tc.pe,legacy_final_m:sm.legacyError,tc_code_updates:run.tc.pseudo,tc_doppler_updates:run.tc.doppler,tc_rejected:run.tc.rejected});$('mcOutput').textContent=`Completed ${i+1} / ${trials} trials...`;if(i%2===1)await new Promise(resolve=>setTimeout(resolve,0))}
const rms=mcData.map(x=>x.rms_m),final=mcData.map(x=>x.final_error_m);$('mcOutput').textContent=`${trials} runs · ${dur.toFixed(0)} s each\nMean RMS position  ${fmt(rms.reduce((a,b)=>a+b,0)/trials,2)} m\n95th pct RMS        ${fmt(pct(rms,.95),2)} m\n95th pct final      ${fmt(pct(final,.95),2)} m
Mean position NEES   ${fmt(mcData.reduce((a,b)=>a+b.mean_position_NEES,0)/trials,2)} (3 expected)\nWorst final error   ${fmt(Math.max(...final),2)} m\nRejected fixes      ${mcData.reduce((a,b)=>a+b.rejected,0)}\nSeeds               ${cfg.seed} + 1009×trial index\n\nSee CSV for all trial results.`}catch(e){$('mcOutput').textContent='Campaign error: '+e.message}finally{mcBusy=false;$('mcRun').disabled=false;render()}}
function selectScenario(){
 const mode=$('scenarioSelect').value;
 const put=(dict)=>{for(const [key,value] of Object.entries(dict)){const el=$(key);if(!el)continue;if(typeof value==='boolean')el.checked=value;else el.value=value}};
 if(mode==='nominal')put({navArchitecture:'tight',elevMask:10,azBlockWidth:0,azBlock:180,satCount:24,maxChannels:12,clockBias0:60,clockDrift0:.35,mission:'figure8',gnssFusion:true,baroFusion:false,magFusion:false,zuptFusion:false,spoofEnable:false,multipathAmp:0,outlierPct:1,dropout:1,gnssH:1.8,gnssV:3,outageAt:40,outageLen:30});
 if(mode==='urban')put({navArchitecture:'tight',elevMask:25,azBlockWidth:100,azBlock:190,mission:'slalom',gnssFusion:true,baroFusion:true,magFusion:true,zuptFusion:false,spoofEnable:false,multipathAmp:5,dropout:22,gnssH:7,gnssV:12,outageAt:32,outageLen:38});
 if(mode==='spoof')put({mission:'straight',gnssFusion:true,baroFusion:true,magFusion:false,zuptFusion:false,spoofEnable:true,spoofAt:50,spoofLen:50,spoofRate:1.8,outageLen:0,multipathAmp:0,dropout:0});
 if(mode==='magnetic')put({mission:'circle',gnssFusion:false,baroFusion:true,magFusion:true,zuptFusion:false,spoofEnable:false,magFaultAt:38,magFaultLen:36,magFaultDeg:32,outageLen:0});
 if(mode==='limited')put({mission:'figure8',gnssFusion:true,navArchitecture:'tight',elevMask:40,azBlock:190,azBlockWidth:180,codeNoise:1.2,gnssHz:1,dropout:3,outageAt:50,outageLen:0,baroFusion:false,magFusion:false});if(mode==='stationary')put({mission:'hover',gnssFusion:false,baroFusion:true,magFusion:true,zuptFusion:true,spoofEnable:false,outageLen:0});
 restart();setMessage('applyStatus','Scenario loaded: '+$('scenarioSelect').selectedOptions[0].textContent,'good');
}
$('applyScenario').addEventListener('click',()=>selectScenario());
$('saveBaseline').addEventListener('click',()=>{
 if(!sim?.finished||sim.t<sim.c.duration-1e-8)return;
 baseline={hist:sim.hist.map(h=>({...h,p:h.p.slice(),truth:h.truth.slice()})),sum:summary(sim),config:{...sim.c}};
 $('baselineStatus').textContent='Saved · RMS '+fmt(baseline.sum.rms,2)+' m';render();
});
$('clearBaseline').addEventListener('click',()=>{baseline=null;$('baselineStatus').textContent='None';render()});
$('report').addEventListener('click',()=>{
 if(!sim)return;
 const report={app:'NavLab',version:'4.0',model:sim.c.navArchitecture==='tight'?'ECEF strapdown 19-state tightly coupled ESKF':'Local ENU 15-state loosely coupled ESKF',assumptions:['Local ENU model assumes flat Earth / constant gravity; tightly coupled ECEF model uses central gravity, Earth rotation, and a tangent-frame prescribed trajectory','Prescribed truth trajectory','GNSS loosely coupled position and velocity','Barometer bias and heading bias not estimated','ZUPT requires an externally supplied stationary flag','Synthetic multi-constellation circular or imported ECEF state samples; not native RINEX NAV, SP3 or broadcast ephemeris parsing; simplified atmosphere, no carrier phase','Pseudorange and Doppler single-channel innovations; first-order ECEF error transition','Finite difference satellite Doppler approximation'],gnssSatellite:{used:sim.tc.used,visible:sim.tc.visible,hdop:sim.tc.hdop,pdop:sim.tc.pdop,accepted:sim.tc.accepted,rejected:sim.tc.rejected,receiverClockEstimate_m:sim.tc.est.cb,receiverClockTruth_m:sim.tc.cbTruth},config:sim.c,statistics:{...summary(sim),gnss_missed:sim.missed,invalid_updates:sim.invalid,maximum_position_error_m:sim.maxErr,aux_aiding:sim.aid},baseline:baseline?{summary:baseline.sum,config:baseline.config}:null,events:sim.events.slice().reverse()};
 download('navlab_run_report_v4.json',JSON.stringify(report,null,2),'application/json');
});
$('preset').addEventListener('change',()=>{const p=presets[$('preset').value];if(p){for(const [id,value] of Object.entries(p))$(id).value=value;setMessage('applyStatus','Profile loaded; click Apply / restart')}});
$('apply').addEventListener('click',restart);
$('reset').addEventListener('click',()=>resetRun(false));
$('run').addEventListener('click',()=>{
 if(!sim||batchRun)return;
 if(sim.finished){resetRun(true);return;}
 running=!running;budget=0;render();
});
$('step').addEventListener('click',()=>{if(!sim||sim.finished||batchRun)return;running=false;budget=0;simulateSteps(sim,1);record(sim);render()});
$('runAll').addEventListener('click',runToEnd);
$('viewMode').addEventListener('change',()=>{viewMode=$('viewMode').value;fitCamera();render()});$('fit').addEventListener('click',()=>{fitCamera();render()});$('follow').addEventListener('click',()=>{setFollow(!camera.follow);render()});$('theme').addEventListener('click',()=>{const isDark=document.documentElement.dataset.theme==='dark';document.documentElement.dataset.theme=isDark?'light':'dark';$('theme').textContent=isDark?'Dark theme':'Light theme';render()});
$('tabs').addEventListener('click',e=>{
 const btn=e.target.closest('button[data-plot]');if(!btn)return;
 plotMode=btn.dataset.plot;
 for(const button of $('tabs').querySelectorAll('button')){
  button.classList.toggle('active',button===btn);
  button.setAttribute('aria-pressed',String(button===btn));
 }
 drawPlots();
});
function validateTrajectory(fn,config){
 for(const t of [0,.02,1,10]){
  const sample=fn(t,config);
  if(!sample||!['p','v','a'].every(key=>Array.isArray(sample[key])&&sample[key].length===3&&sample[key].every(Number.isFinite)))
   throw Error('Return three finite coordinates for position, velocity and acceleration.');
 }
}
$('script').value=scriptExamples.spiral;
$('loadScript').addEventListener('click',()=>{$('script').value=scriptExamples[$('scriptExample').value];setMessage('scriptStatus','Example loaded. Apply the custom trajectory to use it.')});
$('compileScript').addEventListener('click',()=>{
 const previous=userMotion,previousSource=compiledTrajectory;
 try {
  const source=$('script').value;
  userMotion=new Function('t','c','"use strict";\n'+source);
  compiledTrajectory=source;
  $('mission').value='custom';
  if(!restart())throw Error($('applyStatus').textContent);
  setMessage('scriptStatus','Custom trajectory applied.','good');
 } catch(error){
  userMotion=previous;compiledTrajectory=previousSource;
  setMessage('scriptStatus',error.message,'error');
 }
});
$('jsonExport').addEventListener('click',()=>{try{const settings=getConfig();settings.customTrajectory=$('script').value;download('navlab_configuration.json',JSON.stringify({app:'NavLab',version:4,settings},null,2),'application/json')}catch(e){setMessage('applyStatus',e.message,'error')}});
$('jsonImport').addEventListener('click',()=>$('fileinput').click());
$('fileinput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try {
  const input=JSON.parse(await file.text()),settings=input?.settings??input;
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Expected a configuration object.');
  setConfig(settings);
  if(typeof settings.customTrajectory==='string')$('script').value=settings.customTrajectory;
  const next=settings.mission==='custom'?' Review and apply the custom trajectory.':' Click Apply settings to start a run.';
  setMessage('applyStatus','Loaded '+file.name+'.'+next,'good');
 } catch(error){setMessage('applyStatus','Import failed: '+error.message,'error');}
 finally {e.target.value='';}
});
$('saveCsv').addEventListener('click',exportCsv);$('selfTest').addEventListener('click',selfTest);$('mcRun').addEventListener('click',()=>monteCarlo());$('mcExport').addEventListener('click',()=>{if(!mcData.length){$('mcOutput').textContent='Run a campaign before exporting.';return}const headers=Object.keys(mcData[0]);download('navlab_monte_carlo.csv',[headers.join(','),...mcData.map(x=>headers.map(k=>x[k]).join(','))].join('\n'),'text/csv')});
function setFollow(enabled){
 camera.follow=enabled;
 $('follow').textContent='Follow: '+(enabled?'on':'off');
 $('follow').setAttribute('aria-pressed',String(enabled));
}
function zoomMap(factor,x,y){
 const rect=map.getBoundingClientRect(),offsetX=x-rect.width/2,offsetY=y-rect.height/2;
 const worldX=camera.cx+offsetX/camera.scale,worldY=camera.cy-offsetY/camera.scale;
 camera.scale=Math.max(.001,Math.min(80,camera.scale*factor));
 camera.cx=worldX-offsetX/camera.scale;camera.cy=worldY+offsetY/camera.scale;
 setFollow(false);drawMap();
}
map.addEventListener('wheel',e=>{
 if(!e.shiftKey)return;
 e.preventDefault();
 const rect=map.getBoundingClientRect();
 zoomMap(Math.exp(-e.deltaY*.001),e.clientX-rect.left,e.clientY-rect.top);
},{passive:false});
for(const [id,factor] of [['zoomIn',1.25],['zoomOut',.8]]){
 $(id).addEventListener('click',()=>zoomMap(factor,map.clientWidth/2,map.clientHeight/2));
}
map.addEventListener('pointerdown',e=>{map.setPointerCapture(e.pointerId);dragging={x:e.clientX,y:e.clientY,cx:camera.cx,cy:camera.cy,scale:camera.scale};setFollow(false)});map.addEventListener('pointermove',e=>{if(!dragging)return;camera.cx=dragging.cx-(e.clientX-dragging.x)/camera.scale;camera.cy=dragging.cy+(e.clientY-dragging.y)/camera.scale;drawMap()});function endDrag(){dragging=null}map.addEventListener('pointerup',endDrag);map.addEventListener('pointercancel',endDrag);

// NavLab V4: ECEF strapdown + 19-state right-error ESKF + GPS/GAL/BDS code and Doppler.
// ECEF position and velocity in metres / m s^-1; q_EB (scalar-first Hamilton) maps BODY -> ECEF.
// Error state [dr_e(3),dv_e(3),dtheta_b(3),dba_b(3),dbg_b(3),cb_m,cd_mps,ISB_GAL_m,ISB_BDS_m].
// Satellite constellation is synthetic (Keplerian circular orbits), NOT real broadcast ephemeris.
const NT=19, OM=7.2921151467e-5, MU=3.986004418e14, C_LIGHT=299792458, WGS_A=6378137, WGS_F=1/298.257223563;
const omegaE=[0,0,OM];
const tcNumberKeys=['siteLat','siteLon','siteHeight','satCount','satInclination','satEpoch','elevMask','maxChannels','azBlock','azBlockWidth','codeNoise','dopplerNoise','clockBias0','clockDrift0','clockRW','driftRW','clockPrior','driftPrior','ionoZenith','tropoZenith','atmoMismatch','satClockAmp','channelGate'];
const tcBoolKeys=['dopplerFusion','modelAtmosphere','tcGateEnabled','applySag'];
const tcNorm=a=>Math.hypot(...a);
const tcSkew=a=>[0,-a[2],a[1], a[2],0,-a[0], -a[1],a[0],0];
function tcBasis(latDeg,lonDeg){const p=latDeg*RAD,l=lonDeg*RAD,sp=Math.sin(p),cp=Math.cos(p),sl=Math.sin(l),cl=Math.cos(l);return {E:[-sl,cl,0],N:[-sp*cl,-sp*sl,cp],U:[cp*cl,cp*sl,sp]}}
function tcGeo(latDeg,lonDeg,h){const p=latDeg*RAD,l=lonDeg*RAD,s=Math.sin(p),a=WGS_A,e2=WGS_F*(2-WGS_F),R=a/Math.sqrt(1-e2*s*s);return [(R+h)*Math.cos(p)*Math.cos(l),(R+h)*Math.cos(p)*Math.sin(l),(R*(1-e2)+h)*s]}
function tcMatQ(M){const trc=M[0]+M[4]+M[8];let q;if(trc>0){const s=2*Math.sqrt(trc+1);q=[.25*s,(M[7]-M[5])/s,(M[2]-M[6])/s,(M[3]-M[1])/s]}else if(M[0]>M[4]&&M[0]>M[8]){const s=2*Math.sqrt(1+M[0]-M[4]-M[8]);q=[(M[7]-M[5])/s,.25*s,(M[1]+M[3])/s,(M[2]+M[6])/s]}else if(M[4]>M[8]){const s=2*Math.sqrt(1+M[4]-M[0]-M[8]);q=[(M[2]-M[6])/s,(M[1]+M[3])/s,.25*s,(M[5]+M[7])/s]}else{const s=2*Math.sqrt(1+M[8]-M[0]-M[4]);q=[(M[3]-M[1])/s,(M[2]+M[6])/s,(M[5]+M[7])/s,.25*s]}return qnormalize(q)}
function tcSite(c){const basis=tcBasis(c.siteLat,c.siteLon),origin=tcGeo(c.siteLat,c.siteLon,c.siteHeight),{E,N,U}=basis,C=[E[0],N[0],U[0],E[1],N[1],U[1],E[2],N[2],U[2]];return {...basis,origin,qENU:tcMatQ(C)}}
function tcToECEF(site,p){return plus(site.origin,plus(scale(site.E,p[0]),plus(scale(site.N,p[1]),scale(site.U,p[2]))))}
function tcVectorECEF(site,v){return plus(scale(site.E,v[0]),plus(scale(site.N,v[1]),scale(site.U,v[2])))}
function tcFromECEF(site,p){const d=sub(p,site.origin);return [dot(d,site.E),dot(d,site.N),dot(d,site.U)]}
function tcFromVelocity(site,v){return [dot(v,site.E),dot(v,site.N),dot(v,site.U)]}
function tcQTruth(site,qENU){return qnormalize(qm(site.qENU,qENU))}
function tcGrav(r){const d=tcNorm(r),s=-MU/(d*d*d);return scale(r,s)}
function tcCentrifugal(r){return cross(omegaE,cross(omegaE,r))}
function tcAcceleration(s,f){const grav=tcGrav(s.p),centr=tcCentrifugal(s.p),cor=scale(cross(omegaE,s.v),2);return sub(sub(plus(rot(s.q,f),grav),cor),centr)}
function tcMechanize(s,acc,gyro,dt){const f=sub(acc,s.ba),wb=sub(gyro,s.bg),half=qexp(scale(wb,.5*dt)),qMid=qnormalize(qm(qexp(scale(omegaE,-.5*dt)),qm(s.q,half))),a=tcAcceleration({...s,q:qMid},f);
 s.p=plus(s.p,plus(scale(s.v,dt),scale(a,.5*dt*dt)));s.v=plus(s.v,scale(a,dt));s.q=qnormalize(qm(qexp(scale(omegaE,-dt)),qm(s.q,qexp(scale(wb,dt)))))}
function tcInitCov(c){const P=new Float64Array(NT*NT),v=[c.pPos,c.pPos,c.pPos,c.pVel,c.pVel,c.pVel,c.pAtt*RAD,c.pAtt*RAD,c.pAtt*RAD,c.pBa*G0/1000,c.pBa*G0/1000,c.pBa*G0/1000,c.pBg*RAD/3600,c.pBg*RAD/3600,c.pBg*RAD/3600,c.clockPrior,c.driftPrior,c.isbPrior,c.isbPrior];for(let i=0;i<NT;i++)P[i*NT+i]=v[i]**2;return P}
function tcInit(S){const c=S.c,site=tcSite(c),tr=S.truth,entry={p:tcToECEF(site,tr.p),v:tcVectorECEF(site,tr.v),q:tcQTruth(site,tr.q)};
 // Shared initial errors and sensor biases allow fair comparison to the ENU ESKF.
 const init={p:tcToECEF(site,S.ekf.p),v:tcVectorECEF(site,S.ekf.v),q:tcQTruth(site,S.ekf.q),ba:[0,0,0],bg:[0,0,0],cb:0,cd:0,isbE:0,isbC:0};
 return {site,est:init,truth:entry,P:tcInitCov(c),cbTruth:c.clockBias0,cdTruth:c.clockDrift0,isbETruth:c.galBias0,isbCTruth:c.bdsBias0,exclusions:{},badSeq:{},integrity:{status:"PENDING",hpl:NaN,vpl:NaN},integrityLog:[],accepted:0,rejected:0,pseudo:0,doppler:0,missed:0,used:0,visible:0,hdop:NaN,vdop:NaN,pdop:NaN,gdop:NaN,nis:NaN,prRms:NaN,clockRms:0,channels:[],history:[],covAccum:0,dtAccum:0,lastAcc:null,lastGyro:null,satLog:[],maxErr:0}}
function tcJacCov(T,acc,gyro,dt,c){const n=NT,est=T.est,C=matR(est.q),f=sub(acc,est.ba),w=sub(gyro,est.bg),r=est.p,d=tcNorm(r),G=eye(n);for(let i=0;i<3;i++){G[i*n+3+i]=dt;for(let j=0;j<3;j++){G[(3+i)*n+(3+j)]-=2*tcSkew(omegaE)[i*3+j]*dt;const gravGrad=(-MU/(d*d*d))*((i===j?1:0)-3*r[i]*r[j]/(d*d));const centrifGrad= (i===j&&i<2?OM*OM:0);G[(3+i)*n+j]+=(gravGrad+centrifGrad)*dt}}G[15*n+16]=dt;
 const sf=tcSkew(f),sw=tcSkew(w);for(let i=0;i<3;i++)for(let j=0;j<3;j++){let v=0;for(let k=0;k<3;k++)v+=C[i*3+k]*sf[k*3+j];G[(3+i)*n+(6+j)]-=v*dt;G[(3+i)*n+(9+j)]-=C[i*3+j]*dt;G[(6+i)*n+(6+j)]-=sw[i*3+j]*dt}for(let i=0;i<3;i++)G[(6+i)*n+12+i]-=dt;
 const P=mm(mm(G,T.P,n,n,n),tr(G,n,n),n,n,n),aa=(c.accNoise*G0/1000)**2*c.qScale,gg=(c.gyroARW*RAD/60)**2*c.qScale,ba=(c.accRW*G0/1000/60)**2*c.qScale,bg=(c.gyroRW*RAD/3600/60)**2*c.qScale;
 for(let i=0;i<3;i++){P[i*n+i]+=aa*dt**3/3;P[i*n+3+i]+=aa*dt*dt/2;P[(3+i)*n+i]+=aa*dt*dt/2;P[(3+i)*n+3+i]+=aa*dt;P[(6+i)*n+6+i]+=gg*dt;P[(9+i)*n+9+i]+=ba*dt;P[(12+i)*n+12+i]+=bg*dt}
 P[15*n+15]+=c.clockRW**2*dt+c.driftRW**2*dt**3/3;P[15*n+16]+=c.driftRW**2*dt*dt/2;P[16*n+15]+=c.driftRW**2*dt*dt/2;P[16*n+16]+=c.driftRW**2*dt;P[17*n+17]+=c.isbRW**2*dt;P[18*n+18]+=c.isbRW**2*dt;
 for(let i=0;i<n;i++)for(let j=0;j<i;j++)P[i*n+j]=P[j*n+i]=.5*(P[i*n+j]+P[j*n+i]);T.P=P;
}
function tcInject(T,dx){const e=T.est;e.p=plus(e.p,[dx[0],dx[1],dx[2]]);e.v=plus(e.v,[dx[3],dx[4],dx[5]]);e.q=qnormalize(qm(e.q,qexp([dx[6],dx[7],dx[8]])));e.ba=plus(e.ba,[dx[9],dx[10],dx[11]]);e.bg=plus(e.bg,[dx[12],dx[13],dx[14]]);e.cb+=dx[15];e.cd+=dx[16];e.isbE+=dx[17];e.isbC+=dx[18];
 // Reset covariance after right-multiplicative small-angle attitude injection.
 const d=[dx[6],dx[7],dx[8]];for(let i=0;i<3;i++)for(let j=0;j<3;j++){const gij=(i===j?1:0)-.5*tcSkew(d)[i*3+j];if(gij!==(i===j?1:0)){/* update below via reset matrix */}};
 const J=eye(NT),sk=tcSkew(d);for(let i=0;i<3;i++)for(let j=0;j<3;j++)J[(6+i)*NT+(6+j)]-=.5*sk[i*3+j];
 // Use low-rank correction to avoid dense 17x17 multiplication for small-angle reset.
 if(tcNorm(d)>1e-11){const P=T.P,cor=new Float64Array(P.length);for(let i=0;i<NT;i++)for(let j=0;j<NT;j++){let v=P[i*NT+j];if(i>=6&&i<9)for(let k=0;k<3;k++)v+=(J[i*NT+6+k]-(i===6+k?1:0))*P[(6+k)*NT+j];if(j>=6&&j<9)for(let k=0;k<3;k++)v+=P[i*NT+6+k]*(J[j*NT+6+k]-(j===6+k?1:0));cor[i*NT+j]=v}T.P=cor}
}
function tcScalarUpdate(T,y,H,varM,gate,c,kind){const n=NT,P=T.P,PH=new Float64Array(n);for(let i=0;i<n;i++){let v=0;for(let j=0;j<n;j++)v+=P[i*n+j]*H[j];PH[i]=v}let S=varM*c.rScale;for(let i=0;i<n;i++)S+=H[i]*PH[i];if(!Number.isFinite(S)||S<=1e-16)return {ok:false,nis:NaN};const nis=y*y/S;
 if(c.tcGateEnabled&&nis>gate)return {ok:false,nis};const dx=new Float64Array(n);for(let i=0;i<n;i++)dx[i]=PH[i]/S*y;
 // Scalar Joseph update P+ = P - (P H') (P H')'/S (algebraically identical for scalar R).
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){const v=P[i*n+j]-PH[i]*PH[j]/S;P[i*n+j]=P[j*n+i]=v}for(let i=0;i<n;i++)P[i*n+i]=Math.max(1e-16,P[i*n+i]);tcInject(T,dx);return {ok:true,nis};
}
function tcStep(S,accEN,gyroEN,dt,next,mid){const T=S.tc,c=S.c,site=T.site;
 const now=tcToECEF(site,mid.p),v=tcVectorECEF(site,mid.v),a=tcVectorECEF(site,mid.a),q=tcQTruth(site,mid.q),g=tcGrav(now),centr=tcCentrifugal(now),cor=scale(cross(omegaE,v),2);
 const fECEF=rot(qc(q),plus(sub(a,g),plus(cor,centr))),fENU=rot(qc(mid.q),plus(mid.a,[0,0,c.gravity]));
 // Same stochastic IMU errors as legacy filter, plus ECEF-specific deterministic compensation.
 const direct=c.imuSource==='importEcef';const acc=direct?accEN:plus(accEN,scale(sub(fECEF,fENU),1+c.accScale*1e-6)),gyro=direct?gyroEN:plus(gyroEN,scale(rot(qc(q),omegaE),1+c.gyroScale*1e-6));
 // Propagate IMU at full rate, covariance with aggregated update intervals (<=20 Hz).
 const est=T.est;tcMechanize(est,acc,gyro,dt);T.dtAccum+=dt;T.lastAcc=acc;T.lastGyro=gyro;
 if(T.dtAccum>=1/Math.min(20,c.imuHz)-1e-8){tcJacCov(T,acc,gyro,T.dtAccum,c);T.dtAccum=0}
 T.truth={p:tcToECEF(site,next.p),v:tcVectorECEF(site,next.v),q:tcQTruth(site,next.q)};
 T.cdTruth+=c.driftRW*Math.sqrt(dt)*S.rng.gauss();T.cbTruth+=T.cdTruth*dt+c.clockRW*Math.sqrt(dt)*S.rng.gauss();T.est.cb+=T.est.cd*dt;
}
const tcSats=(c)=>{
 const imported=runInputs.get(c)?.ephemerides??extEphem;
 if(c.ephemSource==='import'&&imported)return imported.sats;
 const out=[],types=[{p:'G',sys:'GPS',num:c.satCount,planes:6,inc:c.satInclination*RAD,alt:20200000,shift:0},
 {p:'E',sys:'GAL',num:c.galCount,planes:3,inc:56*RAD,alt:23222000,shift:.37},
 {p:'C',sys:'BDS',num:c.bdsCount,planes:3,inc:55*RAD,alt:21528000,shift:.64}];
 for(const typ of types){const n=Math.max(0,Math.floor(typ.num));for(let i=0;i<n;i++){
 const plane=i%typ.planes,slot=Math.floor(i/typ.planes),slots=Math.ceil((n-plane)/typ.planes);
 out.push({id:typ.p+String(i+1).padStart(2,'0'),sys:typ.sys,index:i,raan:2*Math.PI*plane/typ.planes+typ.shift,u0:2*Math.PI*(slot/Math.max(1,slots)+.17*(plane%2)),inc:typ.inc,alt:typ.alt});}}
 return out;
};
function tcSatEcef(s,t,c){
 if(s.records)return interpolateEphem(s.records,t);
 const inc=s.inc,rad=WGS_A+s.alt,n=Math.sqrt(MU/rad**3),u=s.u0+n*(t+c.satEpoch),rr=s.raan;
 const cu=Math.cos(u),su=Math.sin(u),cr=Math.cos(rr),sr=Math.sin(rr),ci=Math.cos(inc),si=Math.sin(inc);
 const inert=[rad*(cr*cu-sr*su*ci),rad*(sr*cu+cr*su*ci),rad*su*si],a=-(t+c.satEpoch)*OM,ca=Math.cos(a),sa=Math.sin(a);
 return [ca*inert[0]-sa*inert[1],sa*inert[0]+ca*inert[1],inert[2]];
}
function tcCorrectedSat(s,t,rx,c){let tau=.072,xy;for(let k=0;k<3;k++){const sp=tcSatEcef(s,t-tau,c),ang=c.applySag?OM*tau:0,ca=Math.cos(ang),sa=Math.sin(ang);xy=[ca*sp[0]-sa*sp[1],sa*sp[0]+ca*sp[1],sp[2]];tau=tcNorm(sub(xy,rx))/C_LIGHT}return xy}
function tcGeometry(s,t,rx,c){const p=tcCorrectedSat(s,t,rx,c),delta=sub(rx,p),rho=tcNorm(delta),u=scale(delta,1/rho);const eps=.15,pA=tcCorrectedSat(s,t+eps,rx,c),pB=tcCorrectedSat(s,t-eps,rx,c),vs=scale(sub(pA,pB),1/(2*eps));return {p,rho,u,vs}}
function tcAzEl(site,rx,p){const d=scale(sub(p,rx),1/tcNorm(sub(p,rx))),e=dot(d,site.E),n=dot(d,site.N),u=dot(d,site.U);return {az:(Math.atan2(e,n)*DEG+360)%360,el:Math.asin(Math.max(-1,Math.min(1,u)))*DEG}}
function tcBlocked(az,c){if(c.azBlockWidth<=0)return false;let d=((az-c.azBlock+540)%360)-180;return Math.abs(d)<c.azBlockWidth/2}
function tcAtmo(el,c){if(!c.modelAtmosphere)return {delay:0};const s=Math.max(.16,Math.sin(Math.max(4,el)*RAD));return {delay:(c.ionoZenith+c.tropoZenith)/s}}
function tcSatClock(s,t,c){return c.satClockAmp*Math.sin((t+c.satEpoch)*.00024+s.index*1.618)}
function tcDoppler(g,vel,estDrift){return dot(g.u,sub(vel,g.vs))+estDrift}
function tcDopGeom(s,t,rx,v,c){const eps=.12;return (tcGeometry(s,t+eps,plus(rx,scale(v,eps)),c).rho-tcGeometry(s,t-eps,sub(rx,scale(v,eps)),c).rho)/(2*eps)}
function tcDopModel(s,t,rx,v,c){return tcDopGeom(s,t,rx,v,c)}
function tcDops(list,site){if(list.length<4)return {pdop:NaN,hdop:NaN,vdop:NaN,gdop:NaN};const G=new Float64Array(16);for(const x of list){const h=[x.g.u[0],x.g.u[1],x.g.u[2],1];for(let i=0;i<4;i++)for(let j=0;j<4;j++)G[i*4+j]+=h[i]*h[j]}const Q=inverse(G,4);if(!Q)return {pdop:NaN,hdop:NaN,vdop:NaN,gdop:NaN};const v3=xx=>{let v=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)v+=xx[i]*Q[i*4+j]*xx[j];return Math.max(0,v)};const ee=v3(site.E),nn=v3(site.N),uu=v3(site.U);return {pdop:Math.sqrt(ee+nn+uu),hdop:Math.sqrt(ee+nn),vdop:Math.sqrt(uu),gdop:Math.sqrt(Math.max(0,Q[0]+Q[5]+Q[10]+Q[15]))}}
function tcGnssEpoch(S){if(!S.c.gnssFusion)return;const T=S.tc,c=S.c,physicalModel={...c,applySag:true},t=S.t,site=T.site,sel=[],channels=[];
 for(const sat of tcSats(c)){
  if(sat.records && (t<sat.records[0].t+.25||t>sat.records[sat.records.length-1].t-.25))continue;
   const g=tcGeometry(sat,t,T.truth.p,physicalModel),azel=tcAzEl(site,T.truth.p,g.p),masked=azel.el<c.elevMask,blocked=tcBlocked(azel.az,c);channels.push({id:sat.id,az:azel.az,el:azel.el,visible:!masked&&!blocked,used:false,blocked:blocked&&!masked,excluded:(T.exclusions[sat.id]||0)>t,sat});if(!masked&&!blocked)sel.push({sat,g,...azel})
 }
 sel.sort((a,b)=>b.el-a.el);const use=sel.filter(v=>!(T.exclusions[v.sat.id]>t)).slice(0,Math.max(1,Math.floor(c.maxChannels)));const ids=new Set(use.map(x=>x.sat.id));for(const ch of channels)ch.used=ids.has(ch.id);T.channels=channels;T.visible=sel.length;T.used=use.length;
 const dops=tcDops(use,site);Object.assign(T,dops);
 const nisArr=[],prRes=[],logged=[];
 for(const item of use){const {sat,g,el}=item,ge=tcGeometry(sat,t,T.est.p,c),truthClock=tcSatClock(sat,t,c),atmo=tcAtmo(el,c).delay;
  // Common clock and satellite errors enter every code measurement; satellite clock term is corrected before update.
  const isbTruth=sat.sys==='GAL'?T.isbETruth:sat.sys==='BDS'?T.isbCTruth:0;
   const isbPred=sat.sys==='GAL'?T.est.isbE:sat.sys==='BDS'?T.est.isbC:0;
   let obs=g.rho+T.cbTruth+isbTruth-truthClock+atmo+c.codeNoise/Math.max(.25,Math.sin(el*RAD))*S.rng.gauss();
  if(S.spoofActive){const fakeRx=tcToECEF(site,plus(S.truth.p,[(t-c.spoofAt)*c.spoofRate,.25*(t-c.spoofAt)*c.spoofRate,0]));obs+=tcGeometry(sat,t,fakeRx,physicalModel).rho-g.rho}
  if(c.multipathAmp>0)obs+=c.multipathAmp*Math.sin(.07*t+.7*sat.index)/Math.max(.4,Math.sin(el*RAD));
  if(S.rng.uniform()<c.outlierPct/100)obs+=c.outlierAmp*S.rng.gauss();
  // Correct common model terms, leaving a configurable fraction of atmosphere unmodelled.
  obs+=truthClock-atmo*(1-c.atmoMismatch/100);const pred=ge.rho+T.est.cb+isbPred;const y=obs-pred;
  const sig=c.codeNoise/Math.max(.25,Math.sin(el*RAD)),H=new Float64Array(NT);for(let i=0;i<3;i++)H[i]=ge.u[i];H[15]=1;if(sat.sys==='GAL')H[17]=1;if(sat.sys==='BDS')H[18]=1;
   const result=tcScalarUpdate(T,y,H,sig*sig,c.channelGate,c,'code');T.pseudo++;if(result.ok)T.accepted++;else T.rejected++;if(Number.isFinite(result.nis))nisArr.push(result.nis);prRes.push(y);logged.push({t,id:sat.id,sys:sat.sys,type:'code',az:item.az,el,raw:obs-truthClock+atmo*(1-c.atmoMismatch/100),corrected:obs,pred,innovation:y,sigma:sig,nis:result.nis,accepted:result.ok});
   if(result.ok)T.badSeq[sat.id]=0;else {T.badSeq[sat.id]=(T.badSeq[sat.id]||0)+1;
    if(c.fdeEnabled&&T.badSeq[sat.id]>=c.fdeRejectLimit){T.exclusions[sat.id]=t+c.fdeHold;T.badSeq[sat.id]=0;addEvent(S,sat.id+' excluded after consecutive code rejections');}}
  if(c.dopplerFusion){const gt=tcDopModel(sat,t,T.truth.p,T.truth.v,physicalModel),gm=tcDopModel(sat,t,T.est.p,T.est.v,c);
   const measuredRate=gt+T.cdTruth+c.dopplerNoise*S.rng.gauss()+(S.spoofActive?c.spoofRate*dot(ge.u,site.E):0),predictedRate=gm+T.est.cd,yRate=measuredRate-predictedRate;
   const HD=new Float64Array(NT);for(let k=0;k<3;k++)HD[3+k]=ge.u[k];HD[16]=1;
   const upd=tcScalarUpdate(T,yRate,HD,c.dopplerNoise**2,c.channelGate,c,'doppler');T.doppler++;if(upd.ok)T.accepted++;else T.rejected++;if(Number.isFinite(upd.nis))nisArr.push(upd.nis);logged.push({t,id:sat.id,sys:sat.sys,type:'doppler',az:item.az,el,raw:measuredRate,pred:predictedRate,corrected:measuredRate,innovation:yRate,sigma:c.dopplerNoise,nis:upd.nis,accepted:upd.ok});
  }
 }
 if(S.captureRaw)T.satLog.push(...logged);T.lastGnssTime=t;tcUpdateIntegrity(S);
 T.nis=nisArr.length?nisArr.reduce((a,b)=>a+b,0)/nisArr.length:NaN;T.prRms=prRes.length?Math.sqrt(prRes.reduce((a,b)=>a+b*b,0)/prRes.length):NaN;
 if(T.used<4&&T.used>0&&T.lastScarce!==true)addEvent(S,'Only '+T.used+' GNSS satellite(s) — tightly coupled filter can still use code observables');T.lastScarce=T.used>0&&T.used<4;
}
function tcBaro(S,z){const T=S.tc,c=S.c,H=new Float64Array(NT),e=T.site.U;for(let i=0;i<3;i++)H[i]=e[i];const pred=dot(sub(T.est.p,T.site.origin),e);return tcScalarUpdate(T,z-pred,H,c.baroSigma*c.baroSigma,c.baroGate,c,'baro')}
function tcMag(S,z){const T=S.tc,c=S.c,qENU=qnormalize(qm(qc(T.site.qENU),T.est.q)),pred=yawQ(qENU),H=new Float64Array(NT),eps=1e-5;
 for(let i=0;i<3;i++){const q2=qnormalize(qm(qENU,qexp([i===0?eps:0,i===1?eps:0,i===2?eps:0])));H[6+i]=wrapPi(yawQ(q2)-pred)/eps}return tcScalarUpdate(T,wrapPi(z-pred),H,(c.magSigma*RAD)**2,c.magGate,c,'heading')}
function tcZupt(S){const T=S.tc,c=S.c;for(let i=0;i<3;i++){const H=new Float64Array(NT);H[3+i]=1;tcScalarUpdate(T,-T.est.v[i],H,c.zuptSigma**2,c.zuptGate,c,'zupt')}}
function tcReadout(S){const T=S.tc,pe=tcNorm(sub(T.truth.p,T.est.p)),ve=tcNorm(sub(T.truth.v,T.est.v)),enu=tcFromECEF(T.site,T.est.p),vENU=tcFromVelocity(T.site,T.est.v);const att=tcNorm(qlog(qnormalize(qm(qc(T.est.q),T.truth.q))))*DEG;
 return {p:enu,v:vENU,pe,ve,att,sig:Math.sqrt(Math.max(0,T.P[0]+T.P[NT+1]+T.P[NT*2+2])),clockBias:T.est.cb,clockDrift:T.est.cd,clockError:T.est.cb-T.cbTruth,sats:T.used,visible:T.visible,hdop:T.hdop,vdop:T.vdop,pdop:T.pdop,gdop:T.gdop,nis:T.nis,prRms:T.prRms,accepted:T.accepted,rejected:T.rejected}}
function tcSkyDraw(){const canvas=$('skyplot');if(!canvas||!sim?.tc)return;const W=canvas.clientWidth||350,H=canvas.clientHeight||290,D=window.devicePixelRatio||1;canvas.width=W*D;canvas.height=H*D;const ctx=canvas.getContext('2d');ctx.setTransform(D,0,0,D,0,0);ctx.clearRect(0,0,W,H);const cx=W*.5,cy=H*.51,R=Math.max(30,Math.min(W*.43,H*.44));const ink=getComputedStyle(document.documentElement).getPropertyValue('--text').trim()||'#1f2937',muted=getComputedStyle(document.documentElement).getPropertyValue('--muted').trim()||'#889399';ctx.font='11px system-ui, sans-serif';ctx.strokeStyle='rgba(110,125,139,.3)';ctx.lineWidth=1;
 for(const el of [0,30,60,90]){ctx.beginPath();ctx.arc(cx,cy,R*(90-el)/90,0,Math.PI*2);ctx.stroke()}for(let i=0;i<12;i++){const theta=i*Math.PI/6;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+R*Math.sin(theta),cy-R*Math.cos(theta));ctx.stroke()}ctx.fillStyle=muted;ctx.textAlign='center';for(const [k,a] of [['N',0],['E',90],['S',180],['W',270]]){ctx.fillText(k,cx+(R+15)*Math.sin(a*RAD),cy-(R+10)*Math.cos(a*RAD)+3)}
 for(const sat of sim.tc.channels){if(sat.el<0)continue;const r=R*(90-sat.el)/90,a=sat.az*RAD,x=cx+r*Math.sin(a),y=cy-r*Math.cos(a);ctx.beginPath();ctx.arc(x,y,sat.used?5:4,0,2*Math.PI);ctx.fillStyle=sat.used?'#386a92':sat.excluded?'#c08a41':sat.blocked?'#b66b5b':sat.visible?'#8e9ca8':'#c3c8ce';ctx.fill();ctx.textAlign='left';ctx.fillStyle=ink;ctx.font='10px system-ui, sans-serif';ctx.fillText(sat.id,x+7,y-6)}
}
function tcRender(){if(!sim?.tc)return;const T=sim.tc,a=tcReadout(sim);$('tcSatCount').textContent=T.used+' / '+T.visible;$('tcDops').textContent=[a.hdop,a.vdop,a.pdop].map(v=>fmt(v,2)).join(' / ');$('tcClock').textContent=fmt(a.clockBias,2)+' m / '+fmt(a.clockDrift,3)+' m/s';$('tcClockTruth').textContent=fmt(T.cbTruth,2)+' m';$('tcMeas').textContent=T.accepted+' / '+T.rejected;$('tcInnovation').textContent=fmt(T.prRms,2)+' m';$('tcModeBadge').textContent=c.navArchitecture==='tight'?'19-state ECEF TC-EKF':'15-state ENU LC-EKF';$('tcModeInfo').textContent=c.navArchitecture==='tight'?'Sky view uses geometric satellite visibility. The active filter processes code pseudoranges and Doppler.':'Sky view still shows a parallel tightly-coupled ECEF estimator for comparison.';
 const themeNow=document.documentElement.dataset.theme||'light',wide=$('skyplot')?.clientWidth||0;if(T._lastSatView===T.pseudo&&T._lastSkyWidth===wide&&T._lastSkyTheme===themeNow)return;T._lastSatView=T.pseudo;T._lastSkyWidth=wide;T._lastSkyTheme=themeNow;const tab=$('tcSatTable');if(tab){tab.innerHTML='';for(const ch of T.channels.filter(z=>z.el>c.elevMask-8).sort((a,b)=>b.el-a.el).slice(0,24)){const trEl=document.createElement('tr');for(const val of [ch.id,ch.az.toFixed(0)+'°',ch.el.toFixed(0)+'°',ch.excluded?'Excluded':ch.used?'Tracked':ch.blocked?'Blocked':ch.visible?'Not selected':'Below mask']){const td=document.createElement('td');td.textContent=val;trEl.appendChild(td)}tab.appendChild(trEl)}}tcSkyDraw();
}
function tcPosNEES(T){const p=T.P,E=sub(T.est.p,T.truth.p),P3=new Float64Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)P3[i*3+j]=p[i*NT+j];const I=inverse(P3,3);if(!I)return NaN;let v=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)v+=E[i]*I[i*3+j]*E[j];return v}
function tcModelSelfTest(){const site=tcSite({siteLat:30.2,siteLon:-4,siteHeight:123});const xyz=tcToECEF(site,[120,-70,3]);const err=tcNorm(sub(tcFromECEF(site,xyz),[120,-70,3]));if(err>2e-8)throw Error('ECEF/ENU round-trip failed');const dir=rot(site.qENU,[1,0,0]);if(tcNorm(sub(dir,site.E))>2e-12)throw Error('Quaternion ECEF frame mapping failed');const pos=tcGeo(45,0,0),T={p:pos,v:[0,0,0],q:site.qENU,ba:[0,0,0],bg:[0,0,0]},force=rot(qc(T.q),scale(sub(tcCentrifugal(pos),tcGrav(pos)),1));const s={...T,p:T.p.slice(),v:T.v.slice(),q:T.q.slice()};tcMechanize(s,force,rot(qc(T.q),omegaE),.02);if(tcNorm(sub(s.p,pos))>1e-8||tcNorm(s.v)>1e-8)throw Error('Stationary ECEF mechanization failed');const c0={...getConfig(),clockBias0:0,clockDrift0:0,satCount:24};const sa=tcSats(c0)[0],rx=pos,t=1234;const ga=tcGeometry(sa,t,rx,c0),d=1,fd=(tcGeometry(sa,t,plus(rx,[d,0,0]),c0).rho-tcGeometry(sa,t,sub(rx,[d,0,0]),c0).rho)/(2*d);if(Math.abs(fd-ga.u[0])>2e-4)throw Error('Pseudorange Jacobian finite-difference failed');return `ECEF round-trip ${err.toExponential(1)} m; stationary mechanization & range Jacobian PASS`}

function tcCovProj(T,a,b){let v=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++)v+=a[i]*T.P[i*NT+j]*b[j];return v}

numbKeys.push(...tcNumberKeys);boolKeys.push(...tcBoolKeys);

$('tcExportObs').addEventListener('click',()=>{if(!sim?.tc?.satLog.length){setMessage('applyStatus','No satellite observations yet — run the simulation.');return}const rows=['time_s,sv,measurement,elevation_deg,prefit_innovation,nis,accepted'];for(const a of sim.tc.satLog)rows.push([a.t,a.id,a.type,a.el,a.innovation,a.nis,a.accepted?1:0].join(','));download('navlab_satellite_observations_v3.csv',rows.join('\n'),'text/csv')});
window.NavLab={selectScenario,saveBaseline:()=>$('saveBaseline').click(),getConfig,reset:restart,advance:sec=>{running=false;simulateSteps(sim,sec);record(sim);render();return summary(sim)},summary:()=>summary(sim),getState:()=>sim,getSatelliteState:()=>sim.tc,tcModelSelfTest,runToEnd:()=>{running=false;finishRun(sim);render();return summary(sim)},selfTest,truthMotion,mechanize};

// V4 import datasets. All processing is local to this browser; these objects are not persisted.
let extEphem=null,extImu=null;
const v4NumKeys=['galCount','bdsCount','galBias0','bdsBias0','isbPrior','isbRW','integrityK','hAlarmLimit','vAlarmLimit','integrityPdop','fdeRejectLimit','fdeHold'];
const v4BoolKeys=['integrityEnabled','fdeEnabled'];
numbKeys.push(...v4NumKeys);boolKeys.push(...v4BoolKeys);
const oldGetConfig=getConfig;
getConfig=function(){const out=oldGetConfig();out.ephemSource=$('ephemSource').value;out.imuSource=$('imuSource').value;return out;};
const oldSetConfig=setConfig;
setConfig=function(val){oldSetConfig(val);if(['synthetic','import'].includes(val.ephemSource))$('ephemSource').value=val.ephemSource;if(['synthetic','importLocal','importEcef'].includes(val.imuSource))$('imuSource').value=val.imuSource;};

function csvRows(text){const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(r=>r.trim()).filter(r=>r&&!r.startsWith('#'));
 if(rows.length<3)throw Error('CSV needs a header and at least two data rows');
 const header=rows[0].split(',').map(s=>s.trim().toLowerCase());
 if(new Set(header).size!==header.length)throw Error('CSV has duplicate headers');
 const records=[];for(let i=1;i<rows.length;i++){const fields=rows[i].split(',').map(x=>x.trim());if(fields.length!==header.length)throw Error('CSV line '+(i+1)+': expected '+header.length+' columns');
  const record={};for(let j=0;j<header.length;j++)record[header[j]]=fields[j];records.push(record)}return {header,records};
}
function parseEphem(text){const {header,records}=csvRows(text),needed=['time_s','sv','x_m','y_m','z_m'];
 for(const id of needed)if(!header.includes(id))throw Error('Missing ephemeris column '+id);
 const allVel=['vx_mps','vy_mps','vz_mps'].every(v=>header.includes(v));
 if(records.length>90000)throw Error('Ephemeris input exceeds 90,000 records');
 const bySV=new Map();for(const [idx,r] of records.entries()){
  const id=r.sv.toUpperCase();if(!/^[GEC][0-9]{1,3}$/.test(id))throw Error('Satellite IDs must resemble G01, E11 or C21 (row '+(idx+2)+')');
  const t=Number(r.time_s),p=[r.x_m,r.y_m,r.z_m].map(Number),v=allVel?[r.vx_mps,r.vy_mps,r.vz_mps].map(Number):null;
  if(!Number.isFinite(t)||t<0||p.some(x=>!Number.isFinite(x))||(v&&v.some(x=>!Number.isFinite(x))))throw Error('Invalid numeric ephemeris values at row '+(idx+2));
  if(norm(p)<20000000||norm(p)>60000000)throw Error('Satellite state outside plausible MEO/GNSS orbit radius at row '+(idx+2));
  if(!bySV.has(id))bySV.set(id,[]);bySV.get(id).push({t,p,v});
 }
 const sats=[];for(const [id,a] of bySV){a.sort((x,y)=>x.t-y.t);if(a.length<2)throw Error(id+' requires at least two epochs');
  for(let i=1;i<a.length;i++)if(a[i].t<=a[i-1].t)throw Error(id+' has repeated epochs');
  if(!allVel)for(let i=0;i<a.length;i++){const i0=Math.max(0,i-1),i1=Math.min(a.length-1,i+1),dt=a[i1].t-a[i0].t;a[i].v=scale(sub(a[i1].p,a[i0].p),1/dt)}
  sats.push({id,sys:id[0]==='G'?'GPS':id[0]==='E'?'GAL':'BDS',index:Number(id.slice(1)),records:a});
 }
 if(sats.length>100)throw Error('Max 100 satellites supported');
 return {sats,count:records.length,svCount:sats.length,hasVelocity:allVel,minTime:Math.min(...sats.map(s=>s.records[0].t)),maxTime:Math.max(...sats.map(s=>s.records.at(-1).t)),filename:''};
}
function interpolateEphem(a,t){if(t<=a[0].t)return a[0].p.slice();if(t>=a.at(-1).t)return a.at(-1).p.slice();
 let low=0,high=a.length-1;while(high-low>1){const k=(low+high)>>1;if(a[k].t>t)high=k;else low=k}
 const x=a[low],y=a[high],dt=y.t-x.t,s=(t-x.t)/dt,s2=s*s,s3=s2*s;
 const h00=2*s3-3*s2+1,h10=s3-2*s2+s,h01=-2*s3+3*s2,h11=s3-s2;
 return [0,1,2].map(i=>h00*x.p[i]+h10*dt*x.v[i]+h01*y.p[i]+h11*dt*y.v[i]);
}
function parseIMU(text){const {header,records}=csvRows(text),names=['time_s','ax_mps2','ay_mps2','az_mps2','gx_rps','gy_rps','gz_rps'];
 for(const n of names)if(!header.includes(n))throw Error('Missing IMU column '+n);
 if(records.length>150000)throw Error('IMU file exceeds 150,000 rows');
 const rows=records.map((r,i)=>{const values=names.map(n=>Number(r[n]));if(values.some(x=>!Number.isFinite(x)))throw Error('Invalid IMU value at CSV line '+(i+2));return {t:values[0],acc:values.slice(1,4),gyro:values.slice(4,7)}});
 if(rows[0].t<0)throw Error('First IMU time cannot be negative');
 for(let i=1;i<rows.length;i++)if(rows[i].t<=rows[i-1].t)throw Error('IMU timestamps must be strictly increasing');
 return {rows,filename:'',minTime:rows[0].t,maxTime:rows.at(-1).t};
}
function interpolateIMU(rows,t){if(t<=rows[0].t)return rows[0];if(t>=rows.at(-1).t)return rows.at(-1);
 let low=0,high=rows.length-1;while(high-low>1){const m=(low+high)>>1;if(rows[m].t>t)high=m;else low=m}
 const a=rows[low],b=rows[high],f=(t-a.t)/(b.t-a.t);return {acc:a.acc.map((v,i)=>v*(1-f)+b.acc[i]*f),gyro:a.gyro.map((v,i)=>v*(1-f)+b.gyro[i]*f)};
}

function tcUpdateIntegrity(S,persist=true){const T=S.tc,c=S.c,site=T.site,P=T.P;
 const ee=tcCovProj(T,site.E,site.E),nn=tcCovProj(T,site.N,site.N),en=tcCovProj(T,site.E,site.N),uu=tcCovProj(T,site.U,site.U);
 const principal=.5*(ee+nn+Math.sqrt(Math.max(0,(ee-nn)**2+4*en**2))),hpl=c.integrityK*Math.sqrt(Math.max(0,principal)),vpl=c.integrityK*Math.sqrt(Math.max(0,uu));
 const excluded=Object.values(T.exclusions).filter(v=>v>S.t).length;const active=T.used>=4&&(S.t-(T.lastGnssTime??-Infinity))<=Math.max(2,2.5/c.gnssHz);
 let status='DISABLED';if(c.integrityEnabled){
  if(!c.gnssFusion||!active)status='UNAVAILABLE';
  else if(hpl>c.hAlarmLimit||vpl>c.vAlarmLimit||!Number.isFinite(T.pdop)||T.pdop>c.integrityPdop)status='ALARM';
  else if(excluded>0||T.rejected>0&&T.nis>4.5)status='DEGRADED';
  else status='NOMINAL';
 }
 T.integrity={status,hpl,vpl,excluded};
 if(persist&&S.captureRaw){const d=tcFromECEF(site,sub(T.est.p,T.truth.p));T.integrityLog.push({t:S.t,status,hpl,vpl,hal:c.hAlarmLimit,val:c.vAlarmLimit,pdop:T.pdop,used:T.used,visible:T.visible,excluded,actualHorizontal:Math.hypot(d[0],d[1]),actualVertical:Math.abs(d[2]),meanNis:T.nis,accepted:T.accepted,rejected:T.rejected});}
 return T.integrity;
}
// Call integrity checks when an epoch arrives; update on GNSS loss as well.
const v4OriginalRecord=record;
record=function(S){if(S.tc)tcUpdateIntegrity(S,false);v4OriginalRecord(S);};
// Retain original preview and add complete integrity details.
const v4OriginalTcRender=tcRender;
tcRender=function(){v4OriginalTcRender();if(!sim?.tc)return;
 const T=sim.tc,integ=tcUpdateIntegrity(sim,false),banner=$('integrityBanner');banner.className='integrity-banner '+(integ.status==='NOMINAL'?'ok':integ.status==='DEGRADED'?'degraded':integ.status==='ALARM'?'alarm':'');
 $('integrityState').textContent=integ.status;
 $('hplMetric').textContent=fmt(integ.hpl,1)+' / '+fmt(c.hAlarmLimit,0)+' m';$('vplMetric').textContent=fmt(integ.vpl,1)+' / '+fmt(c.vAlarmLimit,0)+' m';$('fdeMetric').textContent=String(integ.excluded);
 const systems={GPS:0,GAL:0,BDS:0};for(const ch of T.channels)if(ch.used)systems[ch.sat.sys]=(systems[ch.sat.sys]||0)+1;
 $('sysMetric').textContent=[systems.GPS,systems.GAL,systems.BDS].join(' / ');
 $('datasetStats').textContent=`${sim.hist.length} trajectory samples · ${sim.imuLog.length} IMU samples · ${T.satLog.length} GNSS observations · ${T.integrityLog.length} integrity epochs`;
};

function csvEncode(value){if(value===null||value===undefined||!Number.isFinite(value)&&typeof value==='number')return '';
 const s=String(value);return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function csvTable(columns,rows){return [columns.join(','),...rows.map(r=>r.map(csvEncode).join(','))].join('\n')+'\n';}
function telemetryText(){const cols=['time_s','truth_E_m','truth_N_m','truth_U_m','solution_E_m','solution_N_m','solution_U_m','unaided_E_m','unaided_N_m','unaided_U_m','position_error_m','unaided_error_m','velocity_error_mps','attitude_error_deg','sigma_3d_m','position_nees','mean_gnss_nis','sat_used','hdop','pdop','clock_bias_m','gal_ISB_est_m','bds_ISB_est_m','hpl_diagnostic_m','vpl_diagnostic_m','integrity_status'];
 const rows=sim.hist.map(h=>[h.t,...h.truth,...h.p,...h.u,h.pe,h.pi,h.ve,h.att,h.sig,h.nees,h.nis,h.tcSats,h.tcHDOP,h.tcPDOP,h.tcClock,h.galBias,h.bdsBias,h.hpl,h.vpl,h.integrityStatus]);return csvTable(cols,rows);}
function imuText(){const cols=['time_s','ax_mps2','ay_mps2','az_mps2','gx_rps','gy_rps','gz_rps','source'];return csvTable(cols,sim.imuLog.map(s=>[s.t,...s.acc,...s.gyro,s.source]));}
function gnssText(){const cols=['time_s','sv','constellation','measurement','azimuth_deg','elevation_deg','observed_uncorrected','observed_corrected','model_predicted','prefit_innovation','assumed_sigma','nis','accepted'];return csvTable(cols,sim.tc.satLog.map(r=>[r.t,r.id,r.sys,r.type,r.az,r.el,r.raw,r.corrected,r.pred,r.innovation,r.sigma,r.nis,r.accepted?1:0]));}
function integrityText(){const cols=['time_s','status','hpl_diagnostic_m','vpl_diagnostic_m','horizontal_alert_m','vertical_alert_m','pdop','satellites_used','satellites_visible','excluded_sv','actual_horizontal_error_m','actual_vertical_error_m','mean_nis','accepted_updates','rejected_updates'];
 return csvTable(cols,sim.tc.integrityLog.map(r=>[r.t,r.status,r.hpl,r.vpl,r.hal,r.val,r.pdop,r.used,r.visible,r.excluded,r.actualHorizontal,r.actualVertical,r.meanNis,r.accepted,r.rejected]));}
function covarianceText(){const n=NT,cols=['time_s'];for(let i=0;i<n;i++)for(let j=0;j<n;j++)cols.push('P_'+i+'_'+j);
 return csvTable(cols,sim.covLog.map(r=>[r.t,...r.P]));}
function exportMetadata(){
 const inputs=runInputs.get(sim.c), ephemerides=inputs?.ephemerides, imu=inputs?.imu;
 const config={...sim.c};
 if(inputs?.trajectory)config.customTrajectory=inputs.trajectory;
 return {app:'NavLab',version:'4.0',generatedAt:new Date().toISOString(),units:'SI except explicitly labeled degrees, milligravity or deg/hr',sampleTime_s:sim.dt,
 model:'ECEF 19-state tight ESKF; parallel ENU 15-state comparison',modelLimitations:['Truth motion is prescribed and not a vehicle dynamics simulation','Imported ephemerides are ECEF state samples interpolated by cubic Hermite; native RINEX NAV and SP3 are not parsed','GPS/Galileo/BeiDou synthetic satellites are approximate circular MEO constellations; BeiDou GEO and IGSO are not included','GNSS atmospheric and satellite clock physics are simplified; carrier phase is not simulated','Integrity bounds are covariance-scaled heuristics, NOT validated RAIM/ARAIM or certified protection levels','Imported IMU data is assumed body-axis aligned, with units and time conventions as selected','Tightly coupled and loose filter comparison assumes a particular local-frame sensor convention','Monte Carlo uses fixed seeds and synthetic noise; results require external validation'],config,runSummary:summary(sim),sampleCounts:{trajectory:sim.hist.length,imu:sim.imuLog.length,gnss:sim.tc.satLog.length,integrity:sim.tc.integrityLog.length,covariance:sim.covLog.length},imports:{ephem:ephemerides?{filename:ephemerides.filename,records:ephemerides.count,satellites:ephemerides.svCount,range:[ephemerides.minTime,ephemerides.maxTime]}:null,imu:imu?{filename:imu.filename,records:imu.rows.length,range:[imu.minTime,imu.maxTime]}:null}};}
function sessionJson(){return JSON.stringify({metadata:exportMetadata(),telemetry:sim.hist,imu:sim.imuLog,gnss:sim.tc.satLog,integrity:sim.tc.integrityLog,covariance:sim.covLog,events:sim.events,monteCarlo:mcData},null,2)}
function mcText(){if(!mcData.length)return 'trial,seed,rms_m,final_error_m\n';const cols=Object.keys(mcData[0]);return csvTable(cols,mcData.map(r=>cols.map(c=>r[c])));}
function completeFiles(){const out=[['README.json',JSON.stringify(exportMetadata(),null,2)],['trajectory.csv',telemetryText()],['imu_samples.csv',imuText()],['gnss_observations.csv',gnssText()],['integrity.csv',integrityText()],['filter_covariance.csv',covarianceText()],['events.csv',csvTable(['event'],sim.events.map(e=>[e]))],['monte_carlo.csv',mcText()]];
 const inputs=runInputs.get(sim.c);
 if(inputs?.ephemerides)out.push(['imported_ephemerides.csv',ephemSourceCsv(inputs.ephemerides)]);
 if(inputs?.imu)out.push(['imported_imu.csv',imuSourceCsv(inputs.imu)]);
 return out;}
function ephemSourceCsv(info){const cols=['time_s','sv','x_m','y_m','z_m','vx_mps','vy_mps','vz_mps'],rows=[];for(const s of info.sats)for(const r of s.records)rows.push([r.t,s.id,...r.p,...r.v]);return csvTable(cols,rows);}
function imuSourceCsv(info){return csvTable(['time_s','ax_mps2','ay_mps2','az_mps2','gx_rps','gy_rps','gz_rps'],info.rows.map(r=>[r.t,...r.acc,...r.gyro]));}
function crc32(a){let crc=0xffffffff;for(const ch of a){crc^=ch;for(let i=0;i<8;i++)crc=(crc>>>1)^(-(crc&1)&0xedb88320)}return (crc^0xffffffff)>>>0;}
function makeZip(files){const encoder=new TextEncoder(),chunks=[],central=[],offsets=[];let pos=0;const u16=(x)=>[x&255,(x>>>8)&255],u32=(x)=>[x&255,(x>>>8)&255,(x>>>16)&255,(x>>>24)&255];
 const append=(parts,dest)=>{const bytes=Uint8Array.from(parts);dest.push(bytes);return bytes.length};
 for(const [filename,text] of files){const name=encoder.encode(filename),data=encoder.encode(text),crc=crc32(data),offset=pos;
  pos+=append([...u32(0x04034b50),...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)],chunks);
  chunks.push(name,data);pos+=name.length+data.length;offsets.push({name,data,crc,offset});}
 const start=pos;
 for(const {name,data,crc,offset} of offsets){pos+=append([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset)],central);central.push(name);pos+=name.length;}
 const end=Uint8Array.from([...u32(0x06054b50),...u16(0),...u16(0),...u16(offsets.length),...u16(offsets.length),...u32(pos-start),...u32(start),...u16(0)]);
 return new Blob([...chunks,...central,end],{type:'application/zip'});
}
function blobDownload(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function exportAction(fn,label){try{if(!sim)throw Error('Run a simulation first');fn();setMessage('exportStatus',label+' exported','good')}catch(e){setMessage('exportStatus',e.message,'error')}}
$('exportTelemetryV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_navigation.csv',telemetryText(),'text/csv'),'Navigation data'));
$('exportIMUV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_imu.csv',imuText(),'text/csv'),'IMU data'));
$('exportGNSSV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_gnss.csv',gnssText(),'text/csv'),'GNSS observations'));
$('exportIntegrityV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_integrity.csv',integrityText(),'text/csv'),'Integrity data'));
$('exportCovV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_covariance.csv',covarianceText(),'text/csv'),'Covariance data'));
$('exportSessionV4').addEventListener('click',()=>exportAction(()=>download('navlab_v4_session.json',sessionJson(),'application/json'),'Complete session'));
$('exportFullZip').addEventListener('click',()=>exportAction(()=>blobDownload('navlab_v4_full_run.zip',makeZip(completeFiles())),'ZIP archive'));
$('exportEphemTemplate').addEventListener('click',()=>exportAction(()=>{const config=getConfig(),local={...config,ephemSource:'synthetic'},sats=tcSats(local),rows=[];
 for(let t=0;t<=Math.ceil(config.duration);t+=15)for(const sat of sats){const p=tcSatEcef(sat,t,local),d=.1,v=scale(sub(tcSatEcef(sat,t+d,local),tcSatEcef(sat,t-d,local)),1/(2*d));rows.push([t,sat.id,...p,...v])}
 download('navlab_example_ecef_ephemerides.csv',csvTable(['time_s','sv','x_m','y_m','z_m','vx_mps','vy_mps','vz_mps'],rows),'text/csv');},'Example ECEF ephemeris'));
$('exportIMUTemplate').addEventListener('click',()=>exportAction(()=>{if(!sim.imuLog.length)throw Error('Advance the simulator to record IMU data');download('navlab_imu_import_template.csv',imuText().replace(',source\n', '\n').replace(/,synthetic(?=\r?\n)/g,'').replace(/,importLocal(?=\r?\n)/g,'').replace(/,importEcef(?=\r?\n)/g,''),'text/csv')},'Sample IMU file'));
$('loadEphem').addEventListener('click',()=>$('ephemFile').click());$('loadIMU').addEventListener('click',()=>$('imuFile').click());
$('ephemFile').addEventListener('change',async()=>{const file=$('ephemFile').files[0];if(!file)return;try{extEphem=parseEphem(await file.text());extEphem.filename=file.name;$('ephemSource').value='import';$('ephemInfo').textContent=`${file.name}: ${extEphem.svCount} satellites, ${extEphem.count} state rows, ${extEphem.minTime.toFixed(1)}–${extEphem.maxTime.toFixed(1)} s`;
 setMessage('importStatus','Ephemeris loaded. Click Apply / restart to use it.','good')}
 catch(e){setMessage('importStatus','Ephemeris error: '+e.message,'error')}finally{$('ephemFile').value=''}});
$('imuFile').addEventListener('change',async()=>{const file=$('imuFile').files[0];if(!file)return;try{extImu=parseIMU(await file.text());extImu.filename=file.name;$('imuSource').value='importLocal';$('imuInfo').textContent=`${file.name}: ${extImu.rows.length} IMU samples, ${extImu.minTime.toFixed(3)}–${extImu.maxTime.toFixed(3)} s`;
 setMessage('importStatus','IMU loaded. Choose IMU convention and click Apply / restart.','good')}
 catch(e){setMessage('importStatus','IMU error: '+e.message,'error')}finally{$('imuFile').value=''}});
// Validate pending input before replacing the active run.
function validateRunInputs(cfg){
 if(cfg.ephemSource==='import'&&!extEphem)throw Error('Import ECEF ephemeris CSV before selecting imported satellites');
 if(cfg.ephemSource==='import' && !extEphem.sats.some(s=>s.records[0].t<=.25 && s.records.at(-1).t>=cfg.duration-.25))throw Error('Ephemeris data do not span this run duration');
 if(cfg.imuSource!=='synthetic'){if(!extImu)throw Error('Import IMU CSV before selecting imported measurements');
  if(extImu.minTime>1/cfg.imuHz+.0001||extImu.maxTime<cfg.duration-1/cfg.imuHz-.0001)throw Error('IMU data do not cover the run duration; adjust duration or load a longer file');}
}
// Add distinct mission scenarios without erasing original presets.
const v4OriginalScenario=selectScenario;
selectScenario=function(){const mode=$('scenarioSelect').value;
 if(mode==='multi'||mode==='integrity'){
  const changes=mode==='multi'?{navArchitecture:'tight',mission:'circle',satCount:24,galCount:24,bdsCount:18,elevMask:15,maxChannels:20,gnssFusion:true,outageLen:0,dropout:1,multipathAmp:0,spoofEnable:false,ephemSource:'synthetic',imuSource:'synthetic'}:
  {navArchitecture:'tight',mission:'figure8',satCount:24,galCount:12,bdsCount:0,elevMask:15,maxChannels:15,gnssFusion:true,outageAt:50,outageLen:0,outlierPct:20,outlierAmp:60,dropout:1,fdeEnabled:true,fdeRejectLimit:2,fdeHold:25,integrityEnabled:true,ephemSource:'synthetic',imuSource:'synthetic'};
  for(const [key,v] of Object.entries(changes)){const el=$(key);if(!el)continue;if(el.type==='checkbox')el.checked=!!v;else el.value=v;}
  restart();setMessage('applyStatus','Scenario loaded: '+$('scenarioSelect').selectedOptions[0].textContent,'good');
 }else {if(mode==='nominal'){$('galCount').value='12';$('bdsCount').value='0';}
  $('ephemSource').value='synthetic';$('imuSource').value='synthetic';v4OriginalScenario();}
};
// Original handler holds old function; add capture-phase interception for new modes.
$('applyScenario').addEventListener('click',e=>{if(['multi','integrity'].includes($('scenarioSelect').value)){e.stopImmediatePropagation();selectScenario();}},true);
const v4OriginalMC=monteCarlo;
monteCarlo=async function(){if(getConfig().imuSource!=='synthetic'){$('mcOutput').textContent='For independent Monte Carlo trials, switch to generated IMU noise. Imported IMU recordings are identical across trials.';return;}return v4OriginalMC()};
// Original events reference the prior functions; preserve them. Exports and run controls still use new state.
// Per-sample data completeness and consistency regression checks.
function v4SelfTest(){const c={...getConfig(),ephemSource:'synthetic',satCount:24,galCount:12,bdsCount:6};const sats=tcSats(c);
 if(sats.length!==42)throw Error('Multi-constellation satellite count mismatch');
 if(new Set(sats.map(s=>s.id)).size!==42)throw Error('Satellite IDs not unique');
 const s=sats.find(x=>x.sys==='GAL'),r=tcSatEcef(s,14.5,c);if(!r.every(Number.isFinite)||Math.abs(norm(r)-(WGS_A+s.alt))>1e-5)throw Error('Galileo circular orbit radius test failed');
 const raw=csvTable(['time_s','sv','x_m','y_m','z_m','vx_mps','vy_mps','vz_mps'],[...[0,10].map(t=>{const p=tcSatEcef(s,t,c),d=.005,v=scale(sub(tcSatEcef(s,t+d,c),tcSatEcef(s,t-d,c)),1/(2*d));return [t,s.id,...p,...v]})]);
 const imp=parseEphem(raw),pos=interpolateEphem(imp.sats[0].records,5),trueP=tcSatEcef(s,5,c);if(norm(sub(pos,trueP))>0.05)throw Error('ECEF ephemeris Hermite interpolation test failed');
 const imu=parseIMU('time_s,ax_mps2,ay_mps2,az_mps2,gx_rps,gy_rps,gz_rps\n0,1,2,3,0,0,0\n1,3,4,5,2,0,0');
 if(Math.abs(interpolateIMU(imu.rows,.5).acc[0]-2)>1e-10)throw Error('IMU interpolation failed');
 if(!sim?.tc?.P||sim.tc.P.length!==NT*NT)throw Error('Expanded covariance dimension mismatch');
 return 'V4 PASS · 19-state covariance, 3 constellations, Hermite ephemeris import, IMU interpolation';
}
window.NavLab={...window.NavLab,importEphemText:(txt)=>{extEphem=parseEphem(txt);return extEphem.svCount},importImuText:(txt)=>{extImu=parseIMU(txt);return extImu.rows.length},v4SelfTest,getExports:()=>({telemetry:telemetryText(),imu:imuText(),gnss:gnssText(),integrity:integrityText(),covariance:covarianceText()}),getIntegrity:()=>sim.tc.integrity,getVersion:()=>4};

restart();selfTest();requestAnimationFrame(loop);


