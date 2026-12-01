
(()=>{'use strict';
const $=id=>document.getElementById(id),TAU=2*Math.PI,G=9.80665;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const fmt=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'—';
const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const hues=['#4cdded','#ffb665','#ae9dff','#76e6b1','#ff88a2','#f7da73','#8ab7ff','#dba8fc','#72dacf','#efb7a0'];
const fluids={
 lox:{name:'LOX',density:1141,viscosity:0.2,surfaceTension:13,temperature:90,color:'#35c9ed'},
 rp1:{name:'RP-1',density:810,viscosity:1.5,surfaceTension:28,temperature:293,color:'#f4aa5b'},
 lch4:{name:'LCH₄',density:422,viscosity:0.12,surfaceTension:13,temperature:111,color:'#bba1f9'},
 lh2:{name:'LH₂',density:71,viscosity:0.013,surfaceTension:2,temperature:20,color:'#9be4f4'},
 water:{name:'H₂O',density:998,viscosity:1,surfaceTension:72,temperature:293,color:'#52a8f1'},
 ethanol:{name:'EtOH',density:789,viscosity:1.2,surfaceTension:22,temperature:293,color:'#83d6aa'},
 custom:{name:'Custom',color:'#76d9bd'}
};
const tankFields=['tankName','propellant','model','autoMass','sloshFrac','damping','manualFreq','naturalFreq','geometry','radius','height','fill','drainRate','density','viscosity','surfaceTension','temperature','posX','posY','posZ','baffles','baffleWidth'];
const globalFields=['drive','amplitude','driveFreq','sweepEnd','axialG','pitchEnabled','pitchAmp','speed','challenge'];
const numberFields=['sloshFrac','damping','naturalFreq','radius','height','fill','drainRate','density','viscosity','surfaceTension','temperature','posX','posY','posZ','baffles','baffleWidth','amplitude','driveFreq','sweepEnd','axialG','pitchAmp','speed'];
const presets={
 liftoff:{model:'pendulum',geometry:'cylinder',radius:1.7,height:7,fill:72,density:1141,sloshFrac:16,damping:1.4,baffles:2,baffleWidth:25,drive:'sine',amplitude:.85,driveFreq:.55,sweepEnd:1.6,axialG:1.6,posZ:6,pitchEnabled:true,pitchAmp:.3,manualFreq:false,challenge:'stability',propellant:'lox'},
 maxq:{model:'multi',geometry:'cylinder',radius:2,height:8,fill:61,density:810,sloshFrac:19,damping:1.2,baffles:1,baffleWidth:18,drive:'burst',amplitude:2.2,driveFreq:.7,sweepEnd:2.5,axialG:2.1,posZ:8,pitchEnabled:true,pitchAmp:.7,manualFreq:false,challenge:'torque',propellant:'rp1'},
 upper:{model:'convective',geometry:'sphere',radius:1.35,height:2.7,fill:37,density:998,sloshFrac:13,damping:.8,baffles:1,baffleWidth:22,drive:'chirp',amplitude:.25,driveFreq:.15,sweepEnd:1.8,axialG:.28,posZ:3,pitchEnabled:false,pitchAmp:0,manualFreq:false,challenge:'stability',propellant:'water'},
 resonance:{model:'spring',geometry:'cylinder',radius:1.7,height:7,fill:60,density:1141,sloshFrac:20,damping:.4,baffles:0,baffleWidth:12,drive:'sine',amplitude:1.1,driveFreq:.55,sweepEnd:1.6,axialG:1.5,posZ:6,pitchEnabled:false,pitchAmp:0,manualFreq:false,challenge:'baffle',propellant:'lox'},
 free:{model:'pendulum',geometry:'cylinder',radius:1.7,height:7,fill:66,density:998,sloshFrac:18,damping:1.5,baffles:2,baffleWidth:28,drive:'free',amplitude:0,driveFreq:.55,sweepEnd:1.6,axialG:1.3,posZ:5,pitchEnabled:false,pitchAmp:0,manualFreq:false,challenge:'stability',propellant:'water'},
 depletion:{tankName:'Depletion test tank',propellant:'water',model:'spring',autoMass:true,geometry:'cylinder',radius:.5,height:1.2,fill:80,drainRate:35,density:998,damping:1.4,baffles:0,drive:'sine',amplitude:.35,driveFreq:.65,axialG:1,posX:0,posY:0,posZ:1,pitchEnabled:false,pitchAmp:0,manualFreq:false,speed:2,challenge:'stability'}
};
const baseTank={tankName:'LOX tank',propellant:'lox',model:'pendulum',autoMass:true,sloshFrac:16,damping:1.4,manualFreq:false,naturalFreq:.55,geometry:'cylinder',radius:1.7,height:7,fill:72,drainRate:0,density:1141,viscosity:.2,surfaceTension:13,temperature:90,posX:0,posY:0,posZ:6,baffles:2,baffleWidth:25,enabled:true};
const baseGlobal={drive:'sine',amplitude:.85,driveFreq:.55,sweepEnd:1.6,axialG:1.6,pitchEnabled:true,pitchAmp:.3,speed:1,challenge:'stability'};
let tanks=[],nextTankNumber=1,selectedId='',C={...baseGlobal},S={tanks:[],force:0,netForce:0,torque:0,sloshTorque:0,x:0,mTotal:0,sloshMass:0,a:0,theta:0,energy:0,g:G},history=[],reference=null;
let simTime=0,running=true,lastFrame=0,accumulator=0,lastSample=-1,steadyTime=0,score=0,shake={time:-99,accel:0},frames=0,hitRegions=[];
function valueFor(id){
 const input=$(id);
 if(input.type==='checkbox')return input.checked;
 if(!numberFields.includes(id))return input.value;
 const value=Number(input.value);
 return clamp(Number.isFinite(value)?value:0,Number(input.min||-Infinity),Number(input.max||Infinity));
}
function readGroup(keys){let o={};for(const key of keys)o[key]=valueFor(key);return o;}
function writeGroup(keys,data){for(const key of keys){if(!Object.prototype.hasOwnProperty.call(data,key))continue;const el=$(key);if(!el)continue;el.type==='checkbox'?el.checked=!!data[key]:el.value=String(data[key]);}}
const selectedCfg=()=>tanks.find(t=>t.id===selectedId)||tanks[0];
const selectedState=()=>S.tanks.find(t=>t.id===selectedId)||S.tanks[0];
const activeStates=()=>S.tanks.filter(t=>t.cfg.enabled);
function tankDisplayColor(cfg){return fluids[cfg.propellant]?.color||hues[(Math.max(1,Number(cfg.id.split('-')[1]))-1)%hues.length];}
function createTank(data={}){const cfg={...baseTank,...data,id:'tank-'+nextTankNumber++};if(!cfg.tankName)cfg.tankName='Tank '+(nextTankNumber-1);return cfg;}
const labels={sloshFrac:v=>v+' %',damping:v=>fmt(v,1)+' %',naturalFreq:v=>fmt(v,2)+' Hz',radius:v=>fmt(v,2)+' m',height:v=>fmt(v,1)+' m',fill:v=>v+' %',density:v=>v+' kg/m³',baffles:v=>String(v),baffleWidth:v=>v+' %',amplitude:v=>fmt(v,2)+' m/s²',driveFreq:v=>fmt(v,2)+' Hz',sweepEnd:v=>fmt(v,2)+' Hz',axialG:v=>fmt(v,1)+' g',pitchAmp:v=>fmt(v,1)+'°'};
function updateLabels(){for(const [id,fn] of Object.entries(labels))$(id+'Val').textContent=fn(Number($(id).value));$('freqField').style.opacity=$('manualFreq').checked?'1':'.44';$('naturalFreq').disabled=!$('manualFreq').checked;$('sweepField').style.opacity=$('drive').value==='chirp'?'1':'.5';$('pitchField').style.opacity=$('pitchEnabled').checked?'1':'.45';$('height').disabled=$('geometry').value==='sphere';$('height').title=$('geometry').value==='sphere'?'A sphere has physical height 2 × radius.':'';
 const cylinder=$('geometry').value==='cylinder';
 $('autoMass').disabled=!cylinder;
 $('manualMassField').hidden=cylinder&&$('autoMass').checked;
}
function syncSelectedInputs(){let t=selectedCfg();if(!t)return;writeGroup(tankFields,t);writeGroup(globalFields,C);updateLabels();}
function selectTank(id){if(!tanks.some(t=>t.id===id))return;selectedId=id;syncSelectedInputs();renderTankList();renderTankTable();updateStatic();updateMetrics();}
function adjustTank(newValues){const t=selectedCfg();if(!t)return;Object.assign(t,newValues);}
function renderTankList(){const host=$('tankList');host.innerHTML='';for(let t of tanks){const wrapper=document.createElement('div');wrapper.className='tank-item'+(t.id===selectedId?' sel':'')+(!t.enabled?' off':'');wrapper.style.setProperty('--tank-color',tankDisplayColor(t));wrapper.dataset.id=t.id;wrapper.innerHTML=`<span class="dot"></span><span class="tank-main"><span class="tank-name">${esc(t.tankName)}</span><span class="tank-sub">${esc((fluids[t.propellant]?.name||'Custom')+' · '+t.geometry+' · z '+fmt(t.posZ,1)+' m')} · <span class="tank-mass"></span></span></span><label class="enable-wrap"><input type="checkbox" aria-label="Enable ${esc(t.tankName)}" ${t.enabled?'checked':''}> ON</label>`;
 wrapper.addEventListener('click',e=>{if(e.target.tagName!=='INPUT')selectTank(t.id)});
 wrapper.querySelector('input').addEventListener('change',e=>{t.enabled=e.target.checked;selectedId=t.id;syncSelectedInputs();rebuild();$('scenario').value='custom';});host.appendChild(wrapper);}
 $('tankCount').textContent=tanks.length+' tank'+(tanks.length===1?'':'s');$('removeTank').disabled=tanks.length<=1;$('addTank').disabled=tanks.length>=12;$('duplicateTank').disabled=tanks.length>=12;}
function renderTankTable(){let html='';for(const t of tanks){html+=`<tr data-id="${t.id}" class="${selectedId===t.id?'sel':''}" style="opacity:${t.enabled?1:.5}"><td><span style="color:${tankDisplayColor(t)}">■</span> ${esc(t.tankName)}</td><td>${esc(fluids[t.propellant]?.name||'Custom')}</td><td class="val-mass"></td><td class="val-fill"></td><td class="val-frequency"></td><td class="val-damping"></td><td class="val-x"></td><td class="val-f"></td><td class="val-m"></td></tr>`;}
 $('tankTableBody').innerHTML=html;for(const row of $('tankTableBody').querySelectorAll('tr'))row.onclick=()=>selectTank(row.dataset.id);updateTableLive();}
function updateTableLive(){
 for(const row of $('tankTableBody').querySelectorAll('tr')){
  const st=S.tanks.find(s=>s.id===row.dataset.id);
  if(!st)continue;
  const fields={mass:fmt(st.mTotal/1000,3),fill:fmt(st.fill,1),frequency:st.w1?fmt(st.w1/TAU,3):'—',
   damping:st.w1?fmt(st.zeta*100,2):'—',x:fmt(st.x,3),f:fmt(st.force/1000,2),m:fmt(st.torque/1000,2)};
  for(const [field,value] of Object.entries(fields))row.querySelector('.val-'+field).textContent=value;
 }
 for(const item of $('tankList').querySelectorAll('.tank-item')){
  const st=S.tanks.find(s=>s.id===item.dataset.id);
  if(st)item.querySelector('.tank-mass').textContent=fmt(st.mTotal/1000,3)+' t';
 }
 $('fleetTotals').innerHTML=`<span>Enabled: <strong>${activeStates().length} / ${tanks.length} tanks</strong></span><span>Liquid mass: <strong>${fmt(S.mTotal/1000,3)} t</strong></span><span>Vehicle shear: <strong>${fmt(S.netForce/1000,2)} kN</strong></span><span>Slosh-only moment: <strong>${fmt(S.sloshTorque/1000,2)} kN·m</strong></span>`;
}
function depthForVolumeFraction(fraction){
 if(fraction===0||fraction===1)return fraction;
 let lo=0,hi=1;
 for(let iteration=0;iteration<36;iteration++){
  const u=(lo+hi)/2;
  if(u*u*(3-2*u)<fraction)lo=u;
  else hi=u;
 }
 return (lo+hi)/2;
}

function tankGeometry(cfg){
 const radius=cfg.radius;
 const height=cfg.geometry==='sphere'?2*radius:cfg.height;
 const axisymmetricEnd=cfg.geometry==='sphere'||cfg.geometry==='ellipsoid';
 const volumeFactor=axisymmetricEnd?2/3:cfg.geometry==='cone'?1/3:1;
 return {radius,height,capacity:Math.PI*radius**2*height*volumeFactor,axisymmetricEnd};
}

function volumeAndDepth(cfg, fraction, shape){
 const {radius,height,capacity,axisymmetricEnd}=shape;
 let depth=height*fraction,centroid=depth/2,surfaceRadius=radius;
 let note='Flat-bottom cylindrical dispersion uses the first two antisymmetric radial roots.';
 if(axisymmetricEnd){
  const u=depthForVolumeFraction(fraction);
  depth=height*u;
  centroid=depth*(1/3-u/4)/(1/2-u/3);
  surfaceRadius=2*radius*Math.sqrt(u*(1-u));
  note='Volume and liquid centroid follow the tank profile. Modal frequency uses a local cylindrical approximation.';
 }else if(cfg.geometry==='cone'){
  const u=Math.cbrt(fraction);
  depth=height*u;
  centroid=.75*depth;
  surfaceRadius=radius*u;
  note='The cone apex is at the bottom. Volume and centroid follow the conical profile, with a local cylindrical estimate for frequency.';
 }
 return {height,depth,centroid,volume:fraction*capacity,R:Math.max(.08,surfaceRadius),note};
}

const radialRoots=[1.841183781,5.331442774];
const modeTypes={pendulum:['pendulum'],spring:['spring'],convective:['spring'],multi:['pendulum','pendulum'],hybrid:['pendulum','spring']};

function makeTankState(cfg, remainingMass){
 const shape=tankGeometry(cfg);
 const capacityMass=shape.capacity*cfg.density;
 const initialMass=capacityMass*clamp(cfg.fill/100,0,1);
 const mTotal=clamp(remainingMass??initialMass,0,capacityMass);
 const fraction=mTotal/capacityMass;
 const geom=volumeAndDepth(cfg,fraction,shape),g=G*C.axialG;
 const st={id:cfg.id,cfg,geom,capacityMass,initialMass,mTotal,fill:100*fraction,g,modes:[],
  centerZ:cfg.posZ+geom.centroid-geom.height/2,
  sloshMass:0,impulsiveMass:mTotal,submerged:0,zeta:0,viscZeta:0,w1:0,w2:0,
  a:0,force:0,netForce:0,torque:0,sloshTorque:0,x:0,energy:0,momentOffset:0,notes:geom.note};
 if(fraction===0||fraction===1)return st;

 const waveNumbers=radialRoots.map(root=>root/geom.R);
 const sigma=cfg.surfaceTension*.001,nu=cfg.viscosity*.001/cfg.density;
 const frequencies=waveNumbers.map(k=>Math.sqrt((g*k+sigma*k**3/cfg.density)*Math.tanh(k*geom.depth)));
 if(cfg.manualFreq){
  const scale=TAU*cfg.naturalFreq/frequencies[0];
  for(let i=0;i<frequencies.length;i++)frequencies[i]*=scale;
 }
 let baffleWeight=0;
 for(let i=1;i<=cfg.baffles;i++){
  const submergence=geom.depth-geom.height*i/(cfg.baffles+1);
  if(submergence>0){
   st.submerged++;
   baffleWeight+=Math.exp(-submergence/(geom.R*1.4))*Math.min(1,submergence/(.1*geom.R));
  }
 }
 const baffleDamping=.13*cfg.baffleWidth/100*baffleWeight;
 const analyticMass=cfg.autoMass&&cfg.geometry==='cylinder';
 const types=modeTypes[cfg.model];
 const shares=types.length===1?[1]:cfg.model==='multi'?[.78,.22]:[.74,.26];
 for(let index=0;index<types.length;index++){
  const type=types[index],k=waveNumbers[index],w=frequencies[index],kh=k*geom.depth;
  // Orr et al., Eq. (3), flat-bottom cylinder. Other shapes use a prescribed participation fraction.
  const massRatio=analyticMass?2*Math.tanh(kh)/(kh*(radialRoots[index]**2-1)):cfg.sloshFrac/100*shares[index];
  const viscZeta=2*nu*k*k/w;
  const zeta=clamp(cfg.damping/100+baffleDamping+viscZeta,0,.6);
  const L=g/(w*w);
  const initialOffset=C.drive==='free'?Math.min(.1*geom.R,.105*L/(index+1)):0;
  st.modes.push({type,m:mTotal*massRatio,w,zeta,L,q:type==='pendulum'?Math.asin(initialOffset/L):initialOffset,v:0});
  st.sloshMass+=mTotal*massRatio;
  if(index===0){st.zeta=zeta;st.viscZeta=viscZeta;}
 }
 st.w1=frequencies[0];
 st.w2=frequencies[1];
 st.impulsiveMass=mTotal-st.sloshMass;
 return st;
}
function external(t){let d=0,f=C.driveFreq,A=C.amplitude;if(C.drive==='sine')d=A*Math.sin(TAU*f*t);else if(C.drive==='step')d=A*(1-Math.exp(-t*3));else if(C.drive==='chirp'){const T=35,tt=Math.min(t,T),f1=C.sweepEnd;d=A*Math.sin(TAU*(f*tt+.5*(f1-f)/T*tt*tt+(t>T?(t-T)*f1:0)));}else if(C.drive==='burst'){let v=(t+2)%12;d=A*Math.exp(-.5*((v-3)/1.15)**2)*Math.sin(TAU*f*t)}
 let theta=0,alpha=0,omega=0;if(C.pitchEnabled){let freq=clamp(f*.33,.12,.42),ang=C.pitchAmp*Math.PI/180;theta=ang*Math.sin(TAU*freq*t);omega=TAU*freq*ang*Math.cos(TAU*freq*t);alpha=-Math.pow(TAU*freq,2)*theta;}
 if(t>=shake.time){let age=t-shake.time;if(age<2)d+=shake.accel*Math.exp(-age*3.2);}return {a:d,theta,alpha,omega};}
function tankAcceleration(t,st){const e=external(t);return e.a+e.alpha*st.centerZ-e.omega*e.omega*st.cfg.posX;}
function qdd(mode,q,v,t,st){const a=tankAcceleration(t,st);return mode.type==='pendulum'?(-2*mode.zeta*mode.w*v-mode.w*mode.w*Math.sin(q)-a/mode.L*Math.cos(q)):(-2*mode.zeta*mode.w*v-mode.w*mode.w*q-a);}
function rk4(mode,dt,t,st){let x=mode.q,v=mode.v,k1x=v,k1v=qdd(mode,x,v,t,st),k2x=v+k1v*dt/2,k2v=qdd(mode,x+k1x*dt/2,v+k1v*dt/2,t+dt/2,st),k3x=v+k2v*dt/2,k3v=qdd(mode,x+k2x*dt/2,v+k2v*dt/2,t+dt/2,st),k4x=v+k3v*dt,k4v=qdd(mode,x+k3x*dt,v+k3v*dt,t+dt,st);mode.q=x+dt*(k1x+2*k2x+2*k3x+k4x)/6;mode.v=v+dt*(k1v+2*k2v+2*k3v+k4v)/6;if(!Number.isFinite(mode.q)||Math.abs(mode.q)>1e8){mode.q=0;mode.v=0;}}
function metrics(){
 const e=external(simTime);
 let force=0,netForce=0,torque=0,sloshTorque=0,xSum=0,sm=0,mTotal=0,withdrawn=0,Etotal=0;
 for(const st of S.tanks){
  const a=tankAcceleration(simTime,st);
  const {g,centerZ,cfg}=st;
  let f=0,moment=0,deltaTorque=0,energy=0;
  for(const mode of st.modes){
   const dd=qdd(mode,mode.q,mode.v,simTime,st);
   let x=mode.q,xdd=dd,z=0,zdd=0;
   if(mode.type==='pendulum'){
    const sine=Math.sin(mode.q),cosine=Math.cos(mode.q);
    x=mode.L*sine;
    xdd=mode.L*(cosine*dd-sine*mode.v**2);
    z=mode.L*(1-cosine);
    zdd=mode.L*(sine*dd+cosine*mode.v**2);
    energy+=mode.m*(.5*(mode.L*mode.v)**2+g*z);
   }else{
    energy+=.5*mode.m*(mode.v**2+(mode.w*x)**2);
   }
   // Pitch moment is z*Fx - x*Fz about the input vehicle reference.
   const incrementalFx=-mode.m*xdd;
   f+=incrementalFx;
   deltaTorque+=centerZ*incrementalFx-mode.m*z*(a+xdd)+mode.m*(g*x+(cfg.posX+x)*zdd);
   moment+=mode.m*x;
  }
  const rigidFx=-st.mTotal*a;
  st.x=st.sloshMass?moment/st.sloshMass:0;
  st.a=a;
  st.force=cfg.enabled?f:0;
  st.netForce=cfg.enabled?rigidFx+f:0;
  st.sloshTorque=cfg.enabled?deltaTorque:0;
  st.torque=cfg.enabled?centerZ*rigidFx+cfg.posX*st.mTotal*g+deltaTorque:0;
  st.energy=cfg.enabled?energy:0;
  st.momentOffset=moment;
  if(cfg.enabled){
   force+=st.force;netForce+=st.netForce;torque+=st.torque;sloshTorque+=st.sloshTorque;
   xSum+=moment;sm+=st.sloshMass;mTotal+=st.mTotal;withdrawn+=st.initialMass-st.mTotal;Etotal+=st.energy;
  }
 }
 Object.assign(S,{force,netForce,torque,sloshTorque,x:sm?xSum/sm:0,sloshMass:sm,mTotal,withdrawn,energy:Etotal,a:e.a,theta:e.theta,g:G*C.axialG});
}

function sample(){
 metrics();
 const row={t:simTime,a:S.a,x:S.x,force:S.force,net:S.netForce,torque:S.torque,sloshTorque:S.sloshTorque,
  energy:S.energy,mass:S.mTotal,withdrawn:S.withdrawn,byTank:{}};
 for(const st of S.tanks){
  row.byTank[st.id]={a:st.a,x:st.x,force:st.force,net:st.netForce,torque:st.torque,sloshTorque:st.sloshTorque,
   energy:st.energy,freq:st.w1?st.w1/TAU:null,mass:st.mTotal,remainingFill:st.fill,withdrawn:st.initialMass-st.mTotal,
   drainRate:st.cfg.enabled&&st.mTotal>0?st.cfg.drainRate:0};
 }
 history.push(row);
 if(history.length>1600)history.shift();
 lastSample=simTime;
}

function advanceTank(st,dt,t){
 if(!st.cfg.enabled)return st;
 const rate=st.cfg.drainRate;
 const wetStep=rate>0?Math.min(dt,st.mTotal/rate):dt;
 if(wetStep>0)for(const mode of st.modes)rk4(mode,wetStep,t,st);
 if(rate===0||st.mTotal===0)return st;
 const remaining=wetStep<dt?0:Math.max(0,st.mTotal-rate*dt);
 const next=makeTankState(st.cfg,remaining);
 for(let i=0;i<next.modes.length;i++){
  const mode=next.modes[i],previous=st.modes[i];
  if(!previous){mode.q=0;continue;}
  mode.q=previous.q;
  mode.v=previous.v;
  if(mode.type==='pendulum'&&previous.L!==mode.L){
   // Map the bob's lateral position and speed into the new pendulum coordinates.
   const scale=previous.L/mode.L,cosine=Math.cos(previous.q);
   const principal=Math.asin(clamp(scale*Math.sin(previous.q),-.999999,.999999));
   const branch=cosine>=0?principal:Math.PI-principal;
   mode.q=branch+TAU*Math.round((previous.q-branch)/TAU);
   mode.v=scale*cosine*previous.v/Math.cos(mode.q);
  }
 }
 return next;
}

function integrate(dt){
 for(let i=0;i<S.tanks.length;i++)S.tanks[i]=advanceTank(S.tanks[i],dt,simTime);
 simTime+=dt;
 const sampleStep=simTime-lastSample;
 if(sampleStep>=.04-1e-9){sample();scoreUpdate(sampleStep);}
}
function rebuild(){C=readGroup(globalFields);S={tanks:tanks.map(cfg=>makeTankState(cfg)),force:0,netForce:0,torque:0,sloshTorque:0,x:0,mTotal:0,sloshMass:0,a:0,theta:0,energy:0,g:G*C.axialG};simTime=0;history=[];lastSample=-1;accumulator=0;steadyTime=0;score=0;shake={time:-99,accel:0};sample();renderTankList();renderTankTable();updateStatic();updateMetrics();}
const sizeCanvas=canvas=>{const r=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);let w=Math.max(10,r.width),h=Math.max(10,r.height),pw=Math.round(w*dpr),ph=Math.round(h*dpr);if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return {ctx,w,h};};
function roundPath(ctx,x,y,w,h,r){const rr=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+rr,y);ctx.arcTo(x+w,y,x+w,y+h,rr);ctx.arcTo(x+w,y+h,x,y+h,rr);ctx.arcTo(x,y+h,x,y,rr);ctx.arcTo(x,y,x+w,y,rr);ctx.closePath();}
function text(ctx,str,x,y,col='#cde4f8',size=11,align='left',weight='500'){ctx.fillStyle=col;ctx.font=weight+' '+size+'px system-ui,Arial';ctx.textAlign=align;ctx.fillText(str,x,y);}
function tankPath(c,x,y,tw,th,shape){c.beginPath();if(shape==='sphere'||shape==='ellipsoid'){c.ellipse(x,y,tw*.5,th*.5,0,0,TAU);}else if(shape==='cone'){c.moveTo(x,y+th*.5);c.lineTo(x-tw*.5,y-th*.5);c.lineTo(x+tw*.5,y-th*.5);c.closePath();}else{roundPath(c,x-tw*.5,y-th*.5,tw,th,Math.min(20,tw*.23));}}
function tankDraw(){const {ctx:c,w,h}=sizeCanvas($('tankCanvas'));c.clearRect(0,0,w,h);let bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#101f31');bg.addColorStop(1,'#081522');c.fillStyle=bg;c.fillRect(0,0,w,h);c.lineWidth=.55;c.strokeStyle='#1c344b';for(let x=0;x<w;x+=27){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke()}for(let y=0;y<h;y+=27){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
 text(c,'AXIAL Z ↑   ·   LATERAL X →',13,18,'#779bb4',10);text(c,`${tanks.length} TANK${tanks.length===1?'':'S'}  /  ${activeStates().length} ACTIVE`,w-11,18,'#8ad7e2',10,'right','700');
 const values=S.tanks.length?S.tanks:[],positions=values.map(st=>({st,z:st.cfg.posZ,x:st.cfg.posX,H:st.geom.height,R:st.cfg.radius}));let zMin=Math.min(0,...positions.map(p=>p.z-p.H*.5)),zMax=Math.max(0,...positions.map(p=>p.z+p.H*.5));let xExt=Math.max(1,...positions.map(p=>Math.abs(p.x)+p.R));const usableH=h-67;let scale=Math.min(usableH/Math.max(4,zMax-zMin+3),Math.max(40,w-125)/(2*xExt+1.2));scale=clamp(scale,2.1,42);const midZ=(zMax+zMin)/2,cx=w*.48,cy=h*.53;const X=v=>cx+v*scale,Y=v=>cy-(v-midZ)*scale;
 // Vehicle reference axis and silhouette rails
 c.save();c.setLineDash([5,5]);c.strokeStyle='#4a738b';c.lineWidth=1;c.beginPath();c.moveTo(X(0),24);c.lineTo(X(0),h-24);c.stroke();c.restore();const hullR=(xExt+.3)*scale;c.strokeStyle='#3e5b72';c.lineWidth=1.5;c.beginPath();c.moveTo(cx-hullR,Y(zMax+.7));c.lineTo(cx-hullR,Y(zMin-.6));c.moveTo(cx+hullR,Y(zMax+.7));c.lineTo(cx+hullR,Y(zMin-.6));c.stroke();
 c.strokeStyle='#e7b16f90';c.lineWidth=1;c.setLineDash([3,3]);c.beginPath();c.moveTo(8,Y(0));c.lineTo(w-8,Y(0));c.stroke();c.setLineDash([]);text(c,'CG · z=0',w-9,clamp(Y(0)-5,30,h-10),'#e7b16f',10,'right','700');
 hitRegions=[];
 for(let i=0;i<positions.length;i++){const {st,z,x,H,R}=positions[i],cfg=st.cfg;const tankH=Math.max(9,H*scale),tankW=Math.max(11,2*R*scale),tx=X(x),ty=Y(z),active=cfg.enabled,selected=cfg.id===selectedId;hitRegions.push({id:cfg.id,left:tx-tankW*.5-8,right:tx+tankW*.5+8,top:ty-tankH*.5-8,bottom:ty+tankH*.5+8});
 c.save();if(!active)c.globalAlpha=.32;
 // tank shell/clip
 c.fillStyle=selected?'#1b4354':'#173044';tankPath(c,tx,ty,tankW+5,tankH+5,cfg.geometry);c.fill();
 c.save();tankPath(c,tx,ty,tankW,tankH,cfg.geometry);c.clip();let inner=c.createLinearGradient(tx-tankW/2,0,tx+tankW/2,0);inner.addColorStop(0,'#15364a');inner.addColorStop(.35,'#071d2c');inner.addColorStop(1,'#1b4057');c.fillStyle=inner;c.fillRect(tx-tankW/2,ty-tankH/2,tankW,tankH);
 if(st.mTotal>0){
 const wetHeight=tankH*st.geom.depth/st.geom.height;
 const fluidY=ty+tankH*.5-wetHeight;let slope=clamp(st.x/Math.max(.1,R),-.7,.7)*Math.min(tankH*.2,19),maxSlope=Math.min(wetHeight,tankH-wetHeight,20);slope=clamp(slope,-maxSlope,maxSlope);
 const wave=(xx)=>fluidY-slope*(xx-tx)/Math.max(tankW*.5,1)+Math.sin((xx-tx)/Math.max(10,tankW)*TAU+simTime*2.5)*Math.min(2.4,Math.abs(st.x)*1.6);
 const fluid=c.createLinearGradient(0,fluidY-9,0,ty+tankH*.5);const col=tankDisplayColor(cfg);fluid.addColorStop(0,col);fluid.addColorStop(.55,col+'a8');fluid.addColorStop(1,'#0c4c74');c.fillStyle=fluid;c.beginPath();c.moveTo(tx-tankW*.6,wave(tx-tankW*.6));for(let j=0;j<=24;j++){let px=tx-tankW*.6+j*tankW*1.2/24;c.lineTo(px,wave(px));}c.lineTo(tx+tankW*.6,ty+tankH);c.lineTo(tx-tankW*.6,ty+tankH);c.closePath();c.fill();c.strokeStyle='#daffffb0';c.lineWidth=1.3;c.beginPath();for(let j=0;j<=24;j++){let px=tx-tankW*.55+j*tankW*1.1/24;if(!j)c.moveTo(px,wave(px));else c.lineTo(px,wave(px));}c.stroke();
 }
 for(let j=1;j<=cfg.baffles;j++){let zy=ty+tankH*.5-tankH*j/(cfg.baffles+1),bw=tankW*.5*cfg.baffleWidth/100;c.strokeStyle=(st.geom.depth>st.geom.height*j/(cfg.baffles+1))?'#efc17f':'#819bb1';c.lineWidth=Math.max(2,Math.min(4,tankW*.035));c.beginPath();c.moveTo(tx-tankW/2,zy);c.lineTo(tx-tankW/2+bw,zy);c.moveTo(tx+tankW/2,zy);c.lineTo(tx+tankW/2-bw,zy);c.stroke();}
 c.restore();tankPath(c,tx,ty,tankW,tankH,cfg.geometry);c.strokeStyle=selected?'#aff7ff':'#829fb8';c.lineWidth=selected?2.5:1.3;c.stroke();if(selected){c.shadowColor='#45cced';c.shadowBlur=12;tankPath(c,tx,ty,tankW+7,tankH+7,cfg.geometry);c.strokeStyle='#64efff70';c.stroke();c.shadowBlur=0;}
 if(tankH>35&&tankW>40){text(c,cfg.tankName.length>14?cfg.tankName.slice(0,13)+'…':cfg.tankName,tx,ty-tankH*.5+14,selected?'#e5fdff':'#a7d3e6',9,'center','750');text(c,fmt(st.fill,0)+'%',tx,ty+tankH*.5-8,'#d8f7fa',10,'center','700');}
 c.restore();
 // connector + ID keeps small tanks identifiable
 const rightSide=i%2===0;const endX=rightSide?Math.min(w-10,tx+tankW*.5+Math.min(47,w*.12)):Math.max(10,tx-tankW*.5-Math.min(47,w*.12));let labelY=clamp(ty,34,h-27);c.strokeStyle=selected?'#6ce8f6':'#426b84';c.lineWidth=1;c.beginPath();c.moveTo(tx+(rightSide?1:-1)*tankW/2,ty);c.lineTo(endX,labelY);c.stroke();let labX=clamp(endX+(rightSide?3:-3),7,w-7);text(c,'T'+(i+1),labX,labelY-5,selected?'#8eebfb':'#829db4',10,rightSide?'left':'right','800');}
 text(c,`Vehicle pitch θ = ${fmt(S.theta*180/Math.PI,2)}°`,13,h-12,'#9dc3d7',10);text(c,`aₓ = ${fmt(S.a,2)} m/s²`,w-12,h-12,'#93dbe4',10,'right');}

