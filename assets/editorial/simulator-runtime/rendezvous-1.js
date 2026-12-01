
'use strict';
// --- NUMERICS, COORDINATE FRAMES AND PHYSICS ---
// Internally SI. ECI: right-handed geocentric inertial. RTN: [R(out),T(prograde),N(orbital normal)].
// Quaternion q=[w,x,y,z] is unit Hamilton body->ECI; qdot=0.5*q⊗[0,omega_body].
// All angular velocities are rad/s; port axes are body +X; target +X points toward trailing chaser.
const MU=3.986004418e14, RE=6378137, J2=1.08262668e-3, OMEGA_E=7.2921159e-5, G0=9.80665, DEG=180/Math.PI;
const V=(x=0,y=0,z=0)=>[x,y,z],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],mag=a=>Math.hypot(...a),unit=a=>mul(a,1/(mag(a)||1)),clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),limit=(a,n)=>mag(a)>n?mul(unit(a),n):a;
const qmul=(a,b)=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]],qconj=q=>[q[0],-q[1],-q[2],-q[3]],qunit=q=>{const n=Math.hypot(...q)||1;return q.map(x=>x/n)};
function rot(q,v){const xyz=q.slice(1),t=mul(cross(xyz,v),2);return add(v,add(mul(t,q[0]),cross(xyz,t)))}
function invrot(q,v){return rot(qconj(q),v)}
function quatAxis(axis,a){const h=a*.5;return [Math.cos(h),...mul(unit(axis),Math.sin(h))]}
function quatBasis(x,y,z){ // rotation matrix C_BI with body axes as inertial columns
 const m00=x[0],m01=y[0],m02=z[0],m10=x[1],m11=y[1],m12=z[1],m20=x[2],m21=y[2],m22=z[2],trace=m00+m11+m22;let q;
 if(trace>0){const s=2*Math.sqrt(trace+1);q=[.25*s,(m21-m12)/s,(m02-m20)/s,(m10-m01)/s]}
 else if(m00>m11&&m00>m22){const s=2*Math.sqrt(1+m00-m11-m22);q=[(m21-m12)/s,.25*s,(m01+m10)/s,(m02+m20)/s]}
 else if(m11>m22){const s=2*Math.sqrt(1+m11-m00-m22);q=[(m02-m20)/s,(m01+m10)/s,.25*s,(m12+m21)/s]}
 else{const s=2*Math.sqrt(1+m22-m00-m11);q=[(m10-m01)/s,(m02+m20)/s,(m12+m21)/s,.25*s]}
 return qunit(q);
}
const $=id=>document.getElementById(id),num=id=>Number($(id).value),checked=id=>$(id).checked;
const defaultForm={alt:400,inc:51.6,ecc:0,raan:0,trueAnom:0,j2:true,drag:false,density:1,physDt:.1,dryMass:420,fuel:60,thrust:8,isp:225,mib:.08,wheelTorque:.18,wheelH:12,inertia:'180,150,120',desat:true,gnss:false,radar:true,lidar:true,camera:true,noise:1,dropout:1,bias:1,idealNav:false,starTracker:true,starNoise:30,gyroNoise:.0005,gyroBias:.02,idealAttNav:false,guidanceLaw:'nonlinear',ki:.0004,posDeadband:.02,kp:.028,kv:.16,attKp:1.1,attKd:5,maxAcc:.012,failedThruster:false,attControl:true,disturb:1,targetPort:1.6,chaserPort:1.2,capRad:.18,capVel:.06,capAngle:5,approachAxis:'-T',targetSpin:0,srp:false,cr:1.4,chArea:8,targetArea:45,targetMass:9500,safety:true,kozRadius:8,coneAngle:18,retreatDist:35,reserveFuel:2,predict:true,predictHorizon:360,seed:1729,customState:false,pR:0,pT:-200,pN:0,vR:0,vT:.02,vN:0};
const waypoints=[{name:'500 m',d:500},{name:'100 m',d:100},{name:'30 m',d:30},{name:'10 m',d:10},{name:'2.5 m',d:2.5},{name:'CONTACT',d:0}];
const scenarios=[
 {name:'Far-field coelliptic rendezvous',p:[20,-800,5],v:[-.004,0,.001],stage:0,info:'Intercept the 500 m holding point before initiating the closing sequence.'},
 {name:'Proximity operations',p:[2,-155,-3],v:[0,.008,0],stage:1,info:'Acquire 100 m, then approach under relative navigation.'},
 {name:'Final approach',p:[.25,-38,.3],v:[0,.012,0],stage:2,info:'Align with the docking corridor and reduce closing velocity.'},
 {name:'Perturbed orbital flight',p:[40,-440,-15],v:[.02,-.025,.005],stage:0,info:'J₂, atmospheric drag and higher navigation noise are enabled.'},
 {name:'Sensor fault challenge',p:[.9,-26,1.2],v:[.005,.05,0],stage:3,info:'High sensor dropout and a failed positive-T RCS jet challenge the controller.'},
 {name:'R-bar radial docking',p:[-40,0,.3],v:[.008,0,0],stage:2,info:'Approach from below in the radial (−R) direction, along a rotating R-bar corridor.'},
 {name:'Inspection fly-around',p:[-30,-35,20],v:[.02,-.015,.01],stage:2,info:'Inspect the target from an offset initial geometry. Choose HOLD or BALLISTIC COAST to study relative paths.'},
 {name:'Emergency retreat',p:[.2,-5,.15],v:[0,.016,0],stage:4,info:'A tight initial proximity situation; use SAFE RETREAT to back away from the docking port.'},
 {name:'Spinning target',p:[.2,-38,.2],v:[0,.012,0],stage:2,info:'Target rotates about orbit normal. Target port position and desired chaser attitude track this spin.'},
 {name:'Eccentric orbit pursuit',p:[30,-600,10],v:[.01,0,0],stage:0,info:'Eccentric-orbit rendezvous. Nonlinear feedforward is preferable to circular-orbit CW approximation.'},
 {name:'GNSS-only navigation',p:[10,-1400,2],v:[0,.01,0],stage:0,info:'Relative GNSS measurement source with degraded precision; LiDAR, radar and optical disabled.'},
 {name:'Custom initial state',p:[0,-200,0],v:[0,.02,0],stage:1,info:'Set R/T/N position and velocity in the Initial state configuration tab.'}
];
function readConfig(){
 const c={};for(const [id,value] of Object.entries(defaultForm)){c[id]=typeof value==='boolean'?checked(id):typeof value==='number'?num(id):$(id).value}
 c.alt=clamp(c.alt,180,1200);c.inc=clamp(c.inc,0,180);c.ecc=clamp(c.ecc,0,Math.min(.12,Math.max(0,(c.alt-150)*1000/(RE+c.alt*1000))));c.raan=clamp(c.raan,-360,360);c.trueAnom=clamp(c.trueAnom,-360,360);c.targetMass=Math.max(1,c.targetMass);c.chArea=Math.max(.01,c.chArea);c.targetArea=Math.max(.01,c.targetArea);c.kozRadius=Math.max(1,c.kozRadius);c.retreatDist=Math.max(10,c.retreatDist);c.predictHorizon=clamp(c.predictHorizon,60,1800);c.coneAngle=clamp(c.coneAngle,1,85);c.seed=Math.max(1,Math.floor(c.seed)||1729);c.dryMass=Math.max(10,c.dryMass);c.fuel=Math.max(0,c.fuel);c.physDt=clamp(c.physDt,.02,.2);c.thrust=Math.max(.01,c.thrust);c.wheelH=Math.max(.1,c.wheelH);c.wheelTorque=Math.max(.001,c.wheelTorque);c.isp=Math.max(50,c.isp);c.noise=Math.max(0,c.noise);c.dropout=clamp(c.dropout,0,100);c.maxAcc=Math.max(.0001,c.maxAcc);c.capRad=Math.max(.01,c.capRad);c.capVel=Math.max(.001,c.capVel);c.inertia=c.inertia.split(/[ ,;]+/).map(Number).filter(Number.isFinite);if(c.inertia.length!==3||c.inertia.some(x=>x<=0))c.inertia=[180,150,120];return c;
}
function setFormField(id,val){const x=$(id);if(!x)return;if(x.type==='checkbox')x.checked=!!val;else x.value=val}
function frame(r,v){const er=unit(r),en=unit(cross(r,v)),et=unit(cross(en,er)),h=mag(cross(r,v)),n=h/dot(r,r);return{er,et,en,n,omega:mul(en,n),r,v}}
function rtnToEci(a,f){return add(add(mul(f.er,a[0]),mul(f.et,a[1])),mul(f.en,a[2]))}
function eciToRtn(a,f){return [dot(a,f.er),dot(a,f.et),dot(a,f.en)]}
function relativeTruth(s){const f=frame(s.tgt.r,s.tgt.v),p=eciToRtn(sub(s.ch.r,s.tgt.r),f),dv=eciToRtn(sub(s.ch.v,s.tgt.v),f),v=sub(dv,cross([0,0,f.n],p));return {f,p,v,range:mag(p),speed:mag(v)}}
function toInertial(p,v,f){const relE=rtnToEci(p,f),velE=rtnToEci(add(v,cross([0,0,f.n],p)),f);return{r:add(f.r,relE),v:add(f.v,velE)}}
function gravity(r,v,m,c,area){const rnorm=mag(r),r2=rnorm*rnorm,rr3=r2*rnorm;let a=mul(r,-MU/rr3);
 if(c.j2){const z2=r[2]*r[2]/r2,k=1.5*J2*MU*RE*RE/(rnorm**5);a=add(a,[k*r[0]*(5*z2-1),k*r[1]*(5*z2-1),k*r[2]*(5*z2-3)])}
 if(c.drag){const altitude=rnorm-RE,rho=4e-12*c.density*Math.exp(clamp(-(altitude-400e3)/60000,-24,24)),vAir=sub(v,cross([0,0,OMEGA_E],r)),vv=mag(vAir),cdA=2.2*area;a=add(a,mul(vAir,-.5*rho*cdA*vv/m))}
 if(c.srp){const sun=unit([.94,.28,.20]),parallel=dot(r,sun),perp=mag(sub(r,mul(sun,parallel)));if(!(parallel<0&&perp<RE)){a=add(a,mul(sun,-4.56e-6*c.cr*area/m))}}
 return a;
}
function orbitRK4(obj,dt,force,c,area){const m=obj.m;
 function f(y){return{dr:y.v,dv:add(gravity(y.r,y.v,m,c,area),mul(force,1/m))}}
 function plus(y,k,h){return{r:add(y.r,mul(k.dr,h)),v:add(y.v,mul(k.dv,h))}}
 const a=f(obj),b=f(plus(obj,a,dt/2)),d=f(plus(obj,b,dt/2)),e=f(plus(obj,d,dt));
 obj.r=add(obj.r,mul(add(add(a.dr,mul(b.dr,2)),add(mul(d.dr,2),e.dr)),dt/6));
 obj.v=add(obj.v,mul(add(add(a.dv,mul(b.dv,2)),add(mul(d.dv,2),e.dv)),dt/6));
}
function approachDir(f,c,time=0){const axis=c.approachAxis||'-T',base=axis==='-R'?mul(f.er,-1):axis==='+R'?f.er:axis==='+T'?f.et:mul(f.et,-1);const spin=(c.targetSpin||0)*time/DEG;return add(mul(base,Math.cos(spin)),mul(cross(f.en,base),Math.sin(spin)))}
function goalRtn(c,f,gap,time=0){return eciToRtn(mul(approachDir(f,c,time),c.targetPort+c.chaserPort+gap),f)}
function portState(s,rel){const f=rel.f,axis=approachDir(f,s.cfg,s.t),normal=f.en,axisY=cross(normal,axis),qT=quatBasis(axis,axisY,normal),qDesired=qunit(qmul(qT,quatAxis([0,0,1],Math.PI)));
 const targetOffset=rot(qT,[s.cfg.targetPort,0,0]),chaserOffset=rot(s.ch.q,[s.cfg.chaserPort,0,0]);
 const targetPort=add(s.tgt.r,targetOffset),chaserPort=add(s.ch.r,chaserOffset),delta=sub(targetPort,chaserPort);
 const wT=mul(f.en,f.n+s.cfg.targetSpin/DEG),wC=rot(s.ch.q,s.ch.w),vT=add(s.tgt.v,cross(wT,targetOffset)),vC=add(s.ch.v,cross(wC,chaserOffset)),dVel=sub(vT,vC);
 const errorQ=qmul(qconj(s.ch.q),qDesired),angle=2*Math.acos(clamp(Math.abs(errorQ[0]),-1,1))*DEG;
 const chAxis=rot(s.ch.q,[1,0,0]),taAxis=rot(qT,[1,0,0]);
 const align=Math.acos(clamp(-dot(chAxis,taAxis),-1,1))*DEG;
 const inward=mul(axis,-1),axial=dot(delta,inward),lateral=mag(sub(delta,mul(inward,axial))),gap=mag(delta),closing=gap>.00001?-dot(delta,dVel)/gap:0;
 const relSpin=mag(sub(wC,wT))*DEG;
 return {qT,qDesired,targetPort,chaserPort,targetOffset,chaserOffset,gap,closing,lateral,angle,align,axial,relSpin};
}
let rng=1729;
function seedRandom(seed){rng=(Math.floor(seed)>>>0)||1729}
function rand(){rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296}
function gauss(){const u=Math.max(1e-12,rand()),v=rand();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
function zeros(n,m=n){return Array.from({length:n},()=>Array(m).fill(0))}
function buildFilter(s,truth){s.nav={x:[...truth.p,...truth.v],P:zeros(6),timers:{gnss:0,radar:0,lidar:0,camera:0},lastMeasurement:0,lastSensor:'Initializing',dropouts:0,updates:0};
 for(let i=0;i<3;i++){s.nav.P[i][i]=400;s.nav.P[i+3][i+3]=.1*.1}
}
function filterPredict(s,dt,actualThrustRtn,ref){const nav=s.nav,x=nav.x,n=ref.n,n2=n*n;
 const A=zeros(6);for(let i=0;i<3;i++)A[i][i+3]=1;
 A[3][0]=3*n2;A[3][4]=2*n;A[4][3]=-2*n;A[5][2]=-n2;
 const F=zeros(6);for(let i=0;i<6;i++)for(let j=0;j<6;j++)F[i][j]=(i===j?1:0)+dt*A[i][j];
 const old=x.slice(),next=Array(6).fill(0);for(let i=0;i<6;i++){for(let j=0;j<6;j++)next[i]+=F[i][j]*old[j]}
 for(let i=0;i<3;i++){next[i]+=.5*actualThrustRtn[i]*dt*dt;next[i+3]+=actualThrustRtn[i]*dt}
 nav.x=next;
 const t=zeros(6),np=zeros(6);for(let i=0;i<6;i++)for(let j=0;j<6;j++)for(let k=0;k<6;k++)t[i][j]+=F[i][k]*nav.P[k][j];
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)for(let k=0;k<6;k++)np[i][j]+=t[i][k]*F[j][k];
 const qacc=0.00005**2;for(let i=0;i<3;i++){np[i][i]+=qacc*dt**3/3;np[i][i+3]+=qacc*dt*dt/2;np[i+3][i]+=qacc*dt*dt/2;np[i+3][i+3]+=qacc*dt}
 nav.P=np;
}
function measure(s,truth,dt){const c=s.cfg,nav=s.nav;if(c.idealNav){nav.x=[...truth.p,...truth.v];for(let i=0;i<6;i++)for(let j=0;j<6;j++)nav.P[i][j]=i===j?1e-10:0;nav.lastMeasurement=s.t;nav.lastSensor='TRUTH / DEBUG';return}
 const specs=[['gnss',1,50000,Math.max(.4,2*c.noise)],['radar',1,5000,Math.max(.05,.26+.0003*truth.range)*c.noise],['lidar',.1,75,Math.max(.002,.013+.00022*truth.range)*c.noise],['camera',.5,150,Math.max(.01,.05+.0007*truth.range)*c.noise]];
 for(const [name,period,rmax,sigma] of specs){nav.timers[name]-=dt;if(!c[name]||truth.range>rmax)continue;
 if(nav.timers[name]>0)continue;nav.timers[name]+=period;while(nav.timers[name]<-period)nav.timers[name]+=period;
 if(rand()<c.dropout/100){nav.dropouts++;continue}
 const bias=name==='lidar'?c.bias/100:0;
 for(let k=0;k<3;k++){
 const measurement=truth.p[k]+gauss()*sigma+(k===1?bias:0),R=Math.max(1e-7,sigma*sigma),S=nav.P[k][k]+R,K=Array.from({length:6},(_,i)=>nav.P[i][k]/S),row=nav.P[k].slice(),innovation=measurement-nav.x[k];
 for(let i=0;i<6;i++)nav.x[i]+=K[i]*innovation;
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)nav.P[i][j]-=K[i]*row[j];
 // Numerical symmetry is retained because each scalar covariance downdate is symmetric in exact arithmetic.
 }
 nav.lastMeasurement=s.t;nav.lastSensor=name.toUpperCase();nav.updates++;
 }
}
function cwCoast(x,t,n){const p=x.slice(0,3),v=x.slice(3),a=n*t,c=Math.cos(a),s=Math.sin(a);if(n<1e-9)return add(p,mul(v,t));return[(4-3*c)*p[0]+s*v[0]/n+2*(1-c)*v[1]/n,p[1]+6*(s-a)*p[0]-2*(1-c)*v[0]/n+(4*s-3*a)*v[1]/n,c*p[2]+s*v[2]/n]}
function predictedCPA(s){const horizon=s.cfg.predictHorizon,est=s.cfg.idealNav?[...s.lastRel.p,...s.lastRel.v]:s.nav.x,steps=80;let closest=Infinity,tca=0;for(let i=0;i<=steps;i++){const t=i*horizon/steps,d=mag(cwCoast(est,t,s.lastRel.f.n));if(d<closest){closest=d;tca=t}}return{tca,miss:closest}}
function navSigma(s){return Math.sqrt(Math.max(0,(s.nav.P[0][0]+s.nav.P[1][1]+s.nav.P[2][2])/3))}
function updateAttNav(s,dt){const c=s.cfg,n=s.attNav;if(c.idealAttNav){n.q=s.ch.q.slice();n.w=s.ch.w.slice();n.lastStar=s.t;return}
 const gyro=s.ch.w.map((v,i)=>v+n.bias[i]+gauss()*c.gyroNoise/DEG);n.w=gyro;
 const theta=mag(gyro)*dt;if(theta>0)n.q=qunit(qmul(n.q,quatAxis(gyro,theta)));
 n.timer-=dt;if(c.starTracker&&n.timer<=0){n.timer+=.5;if(rand()>=c.dropout/100){const d=[gauss(),gauss(),gauss()],noise=mag(d)*c.starNoise/3600/DEG,qmeas=qunit(qmul(s.ch.q,quatAxis(d,noise))),err=qmul(qconj(n.q),qmeas),sign=err[0]<0?-1:1,vec=mul(err.slice(1),sign),angle=2*Math.atan2(mag(vec),Math.abs(err[0]));if(angle>1e-12)n.q=qunit(qmul(n.q,quatAxis(vec,Math.min(angle,.8*angle))));n.lastStar=s.t;n.updates++}}
}
function attitudeEstimateError(s){return 2*Math.acos(clamp(Math.abs(qmul(qconj(s.ch.q),s.attNav.q)[0]),-1,1))*DEG}
function desiredAttitudeTorque(s,ports,f){if(!s.cfg.attControl)return [0,0,0];
 const q=s.cfg.idealAttNav?s.ch.q:s.attNav.q,w=s.cfg.idealAttNav?s.ch.w:s.attNav.w,e=qmul(qconj(q),ports.qDesired),sign=e[0]<0?-1:1,angleErr=mul(e.slice(1),2*sign),wRef=invrot(q,mul(f.en,f.n+s.cfg.targetSpin/DEG)),wError=sub(w,wRef);
 return sub(mul(angleErr,s.cfg.attKp),mul(wError,s.cfg.attKd));
}
function wheelTorqueAndRcs(s,torque,dt){let wheel=[0,0,0],extra=[0,0,0],W=s.cfg.wheelH;
 for(let i=0;i<3;i++){
 // Wheel motor torque changes wheel stored momentum by -tau*dt; RCS torque does not.
 const unloading=(s.cfg.desat&&s.ch.fuel>0)?clamp(s.wheel[i]*.008,-s.cfg.wheelTorque*.4,s.cfg.wheelTorque*.4):0;
 let tau=clamp(torque[i]+unloading,-s.cfg.wheelTorque,s.cfg.wheelTorque);
 if(Math.abs(s.wheel[i]-tau*dt)>W)tau=(s.wheel[i]-clamp(s.wheel[i]-tau*dt,-W,W))/dt;
 wheel[i]=tau;s.wheel[i]=clamp(s.wheel[i]-tau*dt,-W,W);
 if(s.cfg.desat&&s.ch.fuel>0&&s.mode!=='coast')extra[i]=clamp(torque[i]-tau,-.75,.75);
 }
 return{tau:add(wheel,extra),rcsTorque:extra};
}
function attitudeStep(s,tau,dt,f){const I=s.cfg.inertia;
 function deriv(q,w){const h=[I[0]*w[0],I[1]*w[1],I[2]*w[2]],gg=mul(cross(invrot(q,f.er),[I[0]*invrot(q,f.er)[0],I[1]*invrot(q,f.er)[1],I[2]*invrot(q,f.er)[2]]),3*MU/mag(s.ch.r)**3);
 const td=add(tau,gg),gyro=cross(w,add(h,s.wheel));const dw=td.map((x,i)=>(x-gyro[i])/I[i]);const dq=qmul(q,[0,...w]).map(z=>.5*z);return{dq,dw}}
 function plus(q,w,k,h){return{q:q.map((z,i)=>z+h*k.dq[i]),w:w.map((z,i)=>z+h*k.dw[i])}}
 const q=s.ch.q,w=s.ch.w,a=deriv(q,w),b0=plus(q,w,a,dt/2),b=deriv(qunit(b0.q),b0.w),c0=plus(q,w,b,dt/2),c=deriv(qunit(c0.q),c0.w),d0=plus(q,w,c,dt),d=deriv(qunit(d0.q),d0.w);
 s.ch.q=qunit(q.map((z,i)=>z+dt*(a.dq[i]+2*b.dq[i]+2*c.dq[i]+d.dq[i])/6));
 s.ch.w=w.map((z,i)=>z+dt*(a.dw[i]+2*b.dw[i]+2*c.dw[i]+d.dw[i])/6);
}
function velocityCap(gap){if(gap>250)return .65;if(gap>100)return .35;if(gap>30)return .14;if(gap>10)return .065;if(gap>3)return .025;return .012}
function guidance(s,truth,ports){const c=s.cfg,nav=s.nav,ref=truth.f,est=c.idealNav?[...truth.p,...truth.v]:nav.x,p=est.slice(0,3),v=est.slice(3),targetGap=s.mode==='hold'?s.holdGap:s.mode==='retreat'?c.retreatDist:waypoints[s.stage].d;
 const desired=goalRtn(c,ref,targetGap,s.t);let a=[0,0,0];
 if(s.mode==='manual'){a=mul(s.manual,c.thrust/(s.ch.m||1));if(mag(a)>0)s.lastCommand='MANUAL RCS'}
 else if(s.mode==='coast'||c.guidanceLaw==='coast'&&s.mode!=='retreat'){s.lastCommand='BALLISTIC COAST';a=[0,0,0]}
 else{
 const delta=sub(desired,p),vc=velocityCap(Math.max(0,ports.axial)),goalVel=c.targetSpin?cross([0,0,c.targetSpin/DEG],desired):[0,0,0];let desVel=add(limit(mul(delta,c.kp),vc),goalVel);
 if(c.guidanceLaw==='braking'){desVel=add(delta.map(x=>Math.sign(x)*Math.min(vc,Math.sqrt(2*c.maxAcc*Math.abs(x))*.7)),goalVel)}
 const feedback=mul(sub(desVel,v),c.kv),w=[0,0,ref.n];
 let compensation;
 if(c.guidanceLaw==='cw'){
  const cw=[3*ref.n*ref.n*p[0]+2*ref.n*v[1],-2*ref.n*v[0],-ref.n*ref.n*p[2]];compensation=mul(cw,-1);
 }else{
  // Exact differential-gravity feedforward at the estimated state, with rotating-frame terms.
  const pE=rtnToEci(p,ref),vE=rtnToEci(add(v,cross(w,p)),ref);
  const natC=gravity(add(s.tgt.r,pE),add(s.tgt.v,vE),s.ch.m,c,c.chArea),natT=gravity(s.tgt.r,s.tgt.v,s.tgt.m,c,c.targetArea);
  const diff=eciToRtn(sub(natC,natT),ref);
  compensation=sub(add(mul(cross(w,v),2),cross(w,cross(w,p))),diff);
 }
 if(c.guidanceLaw==='pid'){
  if(!s.integral)s.integral=[0,0,0];s.integral=s.integral.map((x,i)=>clamp(x+delta[i]*c.physDt,-50,50));
  a=add(add(feedback,compensation),mul(s.integral,c.ki));
 }else{a=add(feedback,compensation);s.integral=[0,0,0]}
 if(mag(delta)<c.posDeadband&&mag(v)<.003){a=compensation}
 a=limit(a,c.maxAcc);s.lastCommand=s.mode==='retreat'?'SAFE RETREAT':c.guidanceLaw.toUpperCase()+' TRACK';
 }
 // Finite-burn override: acceleration command in RTN, force allocation remains body-mounted.
 for(const b of s.burns){if(s.t>=b.start&&s.t<b.end&&!b.canceled){a=mul(b.dv,1/(b.end-b.start));s.lastCommand='FINITE MANEUVER';break}}
 return limit(a,c.maxAcc);
}
function rcsAllocate(s,desiredAcc,dt,f){const c=s.cfg,eciAcc=rtnToEci(desiredAcc,f),bodyReq=invrot(s.ch.q,mul(eciAcc,s.ch.m)),applied=[0,0,0];
 if(s.ch.fuel<=0)return{bodyForce:applied,forceEci:[0,0,0],forceRtn:[0,0,0]};
 for(let i=0;i<3;i++){
 let F=clamp(bodyReq[i],-c.thrust,c.thrust);
 if(c.failedThruster&&i===0&&F>0)F=0;
 // Sigma-delta pulse quantization: impulse accumulates until a minimum impulse bit is deliverable.
 const bit=Math.max(0,c.mib);
 if(bit>0){s.impulse[i]=clamp(s.impulse[i]+F*dt,-c.thrust*.8,c.thrust*.8);
 if(Math.abs(s.impulse[i])>=bit){const step=Math.min(c.thrust*dt,Math.abs(s.impulse[i]));const sign=Math.sign(s.impulse[i]);applied[i]=sign*step/dt;s.impulse[i]-=sign*step;}
 }else applied[i]=F;
 }
 const fe=rot(s.ch.q,applied),fr=eciToRtn(fe,f);return{bodyForce:applied,forceEci:fe,forceRtn:fr};
}
const state={s:null,run:false,view:'relative',yaw:0.52,pitch:.3,zoom:1,warp:10,accum:0,lastFrame:0,manual:[0,0,0],history:[],plotHistory:[],log:[],stepCounter:0,viewTarget:[0,0,0],autoFit:true};
function fmtTime(t){const s=Math.floor(t%60),m=Math.floor(t/60)%60,h=Math.floor(t/3600);return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')}
function fmt(v,d=2){if(!Number.isFinite(v))return '—';if(Math.abs(v)>=1000)return v.toFixed(0);if(Math.abs(v)>=100)return v.toFixed(1);return v.toFixed(d)}
function addEvent(message,severity='info'){const t=state.s?.t||0;state.log.unshift({t,message,severity});if(state.log.length>200)state.log.pop();drawEvents()}
function drawEvents(){const el=$('events');el.textContent='';for(const e of state.log.slice(0,35)){const div=document.createElement('div');div.className='event';const time=document.createElement('time');time.textContent=fmtTime(e.t);const label=document.createElement('span');label.textContent=e.message;if(e.severity==='bad')label.style.color='#ffadba';if(e.severity==='good')label.style.color='#8becbb';div.append(time,label);el.append(div)}}
function setMessage(msg,bad=false){const el=$('missionMessage');el.textContent=msg;el.classList.toggle('bad',bad)}
function setMode(mode){if(!state.s)return;const s=state.s;s.mode=mode;clearManualInputs();
 if(mode==='hold'){const rel=relativeTruth(s),port=portState(s,rel);s.holdGap=Math.max(0,port.axial)}
 $('navModeLabel').textContent={auto:'AUTO PILOT',hold:'STATION KEEP',manual:'MANUAL RCS',retreat:'SAFE RETREAT',coast:'COAST / NO THRUST'}[mode];document.querySelectorAll('#modeSwitch button').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));addEvent('Guidance switched to '+mode.toUpperCase());
}
function buildState(){return initializeState(readConfig(),+($('scenario').value))}
function initializeState(c,idx){const scenario=scenarios[idx];seedRandom(c.seed);
 const a=RE+c.alt*1000,e=c.ecc,nu=c.trueAnom/DEG,semilatus=a*(1-e*e),rad=semilatus/(1+e*Math.cos(nu)),vp=Math.sqrt(MU/semilatus),inc=c.inc/DEG,raan=c.raan/DEG;
 const er=[Math.cos(nu),Math.sin(nu),0],ev=[-Math.sin(nu),e+Math.cos(nu),0];
 const orbitRotate=v=>{let x=v[0],y=v[1]*Math.cos(inc)-v[2]*Math.sin(inc),z=v[1]*Math.sin(inc)+v[2]*Math.cos(inc);return[x*Math.cos(raan)-y*Math.sin(raan),x*Math.sin(raan)+y*Math.cos(raan),z]};
 const rt=mul(orbitRotate(er),rad),vt=mul(orbitRotate(ev),vp),f=frame(rt,vt);
 const p0=c.customState||idx===11?[c.pR,c.pT,c.pN]:scenario.p,vrel=c.customState||idx===11?[c.vR,c.vT,c.vN]:scenario.v;
 const initial=toInertial(p0,vrel,f),ad=approachDir(f,c),qT=quatBasis(ad,cross(f.en,ad),f.en),qNom=qmul(qT,quatAxis([0,0,1],Math.PI));
 const spin=invrot(qNom,mul(f.en,f.n+c.targetSpin/DEG));const tilt=quatAxis([0,0,1],idx===4?8/DEG:idx===2?2/DEG:4/DEG);
 const s={cfg:c,t:0,idx,stage:scenario.stage,mode:'auto',holdGap:0,tgt:{r:rt,v:vt,m:c.targetMass},ch:{r:initial.r,v:initial.v,m:c.dryMass+c.fuel,fuel:c.fuel,q:qunit(qmul(qNom,tilt)),w:spin},wheel:[0,0,0],impulse:[0,0,0],deltaV:0,totalImpulse:0,manual:state.manual,lastCommand:'INITIALIZING',docked:false,collision:false,abortIssued:false,staleWarn:false,lastPort:null,lastRel:null,lastAct:[0,0,0],lastControl:[0,0,0],timeToContact:0,integral:[0,0,0],burns:[],guardTriggered:false,activeBurn:null,safetyStatus:'NOMINAL',attNav:{q:qunit(qmul(qNom,tilt)),w:spin.slice(),bias:[c.gyroBias/DEG/3600,-c.gyroBias/DEG/7200,c.gyroBias/DEG/9000],timer:0,lastStar:0,updates:0}};
 const truth=relativeTruth(s);buildFilter(s,truth);s.lastRel=truth;s.lastPort=portState(s,truth);
 state.s=s;state.run=false;state.accum=0;state.history=[];state.plotHistory=[];state.stepCounter=0;clearManualInputs();state.log=[];
 $('playPause').textContent='▶ START';document.body.classList.remove('stopped');state.viewTarget=[0,0,0];state.autoFit=true;
 makeWaypoints();addEvent('Mission initialized: '+scenario.name);addEvent(`Orbit: ${fmt(c.alt,0)} km, ${fmt(c.inc,1)}° incl.; nonlinear inertial RK4`);
 setMessage(scenario.info);updateUI(true);updateBurns();return s;
}
function makeWaypoints(){const container=$('waypoints');container.textContent='';const s=state.s;waypoints.forEach((w,i)=>{const b=document.createElement('button');b.textContent=w.name;b.className='wp'+(i===s.stage?' current':i<s.stage?' passed':'');b.title='Select waypoint '+w.name;b.onclick=()=>{s.stage=i;s.mode='auto';document.querySelectorAll('#modeSwitch button').forEach(x=>x.classList.toggle('active',x.dataset.mode==='auto'));$('navModeLabel').textContent='AUTO PILOT';makeWaypoints();addEvent('New target waypoint: '+w.name)};container.append(b)});
 $('stageLabel').textContent=waypoints[s.stage].name==='CONTACT'?'FINAL CAPTURE':'TRANSFER TO '+waypoints[s.stage].name;$('stageIndex').textContent=(s.stage+1)+' / 6';$('stageProgress').style.width=((s.stage+1)/6*100)+'%';
}
function stageCheck(s,r,p){if(s.mode!=='auto'||s.stage>=waypoints.length-1||s.docked||s.collision)return;
 const d=waypoints[s.stage].d,target=goalRtn(s.cfg,r.f,d,s.t),err=mag(sub(r.p,target)),v=mag(r.v),tol=d>=100?Math.max(2.5,d*.015):d>=10?.9:.35,vtol=d>=100?.15:d>=10?.07:.026;
 if(err<tol&&v<vtol){if(checked('autoSeq')){s.stage++;makeWaypoints();addEvent('Waypoint reached; proceeding to '+waypoints[s.stage].name,'good')}else if(!s.reached){s.reached=true;addEvent('Waypoint acquired. Press Next waypoint.','good');s.holdGap=d;s.mode='hold';document.querySelectorAll('#modeSwitch button').forEach(b=>b.classList.toggle('active',b.dataset.mode==='hold'));$('navModeLabel').textContent='STATION KEEP'}}
}
function checkCapture(s,r,p){if(s.docked||s.collision)return;
 const good=p.gap<s.cfg.capRad&&p.closing>=-.01&&p.closing<s.cfg.capVel&&p.lateral<s.cfg.capRad*.75&&p.angle<s.cfg.capAngle&&p.relSpin<1.5;
 if(good){s.docked=true;state.run=false;s.ch.q=p.qDesired;s.ch.w=invrot(s.ch.q,mul(r.f.en,r.f.n));s.ch.r=add(s.tgt.r,sub(p.targetOffset,rot(s.ch.q,[s.cfg.chaserPort,0,0])));s.ch.v=add(s.tgt.v,cross(mul(r.f.en,r.f.n),sub(s.ch.r,s.tgt.r)));addEvent(`SOFT CAPTURE ACHIEVED at ${fmtTime(s.t)} · docking successful`,'good');setMessage('DOCKED — Port positions and alignment meet capture tolerances. Mission complete.');$('playPause').textContent='▶ START';return}
 // Simplified hard-contact check: penetrating either body or the port without meeting capture constraints.
 if((p.gap<Math.min(.09,s.cfg.capRad*.6)&&!good)||(r.range<Math.max(.75,s.cfg.targetPort+s.cfg.chaserPort-0.55)&&p.lateral>.2)){
 s.collision=true;state.run=false;document.body.classList.add('stopped');addEvent(`CONTACT ANOMALY: ${fmt(p.gap,3)} m gap, ${fmt(p.closing,3)} m/s closing, ${fmt(p.angle,1)}° attitude`,'bad');setMessage('CONTACT ANOMALY — capture gate missed. Reset or change mission parameters.',true);$('playPause').textContent='▶ START';
 }
}
function physicsStep(dt){const s=state.s;if(!s||s.docked||s.collision)return;const c=s.cfg;const rel=relativeTruth(s),ports=portState(s,rel),f=rel.f;
 if(s.mode==='auto'&&!c.idealNav&&s.t-s.nav.lastMeasurement>9&&s.t>10){s.mode='hold';s.holdGap=Math.max(0,ports.axial);if(!s.staleWarn){addEvent('Navigation stale: autonomous approach halted','bad');setMessage('NAV FAULT: Lost sensor updates; station-keeping engaged.',true);s.staleWarn=true}document.querySelectorAll('#modeSwitch button').forEach(x=>x.classList.toggle('active',x.dataset.mode==='hold'));$('navModeLabel').textContent='STATION KEEP'}
 // Control uses the previous step's navigation estimate only; physical truth never leaks into navigation unless debug mode enabled.
 const axisRtn=eciToRtn(approachDir(f,c,s.t),f),axial=dot(rel.p,axisRtn),lateral=mag(sub(rel.p,mul(axisRtn,axial)));
 const corridorLimit=Math.max(.8,axial*Math.tan(c.coneAngle/DEG));s.safetyStatus=rel.range<c.kozRadius&&(axial<=0||lateral>corridorLimit)?'KOZ VIOLATION':rel.range<c.kozRadius?'IN CORRIDOR':'CLEAR';
 if(c.safety&&s.safetyStatus==='KOZ VIOLATION'&&s.mode==='auto'){setMode('retreat');addEvent('KOZ corridor violation — automatic retreat commanded','bad');setMessage('FLIGHT RULE: Approach outside admissible corridor. Retreating.',true)}
 if(s.ch.fuel<=c.reserveFuel&&!s.guardTriggered){s.guardTriggered=true;addEvent('RCS fuel reserve threshold reached','bad');if(s.mode==='auto'){setMode('hold');s.holdGap=Math.max(0,ports.axial)} }
 for(const b of s.burns){if(!b.started&&s.t>=b.start&&!b.canceled){b.started=true;addEvent('Finite RTN burn started: '+b.dv.map(x=>fmt(x,3)).join(', ')+' m/s')}
 if(b.started&&!b.finished&&s.t>=b.end){b.finished=true;addEvent('Finite RTN burn complete','good')}}
 const commanded=guidance(s,rel,ports),applied=rcsAllocate(s,commanded,dt,f),attDemand=desiredAttitudeTorque(s,ports,f),attControl=wheelTorqueAndRcs(s,attDemand,dt),fuelUsed=(Math.abs(applied.bodyForce[0])+Math.abs(applied.bodyForce[1])+Math.abs(applied.bodyForce[2])+2*mag(attControl.rcsTorque)) * dt/(c.isp*G0);
 s.ch.fuel=Math.max(0,s.ch.fuel-fuelUsed);s.ch.m=c.dryMass+s.ch.fuel;
 const accelRtn=mul(applied.forceRtn,1/s.ch.m),disturb=mul([Math.sin(.023*s.t),Math.cos(.017*s.t),Math.sin(.013*s.t+.3)],c.disturb*1e-6);
 const forceE=add(applied.forceEci,rtnToEci(mul(disturb,s.ch.m),f));
 orbitRK4(s.tgt,dt,[0,0,0],c,c.targetArea);orbitRK4(s.ch,dt,forceE,c,c.chArea);
 attitudeStep(s,attControl.tau,dt,f);updateAttNav(s,dt);
 s.deltaV+=mag(applied.forceEci)/s.ch.m*dt;s.totalImpulse+=(Math.abs(applied.bodyForce[0])+Math.abs(applied.bodyForce[1])+Math.abs(applied.bodyForce[2]))*dt;
 s.t+=dt;s.lastAct=applied.bodyForce;s.lastControl=accelRtn;
 filterPredict(s,dt,accelRtn,f);const current=relativeTruth(s);measure(s,current,dt);const cp=portState(s,current);s.lastRel=current;s.lastPort=cp;
 stageCheck(s,current,cp);checkCapture(s,current,cp);
 if(!Number.isFinite(current.range)||current.range>300000||!Number.isFinite(s.ch.q[0])){state.run=false;s.collision=true;addEvent('Numerical safety stop; check physical parameters.','bad');}
 state.stepCounter++;
 if(state.stepCounter%Math.max(1,Math.round(1/c.physDt))===0){state.history.push({p:current.p.slice(),t:s.t});if(state.history.length>600)state.history.shift();state.plotHistory.push({t:s.t,range:current.range,gap:cp.gap,closing:cp.closing,rv:current.v.slice(),p:current.p.slice(),fuel:s.ch.fuel,att:cp.angle,nav:navSigma(s),dv:s.deltaV,attEst:attitudeEstimateError(s),command:s.lastCommand,safety:s.safetyStatus});if(state.plotHistory.length>1800)state.plotHistory.shift();}
}
// --- CANVAS VISUALIZATION: LOCAL ORBIT FRAME, BODY ATTITUDES, ORBIT AND INSTRUMENTS ---
const canvas=$('view'),ctx=canvas.getContext('2d'),rangeCanvas=$('rangeChart'),speedCanvas=$('speedChart'),fuelCanvas=$('fuelChart');
const stars=Array.from({length:125},(_,i)=>({x:(Math.sin(i*127.13)*43758.5453)%1,y:(Math.sin(i*37.11+45)*91371.27)%1,r:.4+(i%4)*.25})).map(a=>({...a,x:Math.abs(a.x),y:Math.abs(a.y)}));
function fitCanvas(el){const rect=el.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*ratio)),h=Math.max(1,Math.round(rect.height*ratio));if(el.width!==w||el.height!==h){el.width=w;el.height=h}const c=el.getContext('2d');el._pixelRatio=ratio;c.setTransform(ratio,0,0,ratio,0,0);return {w:rect.width,h:rect.height,c}}
function transform(p){const yaw=state.yaw,pitch=state.pitch,ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch),x=p[0]*ca+p[1]*sa,y=-p[0]*sa+p[1]*ca;return[x, y*sb-p[2]*cb,y*cb+p[2]*sb]}
function projected(p,view){const v=transform(p);return {x:view.cx+v[0]*view.scale,y:view.cy+v[1]*view.scale,depth:v[2]}}
function drawLine2(p1,p2,color='#608aa9',width=1,dash=null){ctx.beginPath();ctx.moveTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash||[]);ctx.stroke();ctx.setLineDash([])}
function circle(x,y,r,fill,stroke=null,lw=1){ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}}
function textAt(t,x,y,color='#b5d5e6',size=11,align='left'){ctx.fillStyle=color;ctx.font=`${size}px ui-sans-serif,system-ui,sans-serif`;ctx.textAlign=align;ctx.fillText(t,x,y)}
function bgStars(w,h){for(const st of stars){ctx.fillStyle=st.r>1?'#a2c9dc80':'#688ead77';ctx.fillRect(st.x*w,st.y*h,st.r,st.r)}}
function glow(x,y,r,color){const g=ctx.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'#00000000');circle(x,y,r,g)}
function drawAxes(view){const o=projected([0,0,0],view);for(const [vec,color,label] of [[[1,0,0],'#ff9c95','R'],[[0,1,0],'#65ddc5','T'],[[0,0,1],'#7db8ff','N']]){
 const len=Math.min(70,Math.max(28,view.scale*4)),p=projected(mul(vec,len/view.scale),view);drawLine2(o,p,color,.9);textAt(label,p.x+4,p.y-3,color,11)
 }}
