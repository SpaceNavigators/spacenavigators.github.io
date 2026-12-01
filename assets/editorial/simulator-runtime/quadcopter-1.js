
'use strict';
(()=>{
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const v3=(x=0,y=0,z=0)=>[x,y,z];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mag=a=>Math.hypot(a[0],a[1],a[2]);
const norm=a=>scale(a,1/(mag(a)||1));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const qmul=(a,b)=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
const qrot=(q,v)=>{let u=[q[1],q[2],q[3]],t=scale(cross(u,v),2);return add(v,add(scale(t,q[0]),cross(u,t)))};
const inverseRot=(q,v)=>qrot([q[0],-q[1],-q[2],-q[3]],v);
const fromEuler=(r,p,y)=>{let a=Math.cos(r/2),b=Math.sin(r/2),c=Math.cos(p/2),d=Math.sin(p/2),e=Math.cos(y/2),f=Math.sin(y/2);return [a*c*e+b*d*f,b*c*e-a*d*f,a*d*e+b*c*f,a*c*f-b*d*e]};
function euler(q){let [w,x,y,z]=q;return [Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y)),Math.asin(clamp(2*(w*y-z*x),-1,1)),Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z))]}
function quatAxes(b1,b2,b3){const m00=b1[0],m01=b2[0],m02=b3[0],m10=b1[1],m11=b2[1],m12=b3[1],m20=b1[2],m21=b2[2],m22=b3[2];let q;if(m00+m11+m22>0){let s=Math.sqrt(1+m00+m11+m22)*2;q=[s/4,(m21-m12)/s,(m02-m20)/s,(m10-m01)/s]}else if(m00>m11&&m00>m22){let s=Math.sqrt(1+m00-m11-m22)*2;q=[(m21-m12)/s,s/4,(m01+m10)/s,(m02+m20)/s]}else if(m11>m22){let s=Math.sqrt(1+m11-m00-m22)*2;q=[(m02-m20)/s,(m01+m10)/s,s/4,(m12+m21)/s]}else{let s=Math.sqrt(1+m22-m00-m11)*2;q=[(m10-m01)/s,(m02+m20)/s,(m12+m21)/s,s/4]}return norm4(q)}
function norm4(q){let n=Math.hypot(...q)||1;return q.map(x=>x/n)}
function qdesired(acc,yaw){let z=norm([acc[0],acc[1],9.81+acc[2]]),heading=[Math.cos(yaw),Math.sin(yaw),0],y=norm(cross(z,heading)),x=cross(y,z);return quatAxes(x,y,z)}
const format=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
const settings={mission:'hover',pilotMode:'assisted',controller:'pid',height:4,radius:5,speed:2,faceTravel:false,showPath:true,showTrail:true,mass:1.4,arm:.31,twr:2.8,inertia:1,motorLag:.07,drag:.35,wind:1,windDir:40,gust:.4,noise:.025,obstacles:false,geofence:true,timeScale:1,gain:1,camera:'orbit'};
const specs={height:[v=>format(v,1)+' m'],radius:[v=>format(v,1)+' m'],speed:[v=>format(v,2)+' m/s'],mass:[v=>format(v,2)+' kg'],arm:[v=>format(v,2)+' m'],twr:[v=>format(v,1)+'×'],inertia:[v=>format(v,1)+'×'],motorLag:[v=>format(v,3)+' s'],drag:[v=>format(v,2)],wind:[v=>format(v,2)+' m/s'],windDir:[v=>format(v,0)+'°'],gust:[v=>format(v,2)+' m/s'],noise:[v=>format(v,3)+' m'],timeScale:[v=>format(v,2)+'×'],gain:[v=>format(v,1)+'×']};
const examples={
 pd:`// Custom guidance law — position + velocity feedback\n// state: {pos:[x,y,z],vel:[vx,vy,vz],q:[w,x,y,z],\n//         omega:[wx,wy,wz],euler:[roll,pitch,yaw],time,motors}\n// target: {pos:[x,y,z],vel:[vx,vy,vz],acc:[ax,ay,az],yaw}\n// params: {mass,gravity,arm,maxMotorThrust,gain}\n// dt: fixed integration time step (seconds)\n// helpers: {clamp,wrap}\nconst kp = [2.6, 2.6, 3.5];\nconst kd = [2.7, 2.7, 3.0];\nconst a = [0, 0, 0];\nfor (let i = 0; i < 3; i++) {\n  const positionError = target.pos[i] - state.pos[i];\n  const velocityError = target.vel[i] - state.vel[i];\n  a[i] = target.acc[i] + params.gain *\n    (kp[i] * positionError + kd[i] * velocityError);\n}\nreturn {ax:a[0], ay:a[1], az:a[2], yaw:target.yaw};`,
 soft:`// Lower-gain tracking; useful for observing wind-induced errors.\nconst P = 1.15, D = 1.65;\nlet a = target.pos.map((p,i)=>\n  target.acc[i] + P*(p-state.pos[i]) +\n  D*(target.vel[i]-state.vel[i]));\nreturn {ax:a[0],ay:a[1],az:a[2],yaw:target.yaw};`,
 motors:`// DIRECT MOTOR MODE (open loop — NOT position stabilized).\n// Motor indices: 0=front-left, 1=front-right,\n//                2=rear-right, 3=rear-left.\n// Motor values are normalized SPEEDS (0..1); thrust ∝ speed².\n// This sample commands nominal hover thrust at level attitude.\nconst hoverSpeed = Math.sqrt(\n  params.mass * params.gravity / (4*params.maxMotorThrust)\n);\nreturn {motors:[hoverSpeed,hoverSpeed,hoverSpeed,hoverSpeed]};`};