function modelDraw(){const C=selectedCfg(),S=selectedState();if(!C||!S)return;const {ctx:c,w,h}=sizeCanvas($('modelCanvas'));c.clearRect(0,0,w,h);let bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#0d2134');bg.addColorStop(1,'#081624');c.fillStyle=bg;c.fillRect(0,0,w,h);
 if(S.modes.length===0){text(c,S.mTotal===0?'Tank empty':'Tank full · no free surface',w/2,h/2,'#cde4f8',14,'center');return;}
 for(let y=20;y<h;y+=24){c.strokeStyle='#193044';c.lineWidth=.5;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
 const cx=w*.50,cy=h*.28,scale=clamp(w/380,.66,1.3),xx=clamp(S.x/(S.geom.R*.55),-1.2,1.2)*50*scale;
 const drawPend=(mode,px,py,index)=>{let ang=clamp(mode.q,-1.15,1.15),L=clamp(mode.L*80,65,122)*scale,bx=px+L*Math.sin(ang),by=py+L*Math.cos(ang);c.strokeStyle='#88abca';c.lineWidth=3;c.beginPath();c.moveTo(px,py);c.lineTo(bx,by);c.stroke();c.strokeStyle='#315c76';c.lineWidth=1.5;c.beginPath();c.arc(px,py,L*.36,Math.PI*.5-ang,Math.PI*.5,ang>=0);c.stroke();c.fillStyle='#c4deec';c.beginPath();c.arc(px,py,5,0,TAU);c.fill();let g=c.createRadialGradient(bx-5,by-6,2,bx,by,17);g.addColorStop(0,index?'#fac5ff':'#adfaff');g.addColorStop(1,index?'#a04cca':'#0099b8');c.fillStyle=g;c.beginPath();c.arc(bx,by,15,0,TAU);c.fill();text(c,'m'+(index+1),bx,by+4,'#062035',10,'center','800');text(c,'L'+(index+1)+' = '+fmt(mode.L,2)+'m',px,py-20,'#a7c7dd',10,'center')};
 const drawSpring=(mode,px,py,index)=>{let x=clamp(mode.q/Math.max(.1,S.geom.R),-.75,.75)*58*scale;let x0=px-82*scale,xe=px+62*scale+x;let yy=py+58*scale;c.fillStyle='#66849a';c.fillRect(x0-8,yy-26,8,53);c.strokeStyle='#91b4ce';c.lineWidth=2;c.beginPath();c.moveTo(x0,yy);for(let j=0;j<=14;j++){let nx=x0+(xe-x0-16)*j/14;let ny=yy+(j%2?11:-11);if(!j)c.moveTo(nx,yy);else c.lineTo(nx,ny)}c.lineTo(xe-16,yy);c.stroke();c.fillStyle=index?'#b879e1':'#38c7d6';roundPath(c,xe-16,yy-20,39,40,6);c.fill();text(c,'m'+(index+1),xe+3,yy+4,'#052238',11,'center','800');c.strokeStyle='#637f98';c.lineWidth=2;c.beginPath();c.moveTo(x0,yy+31);c.lineTo(xe,yy+31);c.stroke();text(c,'k'+(index+1)+' / c'+(index+1),px,py-5,'#9cbdd1',10,'center')};
 const drawImp=()=>{c.fillStyle='#567084';roundPath(c,cx-55,cy+143,110,35,6);c.fill();text(c,'mᵢ   rigidly entrained',cx,cy+164,'#e0f1ff',11,'center')};
 if(C.model==='pendulum'){drawPend(S.modes[0],cx,cy+9,0)}else if(C.model==='spring'){drawSpring(S.modes[0],cx,cy+7,0)}else if(C.model==='multi'){drawPend(S.modes[0],cx-w*.22,cy+4,0);drawPend(S.modes[1],cx+w*.22,cy+4,1)}else if(C.model==='convective'){drawSpring(S.modes[0],cx,cy-8,0);drawImp()}else{drawPend(S.modes[0],cx-w*.21,cy+4,0);drawSpring(S.modes[1],cx+w*.17,cy+1,1)}
 c.strokeStyle='#5b7e98';c.lineWidth=5;c.beginPath();c.moveTo(25,cy-2);c.lineTo(w-25,cy-2);c.stroke();for(let i=30;i<w-20;i+=12){c.strokeStyle='#3b5d72';c.lineWidth=1;c.beginPath();c.moveTo(i,cy-2);c.lineTo(i-10,cy-11);c.stroke()}
 text(c,'BODY-FIXED NON-INERTIAL FRAME',w/2,h-14,'#769db5',10,'center','700');text(c,'a = '+fmt(S.a,2)+' m/s²',w-12,24,'#81dceb',10,'right');}

function plotValue(row,key,scope,id){if(scope==='selected')return row.byTank?.[id]?.[key]||0;return row[key]||0;}
function plot(canvasID,key,color){const {ctx:c,w,h}=sizeCanvas($(canvasID));c.clearRect(0,0,w,h);c.fillStyle='#0d1c2c';c.fillRect(0,0,w,h);const left=48,right=w-12,top=13,bottom=h-23,W=right-left,H=bottom-top;if(W<=0)return;
 const scope=$('plotScope').value,id=selectedId,arr=history.length?history:[{t:0,force:0,torque:0}],tMax=arr[arr.length-1].t,tMin=Math.max(0,tMax-38),span=Math.max(15,tMax-tMin),vis=arr.filter(r=>r.t>=tMin),refvis=reference&&reference.scope===scope&&(scope==='total'||reference.id===id)?reference.data.filter(r=>r.t>=tMin&&r.t<=tMin+span):[];
 let ma=.001;for(const row of vis)ma=Math.max(ma,Math.abs(plotValue(row,key,scope,id)/1000));for(const row of refvis)ma=Math.max(ma,Math.abs(plotValue(row,key,scope,id)/1000));ma*=1.18;const pow=10**Math.floor(Math.log10(ma)),yMax=Math.ceil(ma/pow*2)/2*pow;
 c.strokeStyle='#253d53';c.lineWidth=.8;for(let j=0;j<5;j++){const y=top+H*j/4;c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();const val=yMax*(1-j/2);text(c,fmt(val,Math.abs(yMax)<1?3:1),left-7,y+3,'#83a0b7',10,'right');}for(let i=0;i<5;i++){const x=left+W*i/4;c.beginPath();c.moveTo(x,top);c.lineTo(x,bottom);c.stroke();text(c,fmt(tMin+span*i/4,span<20?1:0)+'s',x,bottom+14,'#7998ae',10,'center');}
 const trace=(data,stroke,opacity,dash)=>{if(data.length<2)return;c.save();c.beginPath();c.rect(left,top,W,H);c.clip();c.strokeStyle=stroke;c.globalAlpha=opacity;c.lineWidth=dash?1.4:1.8;c.lineJoin='round';c.setLineDash(dash?[5,4]:[]);c.beginPath();for(let i=0;i<data.length;i++){const row=data[i],x=left+(row.t-tMin)/span*W,y=top+H/2-(plotValue(row,key,scope,id)/1000)/yMax*H/2;if(!i)c.moveTo(x,y);else c.lineTo(x,y);}c.stroke();c.setLineDash([]);c.restore();};
 trace(refvis,'#b0bdcd',.7,true);trace(vis,color,1,false);
}
const modelTitles={pendulum:'Single nonlinear pendulum',spring:'Single spring–mass–damper',multi:'Two-mode pendulum analog',convective:'Impulsive + convective masses',hybrid:'Hybrid pendulum / spring'};
const modelNotes={pendulum:'<strong>Nonlinear angular oscillator.</strong> Equivalent length L = gₑ/ω₁².',spring:'<strong>Linear spring–mass oscillator.</strong> An effective spring and dashpot attach the convective mass.',multi:'<strong>Two antisymmetric modes.</strong> Each pendulum represents a different free-surface mode.',convective:'<strong>Impulsive and convective masses.</strong> The remaining liquid contributes to the rigid reaction.',hybrid:'<strong>Combined analog.</strong> Mode 1 is a nonlinear pendulum and mode 2 is a spring oscillator.'};
function updateStatic(){
 const st=selectedState();
 if(!st)return;
 const cfg=st.cfg;
 $('schematicName').textContent=cfg.tankName+' · '+modelTitles[cfg.model];
 const massNote=cfg.autoMass&&cfg.geometry==='cylinder'?'Modal masses follow the cylindrical solution.':'Modal mass uses the prescribed participation fraction.';
 $('modelExplanation').innerHTML=modelNotes[cfg.model]+'<p>'+st.notes+' '+massNote+' <span id="viscosityReadout"></span></p>';
 updateSelectedMetrics(st);
}

function updateSelectedMetrics(st){
 if(!st)return;
 const fundamental=st.modes[0];
 $('viscosityReadout').textContent=fundamental?'Estimated viscous damping: '+fmt(st.viscZeta*100,3)+' percentage points.':'';
 $('dampingPill').textContent=fundamental?'ζ '+fmt(st.zeta*100,2)+'%':'No modal damping';
 $('liquidMass').textContent=fmt(st.mTotal/1000,3)+' t';
 $('fillRead').textContent=fmt(st.fill,1)+'%';
 $('axialRead').textContent=fmt(C.axialG,1)+' g';
 $('massConv').textContent=fmt(st.sloshMass/1000,3)+' t';
 $('lengthEq').textContent=fundamental?fmt(fundamental.L,2)+' m':'—';
 $('periodEq').textContent=fundamental?fmt(TAU/st.w1,2)+' s':'—';
 $('freqStat').textContent=fundamental?fmt(st.w1/TAU,2)+' Hz':'—';
 if(!fundamental){$('resonancePill').textContent=st.mTotal===0?'TANK EMPTY':'NO FREE SURFACE';}
 else if(C.drive==='sine'){
  const distance=Math.abs(C.driveFreq/(st.w1/TAU)-1);
  $('resonancePill').textContent=distance<.12?'NEAR RESONANCE':distance<.3?'APPROACHING MODE':'OFF RESONANCE';
 }else{$('resonancePill').textContent=C.drive==='chirp'?'SWEEP TEST':C.drive==='free'?'FREE DECAY':'TRANSIENT';}
 updateDepletion(st);
}

function updateDepletion(st){
 const rate=st.cfg.drainRate;
 $('depletionReadout').hidden=rate<=0;
 if(rate<=0){
  $('depletionContext').textContent='Compare the mass remaining in a cylindrical tank with the constant-flow prediction.';
  return;
 }
 const expected=Math.max(0,st.initialMass-(st.cfg.enabled?rate*simTime:0));
 const error=Math.abs(st.mTotal-expected);
 $('depletionContext').textContent=`${st.cfg.tankName} · ${fmt(rate,2)} kg/s prescribed withdrawal · ${fmt(st.fill,1)}% full by volume`;
 $('depletionInitial').textContent=fmt(st.initialMass,2)+' kg';
 $('depletionRemaining').textContent=fmt(st.mTotal,2)+' kg';
 $('depletionWithdrawn').textContent=fmt(st.initialMass-st.mTotal,2)+' kg';
 $('depletionExpected').textContent=fmt(expected,2)+' kg';
 const schedule=!st.cfg.enabled?'Tank disabled.':st.mTotal===0?`Tank empty. Predicted dry time ${fmt(st.initialMass/rate,2)} s.`:`Predicted dry time ${fmt(st.initialMass/rate,2)} s after reset.`;
 $('depletionStatus').textContent=`${schedule} Mass error ${fmt(error,6)} kg.`;
}

function scoreUpdate(dt){const on=activeStates().filter(st=>st.modes.length);const normalized=Math.max(0,...on.map(st=>Math.abs(st.x)/Math.max(st.geom.R,.1)));const minZeta=Math.min(1,...on.map(st=>st.zeta));const normTorque=Math.abs(S.torque)/Math.max(1,S.mTotal*S.g*Math.max(1,...on.map(st=>st.cfg.radius)));let good=false,description='';
 if(C.challenge==='torque'){good=normTorque<.035;description='Keep |vehicle pitch moment| / (m_liquid × g_eff × R_max) below 0.035 for 15 s.';}else if(C.challenge==='baffle'){good=minZeta>=.035&&normalized<.12;description='Get ≥3.5% damping and <12% normalized displacement in every enabled tank for 15 s.';}else{good=normalized<.12;description='Maintain <12% radius displacement in every enabled tank for 15 s.';}
 if(simTime<.7||on.length===0)good=false;steadyTime=good?steadyTime+dt:Math.max(0,steadyTime-2*dt);score=Math.round(clamp(100*steadyTime/15,0,100));$('scoreStat').textContent=String(score);$('challengeProgress').style.width=score+'%';$('challengeTitle').textContent=score>=100?'✓ Challenge passed':{stability:'Multi-tank slosh stability',torque:'Vehicle attitude protection',baffle:'Multi-tank baffle design'}[C.challenge];$('challengeText').textContent=description;}
function updateMetrics(){metrics();const st=selectedState();$('timeStat').innerHTML=fmt(simTime,1)+' <span class="u">s</span>';$('shiftStat').textContent=fmt(st?.x||0,3)+' m';$('forceStat').textContent=fmt(S.force/1000,2)+' kN';$('torqueStat').textContent=fmt(S.torque/1000,2)+' kN·m';$('energyEq').textContent=fmt(st?.energy/1000||0,1)+' kJ';$('runLed').innerHTML=running?'<i></i><span>RUNNING</span>':'<i style="background:#ffaa6c;box-shadow:none"></i><span style="color:#ffaa6c">PAUSED</span>';$('playTop').textContent=running?'Ⅱ Pause':'▶ Run';updateSelectedMetrics(st);updateTableLive();}
function loop(now){if(!lastFrame)lastFrame=now;const elapsed=clamp((now-lastFrame)/1000,0,.12);lastFrame=now;if(running){accumulator+=elapsed*C.speed;const dt=.008;let count=0;while(accumulator>=dt&&count<150){integrate(dt);accumulator-=dt;count++;}if(count>=150)accumulator=0;}
 if(frames++%3===0)updateMetrics();tankDraw();modelDraw();if(frames%3===0){plot('forcePlot','force','#4cdded');plot('torquePlot','torque','#e99cff');}requestAnimationFrame(loop);}
function applyPreset(name){const preset=presets[name];if(!preset)return;for(const id of globalFields)if(Object.prototype.hasOwnProperty.call(preset,id))C[id]=preset[id];const t=selectedCfg();t.drainRate=0;for(const id of tankFields)if(Object.prototype.hasOwnProperty.call(preset,id))t[id]=preset[id];if(preset.propellant){let liq=fluids[preset.propellant];if(liq)for(const field of ['viscosity','surfaceTension','temperature'])t[field]=liq[field];}if(name==='depletion')t.enabled=true;syncSelectedInputs();rebuild();if(name==='resonance'){$('driveFreq').value=clamp(selectedState().w1/TAU,.05,3).toFixed(2);C.driveFreq=Number($('driveFreq').value);rebuild();}$('scenario').value=name;}
function changeTankField(id){const t=selectedCfg();if(!t)return;let val=valueFor(id);if(id==='tankName')val=String(val).trim().slice(0,38)||'Unnamed tank';t[id]=val;
 if(id==='propellant'&&val!=='custom'){const f=fluids[val];for(const k of ['density','viscosity','surfaceTension','temperature'])t[k]=f[k];syncSelectedInputs();}
 if(['density','viscosity','surfaceTension','temperature'].includes(id)&&t.propellant!=='custom'){t.propellant='custom';$('propellant').value='custom';}
 if(id==='geometry'&&val==='sphere')t.height=2*t.radius;else if(id==='radius'&&t.geometry==='sphere')t.height=2*t.radius;
 syncSelectedInputs();rebuild();$('scenario').value='custom';}
function changeGlobalField(id){if(id==='speed'){C.speed=Number($('speed').value);return;}if(id==='challenge'){C.challenge=$('challenge').value;steadyTime=0;score=0;return;}C[id]=valueFor(id);updateLabels();rebuild();$('scenario').value='custom';}
function download(filename,contents,mime){const b=new Blob([contents],{type:mime}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1300);}
function csvSafeNum(v){return Number.isFinite(v)?v.toFixed(7):'';}
function exportCSV(){
 const headers=['time_s','base_lateral_accel_m_s2','combined_slosh_reaction_N','combined_total_lateral_shear_N','vehicle_pitch_moment_N_m','slosh_only_pitch_moment_N_m','combined_energy_J'];
 const existing=['local_accel_m_s2','shift_m','slosh_force_N','total_shear_N','pitch_moment_N_m','slosh_moment_N_m','energy_J','mode1_Hz'];
 const depletion=['remaining_mass_kg','remaining_fill_pct','withdrawn_mass_kg','active_drain_rate_kg_s'];
 const column=(tank,key)=>tank.id.replace(/[^A-Za-z0-9_]/g,'_')+'_'+key;
 for(const tank of tanks)headers.push(...existing.map(key=>column(tank,key)));
 headers.push('total_remaining_mass_kg','total_withdrawn_mass_kg');
 for(const tank of tanks)headers.push(...depletion.map(key=>column(tank,key)));
 const rows=history.map(row=>{
  const fields=[row.t,row.a,row.force,row.net,row.torque,row.sloshTorque,row.energy];
  for(const tank of tanks){const p=row.byTank[tank.id]||{};fields.push(p.a,p.x,p.force,p.net,p.torque,p.sloshTorque,p.energy,p.freq);}
  fields.push(row.mass,row.withdrawn);
  for(const tank of tanks){const p=row.byTank[tank.id]||{};fields.push(p.mass,p.remainingFill,p.withdrawn,p.drainRate);}
  return fields.map(csvSafeNum).join(',');
 });
 download('slosh_multitank_telemetry.csv',headers.join(',')+'\n'+rows.join('\n'),'text/csv;charset=utf-8');
}
function sanitizeConfig(obj){const cleaned={...baseTank,autoMass:false};for(const k of tankFields){if(!Object.prototype.hasOwnProperty.call(obj,k))continue;const el=$(k),v=obj[k];if(el.type==='checkbox')cleaned[k]=!!v;else if(numberFields.includes(k)){let n=Number(v);if(!Number.isFinite(n))continue;cleaned[k]=clamp(n,Number(el.min||-1e6),Number(el.max||1e6));}else if(el.tagName==='SELECT'){if([...el.options].some(o=>o.value===v))cleaned[k]=v;}else cleaned[k]=String(v).slice(0,38);}cleaned.enabled=obj.enabled!==false;if(cleaned.geometry==='sphere')cleaned.height=2*cleaned.radius;return cleaned;}
function sanitizeGlobal(obj){
 const cleaned={...baseGlobal};
 for(const key of globalFields){
  if(!Object.hasOwn(obj,key))continue;
  const input=$(key),value=obj[key];
  if(input.type==='checkbox'){if(typeof value==='boolean')cleaned[key]=value;}
  else if(input.tagName==='SELECT'){
   if([...input.options].some(option=>option.value===String(value)))cleaned[key]=numberFields.includes(key)?Number(value):value;
  }else{
   const number=Number(value);
   if(Number.isFinite(number))cleaned[key]=clamp(number,Number(input.min||-Infinity),Number(input.max||Infinity));
  }
 }
 return cleaned;
}
function setPlotReference(){if(reference){reference=null;$('pinTrace').textContent='⌖ Pin reference';}else if(history.length>1){reference={data:history.map(r=>({...r,byTank:{...r.byTank}})),scope:$('plotScope').value,id:selectedId,description:$('plotScope').value==='selected'?selectedCfg().tankName:'vehicle'};$('pinTrace').textContent='✕ Clear reference';}for(const el of document.querySelectorAll('.comparisonLegend'))el.textContent=reference?' · · reference ('+reference.description+')':'';}
for(const id of tankFields){const el=$(id);if(!el)throw Error('Missing control '+id);if(el.type==='range'){el.addEventListener('input',updateLabels);el.addEventListener('change',()=>changeTankField(id));}else if(id==='tankName'){el.addEventListener('change',()=>changeTankField(id));}else el.addEventListener('change',()=>changeTankField(id));}
for(const id of globalFields){const el=$(id);if(!el)throw Error('Missing control '+id);if(el.type==='range'){el.addEventListener('input',updateLabels);el.addEventListener('change',()=>changeGlobalField(id));}else el.addEventListener('change',()=>changeGlobalField(id));}
$('scenario').addEventListener('change',()=>applyPreset($('scenario').value));
$('runDepletionTest').onclick=()=>{running=true;applyPreset('depletion');};
$('addTank').onclick=()=>{if(tanks.length>=12)return;const last=tanks.reduce((a,b)=>!a||b.posZ<a.posZ?b:a,null),newTank=createTank({tankName:'Tank '+nextTankNumber,propellant:'rp1',density:fluids.rp1.density,viscosity:fluids.rp1.viscosity,surfaceTension:fluids.rp1.surfaceTension,temperature:fluids.rp1.temperature,posZ:Number(((last?.posZ||0)-(last?.height||0)/2-3.8).toFixed(1)),fill:68});tanks.push(newTank);selectedId=newTank.id;syncSelectedInputs();rebuild();$('scenario').value='custom';};
$('addTankQuick').onclick=()=>{$('addTank').click();$('fleetDetails').open=true;$('fleetDetails').scrollIntoView({behavior:'smooth',block:'start'});};
$('duplicateTank').onclick=()=>{if(tanks.length>=12)return;const t=selectedCfg(),clone=createTank({...t,tankName:t.tankName+' copy',posZ:t.posZ-(t.height+1)});tanks.push(clone);selectedId=clone.id;syncSelectedInputs();rebuild();$('scenario').value='custom';};
$('removeTank').onclick=()=>{if(tanks.length<=1)return;const index=tanks.findIndex(t=>t.id===selectedId);tanks.splice(index,1);selectedId=tanks[Math.min(index,tanks.length-1)].id;syncSelectedInputs();rebuild();$('scenario').value='custom';};
$('tankCanvas').addEventListener('click',e=>{const box=$('tankCanvas').getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;const hits=hitRegions.filter(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);if(hits.length){selectTank(hits[hits.length-1].id);}});
$('playTop').onclick=()=>{running=!running;accumulator=0;updateMetrics();};$('resetTop').onclick=()=>rebuild();$('pinTrace').onclick=setPlotReference;
$('kickLeft').onclick=()=>{shake={time:simTime,accel:-4.5};};$('kickRight').onclick=()=>{shake={time:simTime,accel:4.5};};
$('kickOff').onclick=()=>{
 // Switch off the excitation without changing the liquid state or the time history.
 C.drive='free';
 C.pitchEnabled=false;
 shake={time:simTime,accel:0};
 writeGroup(['drive','pitchEnabled'],C);
 $('scenario').value='custom';
 updateLabels();
 updateMetrics();
};
$('plotScope').onchange=()=>{plot('forcePlot','force','#4cdded');plot('torquePlot','torque','#e99cff');};$('exportCsv').onclick=exportCSV;
$('saveConfig').onclick=()=>download('slosh_multitank_configuration.json',JSON.stringify({version:2,vehicleSettings:readGroup(globalFields),tanks,selectedTankId:selectedId,scenario:$('scenario').value},null,2),'application/json');
$('loadConfig').onclick=()=>$('fileIn').click();
$('fileIn').onchange=async e=>{
 const file=e.target.files?.[0];
 if(!file)return;
 try{
  const setup=JSON.parse(await file.text());
  let incoming, settings, selectedIndex=0;
  if(setup.version===2&&Array.isArray(setup.tanks)){
   if(setup.tanks.length<1||setup.tanks.length>12)throw Error('Tank count must be 1–12');
   incoming=setup.tanks.map(sanitizeConfig);
   settings=sanitizeGlobal(setup.vehicleSettings||{});
   selectedIndex=Math.max(0,setup.tanks.findIndex(tank=>tank.id===setup.selectedTankId));
  }else if(setup.settings&&typeof setup.settings==='object'){
   const old=setup.settings;
   incoming=[sanitizeConfig({...old,posZ:old.lever??6,tankName:'Imported tank'})];
   settings=sanitizeGlobal(old);
  }else throw Error('Unrecognized configuration format');
  nextTankNumber=1;
  tanks=incoming.map(createTank);
  selectedId=tanks[selectedIndex].id;
  C=settings;
  $('scenario').value='custom';
  if(reference)setPlotReference();
  syncSelectedInputs();
  rebuild();
 }catch(err){alert('Invalid setup JSON: '+err.message);}
 finally{e.target.value='';}
};
$('helpBtn').onclick=()=>{
 $('helpModal').classList.add('open');
 $('closeHelp').focus();
};
$('closeHelp').onclick=()=>{
 $('helpModal').classList.remove('open');
 $('helpBtn').focus();
};
$('helpModal').onclick=e=>{if(e.target===$('helpModal'))$('closeHelp').click();};
document.addEventListener('keydown',e=>{
 if($('helpModal').classList.contains('open')){
  if(e.code==='Escape')$('closeHelp').click();
  return;
 }
 if(e.defaultPrevented||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,select,textarea,button,a,summary,[contenteditable]'))return;
 const shortcut={Space:'playTop',ArrowLeft:'kickLeft',ArrowRight:'kickRight'}[e.code];
 if(shortcut){e.preventDefault();$(shortcut).click();}
});
// Initial configuration: one launch-vehicle LOX tank. Existing users can add independent tanks.
tanks=[createTank(baseTank)];selectedId=tanks[0].id;syncSelectedInputs();$('scenario').value='liftoff';rebuild();requestAnimationFrame(loop);
})();