function boxMesh(pos,q,half,clr,view,alpha=1){ // faces of a cuboid, transformed using body->ECI->RTN
 const s=state.s,ref=s.lastRel.f,verts=[];for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){const body=[x*half[0],y*half[1],z*half[2]];verts.push(projected(add(pos,eciToRtn(rot(q,body),ref)),view))}
 const faces=[[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]];
 const zfaces=faces.map((f,i)=>({f,i,z:f.reduce((v,k)=>v+verts[k].depth,0)/4})).sort((a,b)=>a.z-b.z);
 ctx.save();ctx.globalAlpha=alpha;
 for(const face of zfaces){ctx.beginPath();const p=verts[face.f[0]];ctx.moveTo(p.x,p.y);for(let j=1;j<face.f.length;j++){const q=verts[face.f[j]];ctx.lineTo(q.x,q.y)}ctx.closePath();ctx.fillStyle=clr[face.i%clr.length];ctx.fill();ctx.strokeStyle='#b3e4f39c';ctx.lineWidth=.7;ctx.stroke()}
 ctx.restore();
}
function bodyWorld(pos,q,b,ref){return add(pos,eciToRtn(rot(q,b),ref))}
function renderVehicle(p,q,type,view){const ref=state.s.lastRel.f,center=projected(p,view),isT=type==='target',sizePx=view.scale*(isT?1.9:1.4);
 if(sizePx<9){glow(center.x,center.y,26,isT?'#ffb96a49':'#5be5d346');circle(center.x,center.y,isT?6.5:7,isT?'#ffb86b':'#58e9cf','#e8f6fc',1.1);textAt(isT?'TARGET':'CHASER',center.x+12,center.y-11,isT?'#ffc591':'#8dffe3',11);return}
 if(isT){
 const r=1.3,l=4.7;
 boxMesh(bodyWorld(p,q,[0,-3.25,0],ref),q,[.27,1.65,.7],['#27527d','#32678f','#163f69','#4b86a9','#214268','#3578a0'],view);
 boxMesh(bodyWorld(p,q,[0,3.25,0],ref),q,[.27,1.65,.7],['#27527d','#32678f','#163f69','#4b86a9','#214268','#3578a0'],view);
 boxMesh(p,q,[1.45,1.28,1.08],['#ae7440','#e6a75d','#bb834c','#aa6e36','#d99b5a','#8e5a32'],view);
 }else{
 boxMesh(bodyWorld(p,q,[-.35,0,0],ref),q,[.78,.85,.75],['#349b98','#2a777c','#25666b','#4ad7bf','#206e76','#49a9a1'],view);
 boxMesh(bodyWorld(p,q,[-.7,-1.72,0],ref),q,[.18,1.12,.47],['#285c7c','#20506f','#1d4869','#4581a3','#234565','#317d9a'],view);
 boxMesh(bodyWorld(p,q,[-.7,1.72,0],ref),q,[.18,1.12,.47],['#285c7c','#20506f','#1d4869','#4581a3','#234565','#317d9a'],view);
 const tip=projected(bodyWorld(p,q,[state.s.cfg.chaserPort,0,0],ref),view);drawLine2(center,tip,'#e4fefa',1.8);circle(tip.x,tip.y,3,'#e7ffff');
 }
 ctx.save();ctx.shadowColor=isT?'#ffa766':'#5befda';ctx.shadowBlur=12;circle(center.x,center.y,3,isT?'#ffda9c':'#9fffea');ctx.restore();textAt(isT?'TARGET':'CHASER',center.x+12,center.y-11,isT?'#ffd0a1':'#9bffea',11);
}
function renderRelative(w,h){const s=state.s;if(!s)return;const r=s.lastRel,p=s.lastPort,closest=Math.max(4,r.range,Math.abs(p.axial)),scale=Math.min(w,h)*.43/Math.max(8,closest*.8)*state.zoom;
 const view={cx:w*.50,cy:h*.54,scale};
 bgStars(w,h);const center=projected([0,0,0],view);glow(center.x,center.y,Math.min(350,Math.max(100,scale*11)),'#2d86ad13');
 // Illustrative keep-out sphere. Corridor rule is applied to the center-to-center RTN approach.
 const zone=s.cfg.kozRadius;if(view.scale*zone>3&&view.scale*zone<900){for(let a=0;a<3;a++){
 ctx.beginPath();for(let j=0;j<=90;j++){const t=j/90*Math.PI*2,v=a===0?[zone*Math.cos(t),zone*Math.sin(t),0]:a===1?[zone*Math.cos(t),0,zone*Math.sin(t)]:[0,zone*Math.cos(t),zone*Math.sin(t)],pp=projected(v,view);if(!j)ctx.moveTo(pp.x,pp.y);else ctx.lineTo(pp.x,pp.y)}ctx.setLineDash([5,5]);ctx.strokeStyle='#ee71854d';ctx.lineWidth=.85;ctx.stroke();ctx.setLineDash([])}}
 // Passive circular-orbit CW prediction from estimated RTN state (no planned burns).
 if(s.cfg.predict){const x=s.cfg.idealNav?[...r.p,...r.v]:s.nav.x;ctx.beginPath();for(let i=0;i<=90;i++){const time=i/90*s.cfg.predictHorizon,pos=cwCoast(x,time,r.f.n),pt=projected(pos,view);if(i===0)ctx.moveTo(pt.x,pt.y);else ctx.lineTo(pt.x,pt.y)}ctx.setLineDash([4,5]);ctx.strokeStyle='#c3a3ffad';ctx.lineWidth=1.3;ctx.stroke();ctx.setLineDash([])}
 // Chaser trajectory sampled in RTN; older samples are drawn fainter.
 if(state.history.length>1){ctx.beginPath();state.history.forEach((h,i)=>{const pp=projected(h.p,view);if(i===0)ctx.moveTo(pp.x,pp.y);else ctx.lineTo(pp.x,pp.y)});ctx.strokeStyle='#5fe6d15b';ctx.lineWidth=1.6;ctx.stroke()}
 const target=projected([0,0,0],view),chaser=projected(r.p,view);
 drawLine2(target,chaser,'#7994a379',1,[4,4]);
 if(s.mode==='auto'||s.mode==='hold'||s.mode==='retreat'){
 const gap=s.mode==='hold'?s.holdGap:s.mode==='retreat'?s.cfg.retreatDist:waypoints[s.stage].d,desired=goalRtn(s.cfg,r.f,gap,s.t),wp=projected(desired,view);
 circle(wp.x,wp.y,8,null,'#79b6ff',1.5);drawLine2({x:wp.x-12,y:wp.y},{x:wp.x+12,y:wp.y},'#7eaff4',1);drawLine2({x:wp.x,y:wp.y-12},{x:wp.x,y:wp.y+12},'#7eaff4',1);
 textAt('GOAL · '+fmt(gap,1)+' m',wp.x+12,wp.y+20,'#8fc3fc',11);
 }
 const pp=projected(eciToRtn(sub(p.targetPort,s.tgt.r),r.f),view),pc=projected(eciToRtn(sub(p.chaserPort,s.tgt.r),r.f),view);
 drawLine2(pp,pc,p.gap<s.cfg.capRad?'#83fac1':'#fab672',2,[3,3]);circle(pp.x,pp.y,3.7,'#ffc47b','#ffffff',.4);circle(pc.x,pc.y,3.7,'#5be7d0','#ffffff',.4);
 // Render bodies with approximate depth sorting.
 const fleet=[{pos:[0,0,0],q:p.qT,type:'target'},{pos:r.p,q:s.ch.q,type:'chaser'}].map(a=>({...a,depth:projected(a.pos,view).depth})).sort((a,b)=>a.depth-b.depth);
 for(const ship of fleet)renderVehicle(ship.pos,ship.q,ship.type,view);
 const velTip=projected(add(r.p,mul(r.v,Math.max(1,Math.min(35,25/Math.max(.1,r.speed))))),view);if(mag(r.v)>.0005){drawLine2(chaser,velTip,'#f2d477',1.5);circle(velTip.x,velTip.y,2,'#ffdf8a')}
 // RTN local frame triad and metric scale bar.
 const o={cx:57,cy:h-91,scale:28};drawAxes(o);
 const barSize=niceScale(95/view.scale),barPx=barSize*view.scale;ctx.strokeStyle='#91bfcc';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w-23-barPx,h-47);ctx.lineTo(w-23,h-47);ctx.moveTo(w-23-barPx,h-52);ctx.lineTo(w-23-barPx,h-42);ctx.moveTo(w-23,h-52);ctx.lineTo(w-23,h-42);ctx.stroke();textAt(barSize>=1000?(barSize/1000)+' km':barSize+' m',w-23-barPx*.5,h-56,'#bbd6e4',11,'center');
 if(s.collision||s.docked){ctx.save();ctx.textAlign='center';ctx.font='bold 26px ui-sans-serif,system-ui';ctx.fillStyle=s.docked?'#a1ffd5':'#ff94a5';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=20;ctx.fillText(s.docked?'✓ SUCCESSFUL DOCKING':'⚠ CONTACT ANOMALY',w/2,h*.20);ctx.restore()}
}
function niceScale(target){if(target<=0||!Number.isFinite(target))return 1;const k=10**Math.floor(Math.log10(target));return [1,2,5,10].map(x=>x*k).reduce((a,x)=>Math.abs(x-target)<Math.abs(a-target)?x:a,k)}
function renderOrbit(w,h){const s=state.s;if(!s)return;bgStars(w,h);const er=mag(s.tgt.r),scale=Math.min(w*.44,h*.43)/er*state.zoom;const view={cx:w*.5,cy:h*.53,scale};
 const cen=projected([0,0,0],view),radius=RE*scale;glow(cen.x,cen.y,radius*1.5,'#3d9ce71d');const g=ctx.createRadialGradient(cen.x-radius*.35,cen.y-radius*.55,radius*.06,cen.x,cen.y,radius);g.addColorStop(0,'#357b98');g.addColorStop(.47,'#124d73');g.addColorStop(.9,'#092c4b');g.addColorStop(1,'#061321');circle(cen.x,cen.y,radius,g,'#4b8cba99',1.5);
 ctx.save();ctx.beginPath();ctx.arc(cen.x,cen.y,radius,0,Math.PI*2);ctx.clip();const seed=Array.from({length:8},(_,i)=>i);for(const a of seed){const y=cen.y+radius*(a-3.5)/5;ctx.strokeStyle='#5fa8c02a';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(cen.x,y,radius*.95,Math.max(2,Math.sqrt(Math.max(0,radius*radius-(y-cen.y)**2))*.12),0,0,Math.PI*2);ctx.stroke()}
 for(const a of seed){const xx=cen.x+(a-3.5)*radius*.24;ctx.strokeStyle='#5caec021';ctx.beginPath();ctx.ellipse(xx,cen.y,radius*.13,radius,0,0,Math.PI*2);ctx.stroke()}
 ctx.restore();
 const norm=unit(cross(s.tgt.r,s.tgt.v)),p0=unit(s.tgt.r),p1=unit(cross(norm,p0));
 function orbitLoop(rad,col,lw,steps=250){ctx.beginPath();for(let i=0;i<=steps;i++){const ang=i/steps*2*Math.PI,p=add(mul(p0,rad*Math.cos(ang)),mul(p1,rad*Math.sin(ang))),v=projected(p,view);if(!i)ctx.moveTo(v.x,v.y);else ctx.lineTo(v.x,v.y)}ctx.strokeStyle=col;ctx.lineWidth=lw;ctx.stroke()}
 orbitLoop(er,'#79e2d9a1',1.5);orbitLoop(er*1.055,'#497aa43a',.6);
 const target=projected(s.tgt.r,view),chaser=projected(s.ch.r,view);glow(target.x,target.y,24,'#ffc06d77');circle(target.x,target.y,6,'#ffc06d','#ffffff');glow(chaser.x,chaser.y,16,'#50e9c480');circle(chaser.x,chaser.y,4,'#5cead8','#f1ffff');drawLine2(target,chaser,'#fbf2bf',1);
 textAt('TARGET · '+fmt(s.cfg.alt,0)+' km',target.x+10,target.y-11,'#ffd39d',12);
 textAt('CHASER',chaser.x+10,chaser.y+19,'#91ffe4',11);
 textAt('EARTH · WGS-84 equatorial radius',18,h-65,'#8aafc7',11);textAt('ECI orbital plane — qualitative Earth rendering',18,h-45,'#7295ab',10);
}
function drawPlot(c,items,key,opts={}){const el=c.canvas,W=el.width/(el._pixelRatio||1),H=el.height/(el._pixelRatio||1);c.clearRect(0,0,W,H);const left=opts.full?52:33,right=W-9,top=opts.full?28:11,bottom=H-(opts.full?24:18);
 if(!items||items.length<2){textAtOn(c,'Collecting telemetry…',W/2,H/2,'#6c9eaf',11,'center');return}
 const vals=items.map(o=>typeof key==='function'?key(o):o[key]);const finite=vals.filter(Number.isFinite);if(!finite.length)return;
 let min=Math.min(...finite),max=Math.max(...finite);if(opts.zero){min=Math.min(min,0);max=Math.max(max,0)}if(Math.abs(max-min)<1e-9){max+=1;min-=1}const pad=(max-min)*.1;max+=pad;min-=pad;
 const x=i=>left+(right-left)*(i/(items.length-1)),y=v=>bottom-(v-min)/(max-min)*(bottom-top);
 c.lineWidth=.7;c.strokeStyle='#47708565';c.fillStyle='#90b8c5';c.font='10px ui-sans-serif,system-ui';c.textAlign='left';
 for(let i=0;i<4;i++){const yy=top+(bottom-top)*i/3;c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();const label=(max-(max-min)*i/3);c.fillText(Math.abs(label)>=100?label.toFixed(0):label.toFixed(2),2,yy+3)}
 const tx=items.at(-1).t-items[0].t;c.fillStyle='#7f9db0';c.fillText('−'+fmt(tx,0)+' s',left,bottom+14);c.textAlign='right';c.fillText('NOW',right,bottom+14);
 if(opts.full&&opts.title){c.font='bold 12px ui-sans-serif';c.fillStyle='#cee7f4';c.textAlign='left';c.fillText(opts.title,left,17)}
 c.beginPath();vals.forEach((v,i)=>{if(i===0)c.moveTo(x(i),y(v));else c.lineTo(x(i),y(v))});c.strokeStyle=opts.color||'#66e2cc';c.lineWidth=opts.full?1.9:1.4;c.stroke();
 if(opts.fill){c.lineTo(right,bottom);c.lineTo(left,bottom);c.closePath();c.fillStyle='#2dc3b31a';c.fill()}
}
function textAtOn(c,t,x,y,color,size,align){c.fillStyle=color;c.textAlign=align;c.font=`${size}px ui-sans-serif`;c.fillText(t,x,y)}
function plotCanvas(el,items,key,opts){const {c}=fitCanvas(el);drawPlot(c,items,key,opts)}
function renderPlots(w,h){const {c}=fitCanvas(canvas);c.clearRect(0,0,w,h);bgStars(w,h);
 const hist=state.plotHistory.slice(-550);const parts=[{title:'Center separation — m',key:'range',color:'#6de7d0',fill:true},{title:'Port closing speed — m/s (+ approaching)',key:'closing',color:'#ffbf76',zero:true},{title:'Attitude error — deg',key:'att',color:'#8bbdff'},{title:'Navigation 1σ — m',key:'nav',color:'#ec9ece'}];
 const gap=9,top=66,bottom=34,avail=h-top-bottom,pheight=(avail-gap*3)/4;
 for(let i=0;i<4;i++){const y=top+i*(pheight+gap);c.save();c.beginPath();c.rect(12,y,w-24,pheight);c.clip();c.translate(12,y);const tempCanvas={width:(w-24)*(window.devicePixelRatio||1),height:pheight*(window.devicePixelRatio||1)};
 // Save and reuse the active context, using CSS-pixel coordinates for the integrated charts.
 drawPlot({canvas:tempCanvas,clearRect:(...args)=>{c.clearRect(...args)},beginPath:()=>c.beginPath(),moveTo:(...x)=>c.moveTo(...x),lineTo:(...x)=>c.lineTo(...x),stroke:()=>c.stroke(),fill:()=>c.fill(),closePath:()=>c.closePath(),fillText:(...x)=>c.fillText(...x),set strokeStyle(v){c.strokeStyle=v},set fillStyle(v){c.fillStyle=v},set font(v){c.font=v},set textAlign(v){c.textAlign=v},set lineWidth(v){c.lineWidth=v}},hist,parts[i].key,{...parts[i],full:true});c.restore()}
}
function updateUI(force=false){const s=state.s;if(!s)return;const r=s.lastRel,p=s.lastPort,c=s.cfg;
 $('statusBadge').textContent=s.docked?'● DOCKED':s.collision?'● COLLISION':state.run?'● SIMULATING':'● PAUSED';$('statusBadge').className='pill '+(s.collision?'error':s.docked?'live':state.run?'live':'warning');
 $('envBadge').textContent=`LEO · ${fmt((mag(s.tgt.r)-RE)/1000,1)} km`;$('clockBadge').textContent='T+ '+fmtTime(s.t);
 $('hudGap').textContent=(p.gap>=100?fmt(p.gap,1):fmt(p.gap,3))+' m';$('hudClosing').textContent=fmt(p.closing,4)+' m/s';$('hudAtt').textContent=fmt(p.angle,2)+'°';
 $('rangeRead').textContent=(r.range>100?fmt(r.range,1):fmt(r.range,3))+' m';$('relvelRead').textContent='Relative speed '+fmt(r.speed,4)+' m/s';
 $('lateralRead').textContent=fmt(p.lateral,3);$('alignRead').textContent=fmt(p.align,2)+'°';$('fuelRead').textContent=fmt(s.ch.fuel,3)+' kg';$('fuelBar').style.width=(s.ch.fuel/(c.fuel||1)*100)+'%';
 $('navRead').textContent=fmt(navSigma(s),3)+' m';$('sensorRead').textContent=s.nav.lastSensor+(s.t-s.nav.lastMeasurement>3?' · STALE':'');
 const wh=100*Math.max(...s.wheel.map(Math.abs))/c.wheelH;$('wheelRead').textContent=fmt(wh,1)+'%';$('dvRead').textContent=fmt(s.deltaV,4)+' m/s';
 const cpa=c.predict?predictedCPA(s):{tca:clamp(-dot(r.p,r.v)/Math.max(1e-12,dot(r.v,r.v)),0,3600)};const miss=c.predict?cpa.miss:mag(add(r.p,mul(r.v,cpa.tca)));
 $('cpaRead').textContent=fmt(miss,2)+' m';$('cpaTime').textContent='TCA '+fmt(cpa.tca,0)+' s ('+(c.predict?'CW passive':'straight-line')+')';
 $('attEstRead').textContent=fmt(attitudeEstimateError(s),3)+'°';$('trackerRead').textContent=c.idealAttNav?'IDEAL ATTITUDE':c.starTracker?'Tracker '+fmt(s.t-s.attNav.lastStar,1)+' s ago':'GYRO ONLY';
 $('guidanceRead').textContent=s.lastCommand;$('guidanceRead').style.fontSize='12px';$('corridorRead').textContent=s.safetyStatus;
 $('periodRead').textContent=fmt(2*Math.PI*Math.sqrt((RE+c.alt*1000)**3/MU)/60,1)+' min';$('eccRead').textContent='e = '+fmt(c.ecc,3);
 ['R','T','N'].forEach((dir,i)=>{$('pos'+dir).textContent=(r.p[i]>=0?'+':'')+fmt(r.p[i],2)+' m'});
 $('fdirBadge').textContent=s.docked?'DOCKED':s.collision?'CONTACT FAULT':p.gap<5?'FINAL CORRIDOR':s.mode==='manual'?'MANUAL':'NOMINAL';$('fdirBadge').style.color=s.collision?'#ff91a3':'#82e3d5';
 {plotCanvas(rangeCanvas,state.plotHistory.slice(-240),'range',{color:'#5ce6d0',fill:true});plotCanvas(speedCanvas,state.plotHistory.slice(-240),'closing',{color:'#ffd185',zero:true});plotCanvas(fuelCanvas,state.plotHistory.slice(-240),'fuel',{color:'#82bfff'})}
}
function render(){const {w,h,c}=fitCanvas(canvas);c.clearRect(0,0,w,h);const s=state.s;if(!s)return;
 if(state.view==='relative')renderRelative(w,h);else if(state.view==='orbit')renderOrbit(w,h);else renderPlots(w,h);
}
// --- CONTROLS, EXPORTS, ANIMATION AND SELF CHECKS ---
const speedList=[1,5,10,25,50,100];
$('warp').addEventListener('input',()=>{state.warp=speedList[+($('warp').value)];$('warpLabel').textContent=state.warp+'×'});
$('loadScenario').addEventListener('click',()=>{const idx=+($('scenario').value);
 for(const id of ['j2','drag','density','noise','dropout','bias','failedThruster','disturb'])setFormField(id,defaultForm[id]);
 if(idx===3){setFormField('drag',true);setFormField('density',3);setFormField('noise',2);setFormField('disturb',5)}
 if(idx===4){setFormField('dropout',18);setFormField('noise',3);setFormField('bias',15);setFormField('failedThruster',true)}
 if(idx===5){setFormField('approachAxis','-R')}
 else setFormField('approachAxis','-T');
 if(idx===8){setFormField('targetSpin',.035);setFormField('starTracker',true)}else setFormField('targetSpin',0);
 if(idx===9){setFormField('ecc',.025);setFormField('trueAnom',42);setFormField('j2',true)}else{setFormField('ecc',0);setFormField('trueAnom',0)}
 if(idx===10){setFormField('gnss',true);setFormField('radar',false);setFormField('lidar',false);setFormField('camera',false)}else{setFormField('gnss',false);setFormField('radar',true);setFormField('lidar',true);setFormField('camera',true)}
 if(idx===11){setFormField('customState',true)}else setFormField('customState',false);
 buildState();
});
$('applySettings').addEventListener('click',buildState);$('reset').addEventListener('click',buildState);
$('defaults').addEventListener('click',()=>{for(const [id,v] of Object.entries(defaultForm))setFormField(id,v);$('scenario').value='0';buildState()});
$('playPause').addEventListener('click',()=>{const s=state.s;if(s.docked||s.collision){setMessage('Mission ended. Use Reset to start a new attempt.',true);return}state.run=!state.run;$('playPause').textContent=state.run?'⏸ PAUSE':'▶ RESUME';addEvent(state.run?'Simulation resumed':'Simulation paused')});
$('stepOnce').addEventListener('click',()=>{if(state.run||state.s.docked||state.s.collision)return;const dt=state.s.cfg.physDt;for(let t=0;t<1-1e-8;t+=dt){physicsStep(Math.min(dt,1-t));if(state.s.docked||state.s.collision)break}updateUI(true);render()});
$('abort').addEventListener('click',()=>{if(state.s.docked||state.s.collision)return;setMode('hold');state.s.holdGap=Math.max(0,state.s.lastPort.axial);setMessage('ABORT — holding current stand-off distance.');addEvent('ABORT called: approach stopped.','bad')});
$('retreat').addEventListener('click',()=>{if(state.s.docked||state.s.collision)return;setMode('retreat');state.s.burns.forEach(b=>b.canceled=true);setMessage('SAFE RETREAT — commanded to back away along the configured port approach axis.');addEvent('Operator commanded safe retreat','bad');updateBurns()});
$('emergencyCoast').addEventListener('click',()=>{if(state.s.docked||state.s.collision)return;setMode('coast');state.s.burns.forEach(b=>b.canceled=true);state.s.impulse=[0,0,0];setMessage('COAST MODE — all translational commands disabled; orbit perturbations remain.');addEvent('RCS translational commands inhibited');updateBurns()});
$('nextStage').addEventListener('click',()=>{const s=state.s;if(s.docked||s.collision)return;s.stage=Math.min(waypoints.length-1,s.stage+1);s.reached=false;makeWaypoints();if(s.mode!=='auto')setMode('auto');addEvent('Proceed to '+waypoints[s.stage].name)});
$('modeSwitch').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{if(!state.s.docked&&!state.s.collision)setMode(b.dataset.mode)}));
$('settingTabs').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('#settingTabs button').forEach(n=>n.classList.toggle('active',b===n));document.querySelectorAll('.settingsGroup').forEach(n=>n.classList.toggle('active',n.dataset.pane===b.dataset.tab))}));
$('viewTabs').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{state.view=b.dataset.view;document.querySelectorAll('#viewTabs button').forEach(n=>n.classList.toggle('active',n===b));$('sceneLegend').style.display=state.view==='plots'?'none':'flex';document.querySelector('.hud').style.display=state.view==='plots'?'none':'flex';render()}));
$('clearLog').addEventListener('click',()=>{state.log=[];drawEvents()});
$('recenter').addEventListener('click',()=>{state.yaw=.52;state.pitch=.3;state.zoom=1;state.autoFit=true;render()});
function setManual(axis,sign){
 if(mc.running||state.s?.mode!=='manual'||state.s.docked||state.s.collision)return false;
 state.manual[axis]=sign;
 return true;
}
function releaseManual(axis,sign){if(state.manual[axis]===sign)state.manual[axis]=0}
const heldKeys=new Set();
function clearManualInputs(){
 heldKeys.clear();
 state.manual=[0,0,0];
 if(state.s)state.s.manual=state.manual;
 document.querySelectorAll('.thrbtn.held').forEach(button=>button.classList.remove('held'));
}
document.querySelectorAll('.thrbtn').forEach(b=>{
 const axis=+b.dataset.axis,sign=+b.dataset.sign;
 const on=()=>{if(setManual(axis,sign))b.classList.add('held')};
 const off=()=>{releaseManual(axis,sign);b.classList.remove('held')};
 b.addEventListener('pointerdown',e=>{if(e.button!==0)return;b.focus();b.setPointerCapture(e.pointerId);on()});
 for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])b.addEventListener(event,off);
 b.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();if(!e.repeat)on()}});
 b.addEventListener('keyup',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();off()}});
});
const keys={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowUp:[1,1],ArrowDown:[1,-1],KeyE:[2,1],KeyQ:[2,-1]};
window.addEventListener('keydown',e=>{
 if(mc.running||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('button,a,input,select,textarea,summary,[contenteditable]'))return;
 if(keys[e.code]&&setManual(...keys[e.code])){e.preventDefault();heldKeys.add(e.code)}
 else if(e.code==='Space'&&!e.repeat){e.preventDefault();$('playPause').click()}
});
window.addEventListener('keyup',e=>{if(heldKeys.delete(e.code)){e.preventDefault();releaseManual(...keys[e.code])}});
window.addEventListener('blur',clearManualInputs);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearManualInputs()});
let cameraMove=null;
canvas.addEventListener('pointerdown',e=>{cameraMove={x:e.clientX,y:e.clientY,yaw:state.yaw,pitch:state.pitch};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!cameraMove)return;state.yaw=cameraMove.yaw+(e.clientX-cameraMove.x)*.008;state.pitch=clamp(cameraMove.pitch+(e.clientY-cameraMove.y)*.008,-1.45,1.45)});
for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>{cameraMove=null});
canvas.addEventListener('wheel',e=>{e.preventDefault();state.zoom=clamp(state.zoom*Math.exp(-e.deltaY*.001),.15,12);state.autoFit=false},{passive:false});
function saveBlob(data,filename,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
$('exportCsv').addEventListener('click',()=>{
 const rows=[['sim_time_s','range_m','port_gap_m','closing_speed_m_s','r_m','t_m','n_m','vr_m_s','vt_m_s','vn_m_s','fuel_kg','attitude_error_deg','nav_sigma_m','delta_v_m_s']];
 for(const h of state.plotHistory)rows.push([h.t,h.range,h.gap,h.closing,...h.p,...h.rv,h.fuel,h.att,h.nav,h.dv].map(x=>Number(x).toPrecision(10)));
 saveBlob(rows.map(row=>row.join(',')).join('\n'),'rendezvous_telemetry.csv','text/csv;charset=utf-8');addEvent('Telemetry CSV exported')
});
$('exportJson').addEventListener('click',()=>{const obj={simulator:'ORBITAL R&D LAB · HTML 2.0',units:'SI',reference:'RTN R-out / T-prograde / N-orbit-normal, right-handed',quaternion:'scalar-first Hamilton q_body_to_ECI',mission:scenarios[state.s.idx].name,scenario_index:state.s.idx,configuration:state.s.cfg,simulation_time_s:state.s.t,mission_stage:state.s.stage,maneuver_plan:state.s.burns};saveBlob(JSON.stringify(obj,null,2),'rendezvous_settings.json','application/json');addEvent('Settings JSON exported')});
$('takeSnapshot').addEventListener('click',()=>{try{const link=document.createElement('a');link.download='rendezvous_scene.png';link.href=canvas.toDataURL('image/png');link.click()}catch(e){addEvent('Screenshot not supported by this browser','bad')}});

function updateBurns(){const s=state.s;if(!s)return;const pending=s.burns.filter(b=>!b.finished&&!b.canceled);$('burnStatus').textContent=pending.length?pending.map(b=>'T+'+fmt(b.start,1)+'–'+fmt(b.end,1)+'s · RTN ΔV '+b.dv.map(x=>fmt(x,3)).join('/')+' m/s').join(' | '):'No active or queued burns.'}
$('scheduleBurn').addEventListener('click',()=>{const s=state.s;if(s.docked||s.collision)return;const delay=clamp(num('burnDelay'),0,86400),duration=clamp(num('burnDuration'),1,3600),dv=[num('burnR'),num('burnT'),num('burnN')];if(!dv.every(Number.isFinite)||mag(dv)<1e-8){setMessage('Enter a nonzero, finite RTN maneuver vector.',true);return}const start=s.t+delay;s.burns.push({start,end:start+duration,dv,started:false,finished:false,canceled:false});addEvent('Finite maneuver scheduled for T+'+fmt(start,1)+' s');updateBurns()});
$('cancelBurns').addEventListener('click',()=>{state.s.burns.forEach(b=>b.canceled=true);updateBurns();addEvent('All planned maneuvers canceled')});
$('targetImpulse').addEventListener('click',()=>{const s=state.s;if(s.docked||s.collision)return;const dv=num('targetDV');if(!Number.isFinite(dv)||Math.abs(dv)>10)return;const f=relativeTruth(s).f;s.tgt.v=add(s.tgt.v,rtnToEci([0,dv,0],f));addEvent('TARGET: ideal instantaneous +T ΔV = '+fmt(dv,4)+' m/s; unmodeled target engine','bad');setMessage('Target trajectory changed — chaser must re-acquire relative guidance.')});
$('exportBurns').addEventListener('click',()=>saveBlob(JSON.stringify({units:'SI',burns:state.s.burns},null,2),'maneuver_plan.json','application/json'));
$('importJson').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!data.configuration||typeof data.configuration!=='object')throw Error('configuration property missing');for(const key of Object.keys(defaultForm)){if(Object.hasOwn(data.configuration,key))setFormField(key,data.configuration[key])}if(Number.isInteger(data.scenario_index)&&data.scenario_index>=0&&data.scenario_index<scenarios.length)$('scenario').value=String(data.scenario_index);buildState();addEvent('Imported parameter configuration; model restarted','good')}catch(error){setMessage('Could not import settings: '+error.message,true)}e.target.value='' });
$('report').addEventListener('click',()=>{const s=state.s,r=s.lastRel,p=s.lastPort,summary={application:'ORBITAL R&D LAB 2.0',scenario:scenarios[s.idx].name,result:s.docked?'DOCKED':s.collision?'CONTACT FAULT':'IN PROGRESS',simulation_time_s:s.t,relative_state_RTN:{position_m:r.p,velocity_m_s:r.v},port_gap_m:p.gap,port_lateral_error_m:p.lateral,port_closing_m_s:p.closing,attitude_error_deg:p.angle,propellant_remaining_kg:s.ch.fuel,delta_v_m_s:s.deltaV,nav_position_sigma_m:navSigma(s),nav_attitude_error_deg:attitudeEstimateError(s),sensor_updates:s.nav.updates,dropouts:s.nav.dropouts,events:state.log,parameters:s.cfg};saveBlob(JSON.stringify(summary,null,2),'rendezvous_mission_report.json','application/json');addEvent('Mission report exported')});
const mc={running:false,cancel:false,results:[]};
$('stopMC').addEventListener('click',()=>{mc.cancel=true;$('stopMC').disabled=true});
$('mcExport').addEventListener('click',()=>{if(!mc.results.length)return;const cols=['trial','seed','status','t_s','gap_m','closing_m_s','delta_v_m_s','fuel_kg','nav_sigma_m'];saveBlob([cols.join(','),...mc.results.map(r=>cols.map(k=>r[k]).join(','))].join('\n'),'rendezvous_monte_carlo.csv','text/csv')});
$('runMC').addEventListener('click',async()=>{
 if(mc.running)return;
 mc.running=true;mc.cancel=false;
 const trials=clamp(Math.round(+($('mcTrials').value)||10),1,50),posSig=Math.max(0,num('mcPos')),velSig=Math.max(0,num('mcVel')),stopAt=clamp(num('mcDuration'),10,3600);
 const old={s:state.s,run:state.run,history:state.history,plotHistory:state.plotHistory,log:state.log,stepCounter:state.stepCounter,accum:state.accum,viewTarget:state.viewTarget,autoFit:state.autoFit,rng,playLabel:$('playPause').textContent,stopped:document.body.classList.contains('stopped')};
 const controls=[...document.querySelectorAll('body > header :is(button,select,input), .container :is(button,select,input,textarea)')].filter(control=>!control.disabled&&control.id!=='stopMC');
 controls.forEach(control=>{control.disabled=true});$('stopMC').disabled=false;
 clearManualInputs();state.run=false;mc.results=[];$('mcResults').textContent='';
 let trial=0,steps=0,trialState=null;const originalCfg=state.s.cfg,scenarioIdx=state.s.idx;
 const restore=()=>{state.s=old.s;state.run=old.run;state.history=old.history;state.plotHistory=old.plotHistory;state.log=old.log;state.stepCounter=old.stepCounter;state.accum=old.accum;state.viewTarget=old.viewTarget;state.autoFit=old.autoFit;rng=old.rng;clearManualInputs();mc.running=false;controls.forEach(control=>{control.disabled=false});$('stopMC').disabled=true;$('playPause').textContent=old.playLabel;document.body.classList.toggle('stopped',old.stopped);drawEvents();updateUI(true)};
 try{
 while(trial<trials&&!mc.cancel){
  if(!trialState){trialState=initializeState({...originalCfg,seed:originalCfg.seed+trial+1},scenarioIdx);
   const f=relativeTruth(trialState).f;trialState.ch.r=add(trialState.ch.r,rtnToEci([gauss()*posSig,gauss()*posSig,gauss()*posSig],f));trialState.ch.v=add(trialState.ch.v,rtnToEci([gauss()*velSig,gauss()*velSig,gauss()*velSig],f));const truth=relativeTruth(trialState);buildFilter(trialState,truth);trialState.lastRel=truth;trialState.lastPort=portState(trialState,truth);steps=0;
  }
  let batch=0;while(batch<180&&trialState.t<stopAt&&!trialState.docked&&!trialState.collision){physicsStep(trialState.cfg.physDt);steps++;batch++}
  if(trialState.t>=stopAt||trialState.docked||trialState.collision){mc.results.push({trial:trial+1,seed:trialState.cfg.seed,status:trialState.docked?'DOCKED':trialState.collision?'COLLISION':'TIMEOUT',t_s:trialState.t.toFixed(1),gap_m:trialState.lastPort.gap.toFixed(4),closing_m_s:trialState.lastPort.closing.toFixed(5),delta_v_m_s:trialState.deltaV.toFixed(5),fuel_kg:trialState.ch.fuel.toFixed(3),nav_sigma_m:navSigma(trialState).toFixed(4)});trial++;trialState=null}
  const wins=mc.results.filter(r=>r.status==='DOCKED').length;
  $('mcStatus').textContent='Campaign '+trial+'/'+trials+' complete · '+wins+' docked'+(trialState?' · trial running T+'+fmt(trialState.t,0)+'s':'');
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 const success=mc.results.filter(r=>r.status==='DOCKED').length,fail=mc.results.filter(r=>r.status==='COLLISION').length;
 $('mcStatus').textContent=`${mc.cancel?'Stopped. ':''}${trial} of ${trials} trials · ${success} docked · ${fail} collisions · ${trial-success-fail} timed out`;
 const dVs=mc.results.map(r=>+r.delta_v_m_s).sort((a,b)=>a-b),mid=Math.floor(dVs.length/2);
 const median=dVs.length%2?dVs[mid]:(dVs[mid-1]+dVs[mid])/2;
 $('mcResults').textContent=trial?'Median ΔV: '+fmt(median,4)+' m/s\n'+mc.results.map(r=>'#'+r.trial+' '+r.status.padEnd(9)+' T+'+fmt(+r.t_s,1)+'s  gap '+fmt(+r.gap_m,2)+'m').join('\n'):'No completed trials.';
 }catch(error){$('mcStatus').textContent='Campaign error: '+error.message;console.error('Monte Carlo',error)}finally{restore()}
});
function selfChecks(){const results=[];const assert=(name,fn)=>{try{if(!fn())throw Error('value mismatch');results.push({name,pass:true})}catch(e){results.push({name,pass:false,error:String(e)})}};
 assert('Hamilton +90° about Z sends body X to inertial Y',()=>mag(sub(rot(quatAxis([0,0,1],Math.PI/2),[1,0,0]),[0,1,0]))<1e-12);
 assert('Frame is right-handed and orthonormal',()=>{const f=frame([RE+400e3,0,0],[0,6000,4200]);return dot(cross(f.er,f.et),f.en)>.999999999&&Math.abs(dot(f.er,f.et))<1e-12});
 assert('Body basis quaternion roundtrip',()=>{const f=frame([RE+400e3,0,0],[0,6000,4200]),q=quatBasis(f.et,mul(f.er,-1),f.en);return mag(sub(rot(q,[1,0,0]),f.et))<1e-12&&mag(sub(rot(q,[0,1,0]),mul(f.er,-1)))<1e-12});
 assert('RTN state -> ECI -> RTN invertible',()=>{const f=frame([RE+400e3,0,0],[0,6000,4200]),a=[23,-120,14],b=[-.12,.01,.002],y=toInertial(a,b,f),r0={tgt:{r:f.r,v:f.v},ch:{r:y.r,v:y.v}};const v=relativeTruth(r0);return mag(sub(v.p,a))<1e-8&&mag(sub(v.v,b))<1e-11});
 assert('Approach axis and goal matching for R-bar',()=>{const c={approachAxis:'-R',targetPort:1.6,chaserPort:1.2},f=frame([RE+400e3,0,0],[0,7500,0]);return mag(sub(goalRtn(c,f,10),[-12.8,0,0]))<1e-9});
 assert('Earth surface gravity near 9.8 m/s²',()=>Math.abs(mag(gravity([RE,0,0],[0,0,0],500,{j2:false,drag:false},8))-9.798)<.02);
 return results;
}
window.RendezvousLab={get state(){return state.s},get config(){return state.s.cfg},get history(){return state.plotHistory},prediction:predictedCPA,step:physicsStep,reset:buildState,setMode,tests:selfChecks};
let lastHudTime=0;
function animation(ts){if(!state.lastFrame)state.lastFrame=ts;const real=clamp((ts-state.lastFrame)/1000,0,.075);state.lastFrame=ts;
 if(state.run){state.accum+=real*state.warp;let n=0;const dt=state.s.cfg.physDt;while(state.accum>=dt&&n<800&&state.run){physicsStep(dt);state.accum-=dt;n++}if(n===800)state.accum=Math.min(state.accum,dt*30)}
 if(ts-lastHudTime>170){updateUI();lastHudTime=ts}render();requestAnimationFrame(animation)
}
window.addEventListener('resize',render);
buildState();
const initialChecks=selfChecks();if(initialChecks.some(t=>!t.pass)){console.error('Simulator self-check failed',initialChecks);addEvent('WARNING: a physics convention self-check failed','bad')}else console.info('Rendezvous simulator self-checks:',initialChecks);
requestAnimationFrame(animation);