$('codeEditor').value=examples.pd;
let userCode=null,codeActive=false;
const obstacles=[[5,4,.8,2.2],[-4,-5,1.05,3.0],[-7,7,.75,2.6],[8,-7,.65,3]];
const keys=new Set();const sticks={lx:0,ly:0,rx:0,ry:0};
let state,run=true,crashed='',landing=null,history=[],drawTrail=[],sampleClock=0,missionTime=0,integrals=[0,0,0],lastFrame=0,accum=0,lastHud=0,camYaw=-2.2,camPitch=.48,camDistance=17,camFocus=[0,0,2.2],draggingCamera=null,camTouchPinch=null;
function makeState(){return {p:[0,0,0],v:[0,0,0],q:[1,0,0,0],w:[0,0,0],motors:[0,0,0,0],commands:[0,0,0,0],battery:100,time:0,manualHeight:settings.height,manualYaw:0,reference:{pos:[0,0,0],vel:[0,0,0],acc:[0,0,0],yaw:0},err:0,groundContact:true}}
function reset(){state=makeState();missionTime=0;landing=null;crashed='';integrals=[0,0,0];sampleClock=0;history=[];drawTrail=[];accum=0;run=true;setRunUI();updateManualUI();status('Ready · guidance engaged');}
let noticeUntil=0;
function status(message){
 noticeUntil=performance.now()+3500;
 $('alertText').textContent=message;
}
function setRunUI(){ $('runBtn').textContent=run?'Pause':'Resume';$('runBtn').classList.toggle('primary',run);$('statusText').textContent=crashed?'FAULT':(run?'FLYING':'PAUSED');$('statusDot').style.background=crashed?'#e78377':(run?'#81bea4':'#e6b15a');}
function flightPlan(t){const h=settings.height,r=settings.radius,spd=settings.speed,fade=smooth((t-1.4)/3.1),tau=Math.max(0,t-4.0),ang=spd*tau/Math.max(r,1),alt=h*smooth(t/4);let x=0,y=0,z=alt;
 switch(settings.mission){
 case 'circle':{x=fade*r*Math.sin(ang);y=fade*r*(1-Math.cos(ang));break}
 case 'eight':{x=fade*r*Math.sin(ang);y=fade*.65*r*Math.sin(2*ang);break}
 case 'square':{let side=2*r,period=4*side/spd,f=((tau%period)+period)%period/period*4;const a=[-r,-r],b=[r,-r],c=[r,r],d=[-r,r],pts=[a,b,c,d,a];let i=Math.floor(f)%4,frac=f%1;let xp=lerp(pts[i][0],pts[i+1][0],frac),yp=lerp(pts[i][1],pts[i+1][1],frac);x=fade*(xp+r);y=fade*(yp+r);break}
 case 'helix':{x=fade*r*Math.sin(ang);y=fade*r*(1-Math.cos(ang));z=alt+fade*clamp(tau*.2,0,5);break}
 case 'waypoints':{const pts=[[0,0],[r,0],[r,r],[-r,r],[-r,-r],[0,0]],leg=2*r/spd,idx=Math.floor(tau/leg)%pts.length,frac=smooth((tau%leg)/leg);let p1=pts[idx],p2=pts[(idx+1)%pts.length];x=fade*lerp(p1[0],p2[0],frac);y=fade*lerp(p1[1],p2[1],frac);break}
 case 'takeoff':{if(t>13)z=h*(1-smooth((t-13)/6));break}
 }return [x,y,z]
}
function referenceAt(t){if(landing){let f=smooth((t-landing.t0)/landing.duration);return {pos:[landing.origin[0],landing.origin[1],lerp(landing.origin[2],.06,f)],vel:[0,0,0],acc:[0,0,0],yaw:landing.yaw}}
 const dt=.045,p=flightPlan(t),p0=flightPlan(Math.max(0,t-dt)),p1=flightPlan(t+dt);let vel=scale(sub(p1,p0),1/(t<dt?t+dt:2*dt)),acc=scale(add(sub(p1,scale(p,2)),p0),1/(dt*dt));if(t<.15)acc=[0,0,0];let yaw=settings.faceTravel&&Math.hypot(vel[0],vel[1])>.25?Math.atan2(vel[1],vel[0]):0;return {pos:p,vel,acc,yaw}
}
function inputControls(){const input=(lo,hi,neg,pos)=>clamp(sticks[lo]+((keys.has(pos)?1:0)-(keys.has(neg)?1:0)), -1,1);return {lx:input('lx',null,'KeyQ','KeyE'),ly:input('ly',null,'KeyF','KeyR'),rx:input('rx',null,'KeyA','KeyD'),ry:input('ry',null,'KeyS','KeyW')}}
function manualRef(dt){let input=inputControls(),yaw=state.manualYaw;state.manualYaw=wrap(yaw+input.lx*1.35*dt);const speed=settings.speed*1.3;const f=input.ry*speed,side=-input.rx*speed;
 const c=Math.cos(yaw),s=Math.sin(yaw),vel=[c*f-s*side,s*f+c*side,0];state.manualHeight=clamp(state.manualHeight+input.ly*2*dt,0,18);
 return {pos:[state.p[0],state.p[1],state.manualHeight],vel,acc:[0,0,0],yaw:state.manualYaw};
}
function params(){const m=settings.mass,L=settings.arm;return {mass:m,gravity:9.81,arm:L,maxMotorThrust:m*9.81*settings.twr/4,gain:settings.gain}}
function measured(){let n=settings.noise,t=state.time;const wave=i=>Math.sin(23.3*t+7.1*i)*.64+Math.sin(42.73*t+9.83*i)*.36;
 return {pos:state.p.map((x,i)=>x+n*wave(i)),vel:state.v.map((x,i)=>x+n*1.7*wave(i+5)),q:state.q.slice(),omega:state.w.map((x,i)=>x+n*.12*wave(i+9)),euler:euler(state.q),motors:state.motors.slice(),time:state.time};
}
function lqrGain(qpos,qvel,r){const d=.02,A=[[1,d],[0,1]],B=[.5*d*d,d];let P=[[qpos,0],[0,qvel]];for(let k=0;k<22000;k++){let PA=[[P[0][0],P[0][0]*d+P[0][1]],[P[1][0],P[1][0]*d+P[1][1]]];let AtPA=[[PA[0][0],PA[0][1]],[d*PA[0][0]+PA[1][0],d*PA[0][1]+PA[1][1]]];let pb=[P[0][0]*B[0]+P[0][1]*B[1],P[1][0]*B[0]+P[1][1]*B[1]];let bpb=r+B[0]*pb[0]+B[1]*pb[1];let bpA=[B[0]*PA[0][0]+B[1]*PA[1][0],B[0]*PA[0][1]+B[1]*PA[1][1]];
 let NP=[[AtPA[0][0]-bpA[0]*bpA[0]/bpb+qpos,AtPA[0][1]-bpA[0]*bpA[1]/bpb],[AtPA[1][0]-bpA[1]*bpA[0]/bpb,AtPA[1][1]-bpA[1]*bpA[1]/bpb+qvel]];
 if(Math.abs(NP[0][0]-P[0][0])<1e-9&&Math.abs(NP[1][1]-P[1][1])<1e-9){P=NP;break}P=NP;
 }let pb=[P[0][0]*B[0]+P[0][1]*B[1],P[1][0]*B[0]+P[1][1]*B[1]],den=r+B[0]*pb[0]+B[1]*pb[1];return [(pb[0])/den,(pb[0]*d+pb[1])/den]
}
const klqr=[lqrGain(9,3,1.2),lqrGain(9,3,1.2),lqrGain(12,5,1.4)];
function accelerationGuidance(m,target,dt){let a=[0,0,0],gain=settings.gain;
 for(let i=0;i<3;i++){let ep=target.pos[i]-m.pos[i],ev=target.vel[i]-m.vel[i];if(settings.mission==='manual'){ep=i===2?ep:0}
 let prop,deriv,integ;
 if(settings.controller==='pid'){integrals[i]=clamp(integrals[i]+ep*dt,-2,2);prop=(i===2?3.4:2.5)*ep;deriv=(i===2?3.1:2.8)*ev;integ=.38*integrals[i]}
 else if(settings.controller==='pd'){prop=(i===2?2.7:1.8)*ep;deriv=(i===2?2.4:2.2)*ev;integ=0}
 else {prop=klqr[i][0]*ep;deriv=klqr[i][1]*ev;integ=0}
 a[i]=target.acc[i]+gain*(prop+deriv+integ);
 }return a
}
function inertia(){let m=settings.mass,L=settings.arm,k=settings.inertia;return [m*L*L*.28*k,m*L*L*.28*k,m*L*L*.49*k]}
function controlTorques(qD){let b1=qrot(state.q,[1,0,0]),b2=qrot(state.q,[0,1,0]),b3=qrot(state.q,[0,0,1]),d1=qrot(qD,[1,0,0]),d2=qrot(qD,[0,1,0]),d3=qrot(qD,[0,0,1]);let err=inverseRot(state.q,scale(add(add(cross(b1,d1),cross(b2,d2)),cross(b3,d3)),.5));let I=inertia(),g=settings.gain;return err.map((x,i)=>I[i]*(g*(i===2?14:29)*x-(i===2?7:10)*state.w[i]));
}
const spin=[1,-1,1,-1],sx=[1,1,-1,-1],sy=[1,-1,-1,1];
function mix(total,tau){let L=settings.arm/Math.sqrt(2),cyaw=.022;let thrust=[0,1,2,3].map(i=>total/4 + sy[i]*tau[0]/(4*L) - sx[i]*tau[1]/(4*L) + spin[i]*tau[2]/(4*cyaw));let max=params().maxMotorThrust;return thrust.map(x=>Math.sqrt(clamp(x/max,0,1)));}
function flightControl(dt){let target=settings.mission==='manual'?manualRef(dt):referenceAt(missionTime);state.reference=target;let meas=measured();let cmd;if(settings.controller==='custom'){
  if(!userCode){cmd=accelerationGuidance(meas,target,dt);}
  else try{let out=userCode(meas,target,params(),dt,{clamp,wrap});if(!out||typeof out!=='object')throw Error('Controller must return an object');if(Array.isArray(out.motors)){
    if(out.motors.length!==4||out.motors.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('motors must be an array of 4 finite numbers');
    return out.motors.map(x=>clamp(x,0,1));
  }
  cmd=[out.ax,out.ay,out.az];if(cmd.some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('Return finite ax, ay, az values');target={...target,yaw:Number.isFinite(out.yaw)?out.yaw:target.yaw};
  }catch(err){run=false;crashed='Controller error';setRunUI();status('Custom code fault: '+err.message);return [0,0,0,0]}
 }else cmd=accelerationGuidance(meas,target,dt);
 if(settings.mission==='manual'&&settings.pilotMode==='attitude'){
  let c=inputControls(),qD=fromEuler(c.rx*.43,c.ry*.43,state.manualYaw),torque=controlTorques(qD);let hover=Math.sqrt(1/settings.twr);let motorSpeed=clamp(hover*(1+c.ly*.7),0,1);let collective=4*params().maxMotorThrust*motorSpeed*motorSpeed;return mix(collective,torque);
 }
 let hor=Math.hypot(cmd[0],cmd[1]);if(hor>6.5){cmd[0]*=6.5/hor;cmd[1]*=6.5/hor}cmd[2]=clamp(cmd[2],-6.4,7.2);
 let yaw=target.yaw;let thrustVec=[cmd[0],cmd[1],Math.max(1.5,9.81+cmd[2])];let force=mag(thrustVec)*settings.mass;const qD=qdesired(cmd,yaw);return mix(force,controlTorques(qD));
}
function collisionCheck(){if(state.p[2]<=.005){state.p[2]=0;if(state.v[2]<0)state.v[2]=0;if(Math.hypot(state.v[0],state.v[1])>.1){state.v[0]*=.98;state.v[1]*=.98}state.groundContact=true}else state.groundContact=false;
 if(settings.geofence&&Math.hypot(state.p[0],state.p[1])>24){crashed='Geofence breach';run=false;status('Geofence breach (24 m): simulation halted. Reset to try again.');setRunUI()}
 if(settings.obstacles)for(const [x,y,r,h] of obstacles){if(Math.hypot(state.p[0]-x,state.p[1]-y)<r+settings.arm*.5&&state.p[2]<h+.12){crashed='Obstacle collision';run=false;status('Obstacle contact detected: reset to retry.');setRunUI();break}}
}
const DT=.01;
function integrate(dt){if(!run||crashed)return;
 missionTime+=dt;state.time+=dt;
 let motors=flightControl(dt);if(!run)return;state.commands=motors;
 // Independent first-order motor-speed dynamics.
 let lag=settings.motorLag;for(let i=0;i<4;i++)state.motors[i]+=clamp(dt/lag,0,1)*(motors[i]-state.motors[i]);
 let p=params(),T=state.motors.map(u=>p.maxMotorThrust*u*u),total=T.reduce((a,b)=>a+b,0),L=settings.arm/Math.sqrt(2);
 let torque=[0,0,0];for(let i=0;i<4;i++){torque[0]+=sy[i]*L*T[i];torque[1]-=sx[i]*L*T[i];torque[2]+=spin[i]*.022*T[i]}
 let I=inertia(),w=state.w;let crossInertia=[(I[2]-I[1])*w[1]*w[2],(I[0]-I[2])*w[0]*w[2],(I[1]-I[0])*w[0]*w[1]];
 for(let i=0;i<3;i++)w[i]+=dt*(torque[i]-crossInertia[i]-.0008*w[i])/I[i];
 // Semi-implicit quaternion integration; angular velocity is body-frame.
 let dq=qmul(state.q,[0,w[0],w[1],w[2]]);state.q=norm4(state.q.map((x,i)=>x+.5*dt*dq[i]));
 let dir=settings.windDir*Math.PI/180,base=[Math.cos(dir)*settings.wind,Math.sin(dir)*settings.wind,0];let g=settings.gust,t=state.time;
 let wind=add(base,[g*(.62*Math.sin(.73*t)+.32*Math.sin(1.67*t+.8)),g*(.64*Math.sin(.43*t+2.1)+.32*Math.cos(1.89*t)),g*.12*Math.sin(1.3*t)]);
 let vrel=sub(state.v,wind),dr=-settings.drag*mag(vrel);let grav=[0,0,-9.81];let accel=add(add(scale(qrot(state.q,[0,0,total]),1/settings.mass),grav),scale(vrel,dr/settings.mass));
 for(let i=0;i<3;i++){state.v[i]+=accel[i]*dt;state.p[i]+=state.v[i]*dt}
 collisionCheck();let duty=state.motors.reduce((a,u)=>a+u*u*u,0)/4;state.battery=clamp(state.battery-(.06+.24*duty)*dt,0,100);
 state.err=mag(sub(state.reference.pos,state.p));sampleClock+=dt;
 if(sampleClock>=.08){sampleClock=0;history.push({t:state.time,x:state.p[0],y:state.p[1],z:state.p[2],vx:state.v[0],vy:state.v[1],vz:state.v[2],targetZ:state.reference.pos[2],err:state.err,roll:euler(state.q)[0],pitch:euler(state.q)[1],yaw:euler(state.q)[2],m0:state.motors[0],m1:state.motors[1],m2:state.motors[2],m3:state.motors[3]});if(history.length>9000)history.shift();drawTrail.push(state.p.slice());if(drawTrail.length>3000)drawTrail.shift()}
 if(settings.mission==='takeoff'&&missionTime>19.5&&state.p[2]<.12&&Math.abs(state.v[2])<.2){run=false;status('Mission complete · controlled landing achieved.');setRunUI()}
 if(landing&&missionTime>landing.t0+landing.duration+3&&state.p[2]<.15){run=false;status('Landing completed.');setRunUI()}
}
function switchMission(val){settings.mission=val;$('mission').value=val;$('quickMission').value=val;reset()}
function updateManualUI(){$('manualBar').classList.toggle('visible',settings.mission==='manual');$('pilotMode').disabled=settings.mission!=='manual';}
function updateSpecs(){const p=params(),I=inertia();$('specThrust').textContent=format(p.maxMotorThrust*4,1)+' N';$('specHover').textContent=format(Math.sqrt(1/settings.twr)*100,1)+'%';$('specInertia').textContent=I.map(x=>format(x,4)).join(' / ')+' kg·m²'}
function allControlsSync(){for(let k in settings){if($(k)){if($(k).type==='checkbox')$(k).checked=settings[k];else $(k).value=settings[k]}}$('quickMission').value=settings.mission;$('camera').value=settings.camera;Object.keys(specs).forEach(k=>{$('o'+k[0].toUpperCase()+k.slice(1)).textContent=specs[k][0](settings[k])});updateSpecs();updateManualUI()}
allControlsSync();
for(let k in specs){$(k).addEventListener('input',e=>{settings[k]=+e.target.value;$('o'+k[0].toUpperCase()+k.slice(1)).textContent=specs[k][0](settings[k]);updateSpecs()})}
['faceTravel','showPath','showTrail','obstacles','geofence'].forEach(k=>{$(k).addEventListener('change',e=>{settings[k]=e.target.checked})});
$('pilotMode').addEventListener('change',e=>settings.pilotMode=e.target.value);
$('mission').addEventListener('change',e=>switchMission(e.target.value));$('quickMission').addEventListener('change',e=>switchMission(e.target.value));
$('controller').addEventListener('change',e=>{settings.controller=e.target.value;integrals=[0,0,0];if(settings.controller==='custom'&&!codeActive){status('Custom controller selected: click Apply controller in the Control tab.')}else status('Controller selected: '+e.target.selectedOptions[0].text)});
$('camera').addEventListener('change',e=>{settings.camera=e.target.value});
$('runBtn').addEventListener('click',()=>{if(crashed){reset();return}run=!run;setRunUI()});
$('resetBtn').addEventListener('click',reset);
$('landBtn').addEventListener('click',()=>{if(landing||crashed)return;landing={t0:missionTime,origin:state.p.slice(),yaw:euler(state.q)[2],duration:6};run=true;setRunUI();status('Holding horizontal position and descending over 6 seconds.')});
const controlTabs=[...document.querySelectorAll('.tab')];
function selectControlTab(activeTab){
 for(const tab of controlTabs){
  const active=tab===activeTab;
  tab.classList.toggle('active',active);
  tab.setAttribute('aria-selected',String(active));
  tab.tabIndex=active?0:-1;
  $('pane-'+tab.dataset.tab).classList.toggle('active',active);
 }
}
for(const tab of controlTabs){
 tab.addEventListener('click',()=>selectControlTab(tab));
 tab.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const index=controlTabs.indexOf(tab),count=controlTabs.length;
  const target=event.key==='Home'?0:event.key==='End'?count-1:(index+(event.key==='ArrowRight'?1:-1)+count)%count;
  selectControlTab(controlTabs[target]);
  controlTabs[target].focus();
 });
}
for(let btn of document.querySelectorAll('[data-preset]'))btn.addEventListener('click',()=>{let s={compact:{mass:.7,arm:.23,twr:3.5,inertia:.8,motorLag:.045,drag:.23},camera:{mass:1.4,arm:.31,twr:2.8,inertia:1,motorLag:.07,drag:.35},heavy:{mass:4.1,arm:.55,twr:1.9,inertia:1.3,motorLag:.13,drag:.7}}[btn.dataset.preset];Object.assign(settings,s);allControlsSync();reset();status('Vehicle preset loaded: '+btn.textContent)});
$('exampleBtn').addEventListener('click',()=>{$('codeEditor').value=examples[$('codeExample').value];$('codeStatus').textContent='Example loaded. Click Apply controller to compile.'});
$('applyCode').addEventListener('click',()=>{try{userCode=new Function('state','target','params','dt','helpers','"use strict";\n'+$('codeEditor').value);let testState=measured(),testTarget=referenceAt(missionTime);let o=userCode(testState,testTarget,params(),.01,{clamp,wrap});if(!o||typeof o!=='object'||(!Array.isArray(o.motors)&&![o.ax,o.ay,o.az].every(Number.isFinite)))throw Error('Return {ax,ay,az,yaw} or {motors:[...]}.');codeActive=true;settings.controller='custom';$('controller').value='custom';$('codeStatus').textContent='✓ Compiled and validated. Custom controller ACTIVE.';$('codeStatus').style.color='#a4d7b8';integrals=[0,0,0];if(crashed){reset()}}catch(err){codeActive=false;userCode=null;$('codeStatus').textContent='Compile / test error: '+err.message;$('codeStatus').style.color='#f1a99d'}});
function getFile(name,mime,data){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:mime}));a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
$('exportCsv').addEventListener('click',()=>{if(!history.length){status('No history yet. Run the simulation to collect samples.');return}let cols=['t','x','y','z','vx','vy','vz','targetZ','err','roll','pitch','yaw','m0','m1','m2','m3'];let csv=[cols.join(','),...history.map(x=>cols.map(c=>Number(x[c]).toFixed(5)).join(','))].join('\n');getFile('rotorlab_flight_telemetry.csv','text/csv',csv)});
$('saveConfig').addEventListener('click',()=>getFile('rotorlab_setup.json','application/json',JSON.stringify({app:'RotorLab',version:1,settings,code:$('codeEditor').value},null,2)));
$('loadConfig').addEventListener('click',()=>$('configFile').click());
$('configFile').addEventListener('change',async e=>{
 const file=e.target.files[0];
 if(!file)return;
 try{
  const setup=JSON.parse(await file.text());
  if(setup.app!=='RotorLab'||!setup.settings)throw Error('Not a RotorLab configuration');
  for(const key of Object.keys(settings)){
   if(!Object.hasOwn(setup.settings,key))continue;
   const value=setup.settings[key],input=$(key);
   if(typeof value!==typeof settings[key])continue;
   if(typeof value==='number'&&Number.isFinite(value))settings[key]=clamp(value,Number(input.min),Number(input.max));
   if(typeof value==='boolean'||(typeof value==='string'&&[...input.options].some(option=>option.value===value)))settings[key]=value;
  }
  if(typeof setup.code==='string')$('codeEditor').value=setup.code;
  codeActive=false;
  userCode=null;
  allControlsSync();
  reset();
  status('Setup loaded. Apply any custom controller before using it.');
 }catch(err){status('Could not load setup: '+err.message);}
 finally{e.target.value='';}
});
function bindStick(id,which){let element=$(id),knob=$(which==='l'?'leftKnob':'rightKnob');let pointer=null;const update=e=>{let rect=element.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2,range=rect.width*.34,dx=e.clientX-cx,dy=cy-e.clientY;let n=Math.hypot(dx,dy),s=n>range?range/n:1;dx*=s;dy*=s;sticks[which+'x']=clamp(dx/range,-1,1);sticks[which+'y']=clamp(dy/range,-1,1);knob.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${-dy}px))`};
 element.addEventListener('pointerdown',e=>{e.preventDefault();pointer=e.pointerId;element.setPointerCapture(pointer);update(e)});element.addEventListener('pointermove',e=>{if(e.pointerId===pointer)update(e)});const end=e=>{if(pointer!==e.pointerId)return;pointer=null;sticks[which+'x']=sticks[which+'y']=0;knob.style.transform='translate(-50%,-50%)'};element.addEventListener('pointerup',end);element.addEventListener('pointercancel',end)}
bindStick('leftStick','l');bindStick('rightStick','r');
const keylist=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyR','KeyF']);
window.addEventListener('keydown',e=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,select,textarea,button,a,summary,[contenteditable]'))return;if(settings.mission==='manual'&&keylist.has(e.code)){keys.add(e.code);e.preventDefault()}if(e.code==='Space'){e.preventDefault();if(!e.repeat)$('runBtn').click()}});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{keys.clear();for(let k in sticks)sticks[k]=0;for(const id of ['leftKnob','rightKnob'])$(id).style.transform='translate(-50%,-50%)'});
// Canvas drawing: self-contained perspective renderer (no WebGL or external libraries).
const cv=$('world'),ctx=cv.getContext('2d'),mini=$('map'),mctx=mini.getContext('2d'),altCv=$('altChart'),errCv=$('errorChart');
const scene={width:0,height:0,focus:[0,0,2],eye:[0,0,0],forward:[0,0,0],right:[0,0,0],up:[0,0,0],focal:600};
function resizeCanvas(c){let box=c.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);let w=Math.max(1,Math.round(box.width*dpr)),h=Math.max(1,Math.round(box.height*dpr));if(c.width!==w||c.height!==h){c.width=w;c.height=h}let g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);return [box.width,box.height]}
function setupCamera(w,h){let p=state.p;if(settings.camera==='top'){camPitch=1.53;camYaw=-Math.PI/2}else if(settings.camera==='side'){camPitch=.2;camYaw=-Math.PI/2}else if(settings.camera==='follow'){camYaw=euler(state.q)[2]-Math.PI;camPitch=.32}
 let target=settings.camera==='orbit'?[state.p[0]*.38,state.p[1]*.38,Math.max(2,state.p[2]*.55+1)]:[state.p[0],state.p[1],Math.max(1.5,state.p[2])];camFocus=camFocus.map((x,i)=>lerp(x,target[i],.055));let az=camYaw,el=clamp(camPitch,.08,1.54),d=camDistance;let offset=[d*Math.cos(el)*Math.cos(az),d*Math.cos(el)*Math.sin(az),d*Math.sin(el)];scene.eye=add(camFocus,offset);scene.forward=norm(sub(camFocus,scene.eye));scene.right=norm(cross(scene.forward,[0,0,1]));scene.up=norm(cross(scene.right,scene.forward));scene.width=w;scene.height=h;scene.focal=Math.min(w*1.6,h*1.7);scene.focus=camFocus}
function project(p){let v=sub(p,scene.eye),z=dot(v,scene.forward);if(z<=.1)return null;let f=scene.focal/z;return [scene.width/2+dot(v,scene.right)*f,scene.height/2-dot(v,scene.up)*f,z,f]}
function line3(a,b,col,width=1,alpha=1,dash=[]){let A=project(a),B=project(b);if(!A||!B)return;ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=col;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);ctx.stroke();ctx.restore()}
function circle3(p,r,col,fill=false,alpha=1){let a=project(p);if(!a)return;ctx.save();ctx.globalAlpha=alpha;ctx.beginPath();ctx.arc(a[0],a[1],Math.max(1,r*a[3]),0,Math.PI*2);if(fill){ctx.fillStyle=col;ctx.fill()}else{ctx.strokeStyle=col;ctx.lineWidth=1.5;ctx.stroke()}ctx.restore()}
function label3(p,text,col='#34444a'){let s=project(p);if(!s)return;ctx.fillStyle=col;ctx.font='bold 11px system-ui';ctx.fillText(text,s[0]+6,s[1]-6)}
function planeCircle(center,r,color,width=1,alpha=1){let last=null;for(let i=0;i<=90;i++){let t=i*2*Math.PI/90,next=[center[0]+r*Math.cos(t),center[1]+r*Math.sin(t),center[2]];if(last)line3(last,next,color,width,alpha);last=next}}
function renderGround(){const {width:w,height:h}=scene;let bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#c6d4d7');bg.addColorStop(.5,'#dae1df');bg.addColorStop(1,'#a6b8b4');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 // Progressive distance grid, physically fixed at z=0.
 for(let i=-28;i<=28;i+=2){let strong=i%10===0;line3([i,-28,0],[i,28,0],strong?'#8da7a9':'#abc0bd',strong?1.1:.7,strong?.7:.45);line3([-28,i,0],[28,i,0],strong?'#8da7a9':'#abc0bd',strong?1.1:.7,strong?.7:.45)}
 planeCircle([0,0,.02],2,'#a0afb2',1.2,.62);planeCircle([0,0,.02],5,'#adbebc',1,.38);
 line3([-24,0,.03],[24,0,.03],'#b65f51',2,.78);line3([0,-24,.03],[0,24,.03],'#3a858a',2,.8);line3([0,0,0],[0,0,5],'#ae935c',2,.8);label3([7,0,0],'X / EAST','#9e5d52');label3([0,7,0],'Y / NORTH','#3e8288');label3([0,0,5.4],'Z / UP','#987b4a');
 // Landing pad.
 planeCircle([0,0,.04],.92,'#53686d',2,.68);line3([-.55,0,.04],[.55,0,.04],'#5a7275',2,.66);line3([0,-.55,.04],[0,.55,.04],'#5a7275',2,.66);
 if(settings.obstacles){for(let [x,y,r,hh] of obstacles){drawObstacle(x,y,r,hh)}}
}
function drawObstacle(x,y,r,h){let center=[x,y,h],top=project(center),bottom=project([x,y,0]);if(!top||!bottom)return;
 // Cylinder wall with contour and top rim.
 for(let i=0;i<17;i++){let a=2*Math.PI*i/16,b=2*Math.PI*(i+1)/16,one=[x+r*Math.cos(a),y+r*Math.sin(a)],two=[x+r*Math.cos(b),y+r*Math.sin(b)];let P=project([one[0],one[1],h]),Q=project([two[0],two[1],h]),R=project([two[0],two[1],0]),S=project([one[0],one[1],0]);if(!P||!Q||!R||!S)continue;ctx.fillStyle=i%2?'#a9947e':'#b2a18a';ctx.globalAlpha=.85;ctx.beginPath();ctx.moveTo(P[0],P[1]);ctx.lineTo(Q[0],Q[1]);ctx.lineTo(R[0],R[1]);ctx.lineTo(S[0],S[1]);ctx.fill();ctx.globalAlpha=1;line3([one[0],one[1],h],[two[0],two[1],h],'#746956',1,.9)}
 label3([x,y,h+.35],'OBS','#776353')
}
function drawReference(){if(settings.mission==='manual'||landing)return;let points=[],n=145,t0=missionTime;if(settings.mission==='hover')n=0;for(let i=0;i<=n;i++){let t=t0+i*.14,ref=flightPlan(t);points.push(ref);if(i>0)line3(points[i-1],ref,'#d2943d',2,.56,[5,5])}
 let target=state.reference.pos;circle3(target,.12,'#e4a951',true,.98);let pr=project(target);if(pr){ctx.fillStyle='#8b663a';ctx.font='700 10px system-ui';ctx.fillText('TARGET',pr[0]+10,pr[1]-8)}
}
function drawTrack(){if(!settings.showTrail)return;let n=drawTrail.length;if(n<2)return;let stride=Math.max(1,Math.floor(n/500));for(let i=stride;i<n;i+=stride){line3(drawTrail[i-stride],drawTrail[i],'#177d7e',2.2,.15+.77*i/n)}
}
function drawDrone(){let pos=state.p,q=state.q,magScale=2.15,L=settings.arm*magScale,d=L/Math.sqrt(2);const local=p=>add(pos,qrot(q,p));
 // Actual position shadow projected onto XY ground.
 let cp=project([pos[0],pos[1],.025]);if(cp){let rr=clamp(22/(1+pos[2]*.14),6,27);ctx.save();ctx.globalAlpha=.11;ctx.fillStyle='#22323a';ctx.beginPath();ctx.ellipse(cp[0],cp[1],rr*1.7,rr*.8,0,0,2*Math.PI);ctx.fill();ctx.restore();line3([pos[0],pos[1],0],pos,'#557e80',1,.36,[4,4])}
 const motors=[[d,d,0],[d,-d,0],[-d,-d,0],[-d,d,0]],hub=[0,0,0];let a=project(pos);if(!a)return;
 // Landing struts.
 for(const y of [-.10,.10]){let x=.11*magScale;let yv=y*magScale;line3(local([-.12*magScale,yv,-.06*magScale]),local([-.13*magScale,yv,-.25*magScale]),'#535e62',3);line3(local([.12*magScale,yv,-.06*magScale]),local([.13*magScale,yv,-.25*magScale]),'#535e62',3);line3(local([-.16*magScale,yv,-.25*magScale]),local([.16*magScale,yv,-.25*magScale]),'#404b50',4)}
 // Arms with side highlight.
 for(let i=0;i<4;i++){let m=motors[i];line3(local(hub),local(m),'#28373f',12,.97);line3(local([0,0,.018]),local([m[0],m[1],.018]),i===0||i===1?'#d29b4b':'#7f9da4',3,.86)}
 // Rotor pylons and propeller blur / rotating blades.
 for(let i=0;i<4;i++){let m=motors[i];let center=[m[0],m[1],.045*magScale],C=local(center);circle3(C,.086*magScale,'#a7b5b8',true,.48);let n=36,arr=[];const rr=.145*magScale;for(let j=0;j<=n;j++){let ang=j*2*Math.PI/n;arr.push(local([center[0]+rr*Math.cos(ang),center[1]+rr*Math.sin(ang),center[2]]))}for(let j=1;j<arr.length;j++)line3(arr[j-1],arr[j],'#586c72',2.2,.75);
 let phase=state.time*(i%2? -48:48),blade=state.motors[i]>.22?.29:.5;for(let k=0;k<2;k++){let a=phase+k*Math.PI/2;let one=local([center[0]+rr*Math.cos(a),center[1]+rr*Math.sin(a),center[2]]),two=local([center[0]-rr*Math.cos(a),center[1]-rr*Math.sin(a),center[2]]);line3(one,two,'#34484e',3,blade)}circle3(local(center),.032*magScale,i<2?'#d6a154':'#b8cbd1',true,1)
 }
 // Central fuselage top, faceted geometric shell.
 const body=[[-.16,-.12,.05],[.17,-.11,.05],[.25,0,.04],[.17,.11,.05],[-.16,.12,.05],[-.21,0,.04]].map(([x,y,z])=>local([x*magScale,y*magScale,z*magScale]));const bodyP=body.map(project);if(bodyP.every(Boolean)){ctx.beginPath();ctx.moveTo(bodyP[0][0],bodyP[0][1]);for(let i=1;i<bodyP.length;i++)ctx.lineTo(bodyP[i][0],bodyP[i][1]);ctx.closePath();ctx.fillStyle='#374a52';ctx.fill();ctx.strokeStyle='#20343d';ctx.lineWidth=1.5;ctx.stroke()}
 line3(local([-.12*magScale,0,.07*magScale]),local([.19*magScale,0,.07*magScale]),'#a8b8bc',2,.9);
 const nose=local([.285*magScale,0,.055*magScale]);circle3(nose,.033*magScale,'#ecb359',true,.98);
 // Forward vector.
 line3(local([0,0,.1*magScale]),local([.48*magScale,0,.1*magScale]),'#e6b15a',2,.85);let ns=project(local([.49*magScale,0,.1*magScale]));if(ns){ctx.font='700 10px system-ui';ctx.fillStyle='#604b28';ctx.fillText('FWD',ns[0]+3,ns[1]-3)}
}
function drawWorld(){let [w,h]=resizeCanvas(cv);setupCamera(w,h);ctx.clearRect(0,0,w,h);renderGround();if(settings.showPath)drawReference();drawTrack();drawDrone();}
const chartState={};
function plotChart(canvas,key,series){let [w,h]=resizeCanvas(canvas),g=canvas.getContext('2d');g.clearRect(0,0,w,h);g.fillStyle='#1a2228';g.fillRect(0,0,w,h);let selected=history.slice(-430),left=35,right=w-8,top=8,bottom=h-19;
 const values=selected.flatMap(e=>series.map(s=>e[s.key]));let lo=key==='alt'?0:0,hi=Math.max(key==='alt'?2:1,...values.map(x=>x||0))*1.18;
 if(!Number.isFinite(hi)||hi<=0)hi=2;
 g.strokeStyle='#35434a';g.lineWidth=.8;g.font='10px system-ui';g.fillStyle='#8da0a9';for(let i=0;i<4;i++){let y=top+(bottom-top)*i/3;g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.stroke();g.fillText(format(hi*(1-i/3),1),4,y+3)}
 if(selected.length>1){for(let s of series){g.strokeStyle=s.color;g.lineWidth=1.8;g.beginPath();selected.forEach((row,i)=>{let x=left+(right-left)*i/(selected.length-1),y=bottom-clamp(row[s.key]/hi,0,1)*(bottom-top);if(i===0)g.moveTo(x,y);else g.lineTo(x,y)});g.stroke()}}
 g.fillStyle='#738893';g.font='10px system-ui';g.fillText('−'+format(Math.max(0,(selected.length-1)*.08),0)+' s',left,bottom+13);g.fillText('NOW',right-25,bottom+13)
}
function drawMap(){let [w,h]=resizeCanvas(mini),g=mctx;g.fillStyle='#152027';g.fillRect(0,0,w,h);let mx=w/2,my=h/2,r=24,scale2=Math.min(w,h)/(2*r);const pt=p=>[mx+p[0]*scale2,my-p[1]*scale2];g.strokeStyle='#344a53';g.lineWidth=1;for(let i=-20;i<=20;i+=5){g.beginPath();g.moveTo(...pt([i,-24]));g.lineTo(...pt([i,24]));g.moveTo(...pt([-24,i]));g.lineTo(...pt([24,i]));g.stroke()}if(settings.geofence){g.strokeStyle='#52696e';g.beginPath();g.arc(mx,my,24*scale2,0,2*Math.PI);g.stroke()}if(settings.obstacles){for(let [x,y,rr] of obstacles){let p=pt([x,y]);g.fillStyle='#a78467';g.beginPath();g.arc(p[0],p[1],rr*scale2,0,2*Math.PI);g.fill()}}
 if(settings.showPath&&settings.mission!=='manual'){g.strokeStyle='#b59462';g.lineWidth=1.3;g.setLineDash([3,4]);g.beginPath();for(let i=0;i<=200;i++){let p=pt(flightPlan(4+i*.3));if(i===0)g.moveTo(...p);else g.lineTo(...p)}g.stroke();g.setLineDash([])}
 if(settings.showTrail&&drawTrail.length>1){g.beginPath();let stride=Math.max(1,Math.floor(drawTrail.length/300));for(let i=0;i<drawTrail.length;i+=stride){let p=pt(drawTrail[i]);if(!i)g.moveTo(...p);else g.lineTo(...p)}g.strokeStyle='#78b8b0';g.lineWidth=1.6;g.stroke()}
 let target=pt(state.reference.pos),p=pt(state.p),yaw=euler(state.q)[2];g.fillStyle='#e6b15a';g.beginPath();g.arc(target[0],target[1],4,0,Math.PI*2);g.fill();g.save();g.translate(...p);g.rotate(-yaw);g.fillStyle='#f0f4f2';g.beginPath();g.moveTo(9,0);g.lineTo(-6,-5);g.lineTo(-4,0);g.lineTo(-6,5);g.closePath();g.fill();g.restore();g.fillStyle='#97aeb5';g.font='10px system-ui';g.fillText('N',w-13,14);if(settings.geofence)g.fillText('24 m fence',7,h-8);
}
function hud(){let a=euler(state.q),gs=Math.hypot(state.v[0],state.v[1]);$('sceneAlt').innerHTML=format(state.p[2],2)+' <span>m</span>';$('sceneMode').textContent=settings.mission.toUpperCase();$('sceneCtrl').textContent=settings.controller.toUpperCase();let sec=Math.floor(missionTime);$('sceneTime').textContent='T+ '+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');$('sAlt').textContent=format(state.p[2],2);$('sSpeed').textContent=format(gs,2);$('sRoll').textContent=format(a[0]*180/Math.PI,1);$('sPitch').textContent=format(a[1]*180/Math.PI,1);$('sYaw').textContent=format((a[2]*180/Math.PI+360)%360,1)+'°';$('sVz').textContent=format(state.v[2],2)+' m/s';$('sErr').textContent=format(state.err,2)+' m';$('sBattery').textContent=format(state.battery,1)+'%';for(let i=0;i<4;i++){let val=Math.round(state.motors[i]*100);$('vM'+i).textContent=val+'%';$('bM'+i).style.width=val+'%'}if(!crashed&&run&&performance.now()>=noticeUntil){const name=settings.controller==='custom'?'Custom':settings.controller.toUpperCase();const message=landing?'Holding horizontal position during descent.':(settings.mission==='manual'?'Manual control. '+$('pilotMode').selectedOptions[0].text+'.':name+' guidance active.');if($('alertText').textContent!==message)$('alertText').textContent=message;}plotChart(altCv,'alt',[{key:'z',color:'#81bea4'},{key:'targetZ',color:'#e6b15a'}]);plotChart(errCv,'err',[{key:'err',color:'#84b6d1'}]);drawMap()}
let lastTs=0;
function frame(ts){if(!lastTs)lastTs=ts;let elapsed=clamp((ts-lastTs)/1000,0,.07);lastTs=ts;if(run){accum+=elapsed*settings.timeScale;let n=0;while(accum>=DT&&n++<30){integrate(DT);accum-=DT;if(!run)break}if(n>=30)accum=0}
 drawWorld();if(ts-lastHud>95){hud();lastHud=ts}requestAnimationFrame(frame)}
const cw=$('canvasWrap');let pointerState=new Map();
cw.addEventListener('pointerdown',e=>{if(e.target!==cv)return;cw.setPointerCapture(e.pointerId);pointerState.set(e.pointerId,[e.clientX,e.clientY]);if(pointerState.size===1)draggingCamera=[e.clientX,e.clientY];if(pointerState.size===2){let a=[...pointerState.values()];camTouchPinch=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1])}});
cw.addEventListener('pointermove',e=>{if(!pointerState.has(e.pointerId))return;let prev=pointerState.get(e.pointerId);pointerState.set(e.pointerId,[e.clientX,e.clientY]);if(pointerState.size===2){let a=[...pointerState.values()],dist=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);if(camTouchPinch)camDistance=clamp(camDistance*camTouchPinch/Math.max(dist,1),5,62);camTouchPinch=dist;return}if(settings.camera==='orbit'&&draggingCamera){camYaw-=(e.clientX-prev[0])*.008;camPitch=clamp(camPitch+(prev[1]-e.clientY)*.006,.12,1.50)}});
function removePointer(e){pointerState.delete(e.pointerId);draggingCamera=null;camTouchPinch=null}cw.addEventListener('pointerup',removePointer);cw.addEventListener('pointercancel',removePointer);
cw.addEventListener('wheel',e=>{if(e.target!==cv||e.ctrlKey)return;e.preventDefault();camDistance=clamp(camDistance*Math.exp(e.deltaY*.0012),5,62)},{passive:false});
reset();requestAnimationFrame(frame);
})();
