
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sim = $('simCanvas'), ctx = sim.getContext('2d');
  const graph = $('energyCanvas'), gc = graph.getContext('2d');
  const PI = Math.PI, RAD = PI/180, DT = 1/300;
  const STEP_SECONDS = 0.1;
  const RECORD_LIMIT = 2000;
  const SAMPLE_STEPS = 18;
  const colors = {upper: '#a9c9ed', lower: '#ffc78b', comparison: '#e79caa', total: '#edf3fa'};
  const params = {a1:120,a2:-10,l1:1.15,l2:1.05,m1:1,m2:1,g:9.81,damping:0};
  const fmt = {a1:v=>`${Math.round(v)}°`,a2:v=>`${Math.round(v)}°`,l1:v=>`${v.toFixed(2)} m`,l2:v=>`${v.toFixed(2)} m`,m1:v=>`${v.toFixed(1)} kg`,m2:v=>`${v.toFixed(1)} kg`,g:v=>`${v.toFixed(2)} m/s²`,damping:v=>`${v.toFixed(3)} s⁻¹`};
  let state=[120*RAD,0,-10*RAD,0], alternate=null;
  let running=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let speed=1, trailsOn=true, compareOn=false, perturbation=0.1, simTime=0, accumulator=0, lastFrame=0;
  let energy0=0, energyHistory=[], primaryTrail=[], secondaryTrail=[], comparisonTrail=[], sampleCounter=0;
  let needsDraw=true;
  let cw=800,ch=550,gw=500,gh=125,dpr=1, view=null, dragging=null;

  function derivative(s) {
    const [a,w,b,v]=s, {m1,m2,l1,l2,g,damping:d}=params;
    const delta=a-b, c=Math.cos(delta), sn=Math.sin(delta);
    const M11=(m1+m2)*l1*l1, M12=m2*l1*l2*c, M22=m2*l2*l2;
    const rhs1=-m2*l1*l2*sn*v*v-(m1+m2)*g*l1*Math.sin(a)-d*M11*w;
    const rhs2= m2*l1*l2*sn*w*w-m2*g*l2*Math.sin(b)-d*M22*v;
    const det=M11*M22-M12*M12;
    return [w,(rhs1*M22-rhs2*M12)/det,v,(rhs2*M11-rhs1*M12)/det];
  }
  function rk4(s,dt) {
    const k1=derivative(s), k2=derivative(s.map((x,i)=>x+.5*dt*k1[i]));
    const k3=derivative(s.map((x,i)=>x+.5*dt*k2[i])), k4=derivative(s.map((x,i)=>x+dt*k3[i]));
    return s.map((x,i)=>x+(dt/6)*(k1[i]+2*k2[i]+2*k3[i]+k4[i]));
  }
  function cartesian(s) {
    const {l1,l2}=params;
    const x1=l1*Math.sin(s[0]),y1=l1*Math.cos(s[0]);
    return {x1,y1,x2:x1+l2*Math.sin(s[2]),y2:y1+l2*Math.cos(s[2])};
  }
  function energies(s) {
    const [a,w,b,v]=s,{l1,l2,m1,m2,g}=params;
    const K=.5*(m1+m2)*l1*l1*w*w+.5*m2*l2*l2*v*v+m2*l1*l2*w*v*Math.cos(a-b);
    const U=(m1+m2)*g*l1*(1-Math.cos(a))+m2*g*l2*(1-Math.cos(b));
    return {K,U,E:K+U};
  }
  function separation() {
    if(!alternate) return null;
    const p=cartesian(state), q=cartesian(alternate);
    return Math.hypot(p.x2-q.x2,p.y2-q.y2);
  }
  function reading() {
    const e=energies(state);
    return {t:simTime,a1:state[0]/RAD,a2:state[2]/RAD,K:e.K,U:e.U,E:e.E,separation:separation()};
  }
  function collect() {
    energyHistory.push(reading());
    if(energyHistory.length>RECORD_LIMIT) energyHistory.shift();
  }
  function selectPreset(active=null) {
    for(const button of document.querySelectorAll('.preset')) {
      button.classList.toggle('active',button===active);
      button.setAttribute('aria-pressed',String(button===active));
    }
  }
  function syncUI(){ for (const id of Object.keys(params)){ $(id).value=String(params[id]); $(id+'Val').textContent=fmt[id](params[id]); } }
  function reset(keepRunning=running) {
    running=keepRunning;
    state=[params.a1*RAD,0,params.a2*RAD,0];
    alternate=compareOn?[params.a1*RAD,0,(params.a2+perturbation)*RAD,0]:null;
    simTime=0; accumulator=0; sampleCounter=0;
    primaryTrail=[];secondaryTrail=[];comparisonTrail=[];energyHistory=[];
    energy0=energies(state).E;
    storeTrails(); collect();
    needsDraw=true;
    updateControls();
  }
  function updateControls(){
    $('playText').textContent=running?'Pause':'Play';
    $('playBtn').setAttribute('aria-label',running?'Pause animation':'Play animation');
    $('playIcon').innerHTML=running?'<path d="M6 4v12M13 4v12"/>':'<path d="m6 4 10 6-10 6z"/>';
    $('statusText').textContent=running?'Running':'Paused';
    $('statusDot').classList.toggle('paused',!running);
    $('chaosText').hidden=!compareOn;
    $('perturbationControl').hidden=!compareOn;
    $('stepBtn').disabled=running;
    $('driftLabel').textContent=params.damping?'Energy change':'Energy drift';
  }
  function storeTrails(){
    const p=cartesian(state); primaryTrail.push({x:p.x1,y:p.y1});secondaryTrail.push({x:p.x2,y:p.y2});
    if(primaryTrail.length>700)primaryTrail.shift();
    if(secondaryTrail.length>700)secondaryTrail.shift();
    if(alternate){const q=cartesian(alternate);comparisonTrail.push({x:q.x2,y:q.y2});if(comparisonTrail.length>700)comparisonTrail.shift();}
  }
  function advance(){
    state=rk4(state,DT);
    if(alternate)alternate=rk4(alternate,DT);
    sampleCounter++;
    simTime=sampleCounter*DT;
    if(sampleCounter%6===0)storeTrails();
    if(sampleCounter%SAMPLE_STEPS===0) collect();
    needsDraw=true;
  }
  function updateReadout(){
    const e=energies(state);
    $('timeText').textContent=`t = ${simTime.toFixed(2)} s`;
    $('kineticOut').textContent=`${e.K.toFixed(2)} J`;
    $('potentialOut').textContent=`${e.U.toFixed(2)} J`;
    $('totalOut').textContent=`${e.E.toFixed(2)} J`;
    const denom=Math.max(Math.abs(energy0),.000001);
    $('driftOut').textContent=`${(100*(e.E-energy0)/denom).toFixed(3)}%`;
    if(alternate) $('chaosText').textContent=`Tip separation ${separation().toPrecision(3)} m`;
  }
  function resize(){
    dpr=Math.min(window.devicePixelRatio||1,2);
    const r=sim.getBoundingClientRect();cw=Math.max(1,r.width);ch=Math.max(1,r.height);
    sim.width=Math.round(cw*dpr);sim.height=Math.round(ch*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const gr=graph.getBoundingClientRect();gw=Math.max(1,gr.width);gh=Math.max(1,gr.height);
    graph.width=Math.round(gw*dpr);graph.height=Math.round(gh*dpr);
    gc.setTransform(dpr,0,0,dpr,0,0);
    needsDraw=true;
  }
  function camera(){
    const L=params.l1+params.l2;
    const scale=Math.min((cw-44)/(2*L),(ch-112)/(2*L));
    return {x:cw*.5,y:ch*.5,s:Math.max(1,scale)};
  }
  function point(x,y){return {x:view.x+x*view.s,y:view.y+y*view.s};}
  function drawGrid(){
    ctx.save();
    ctx.strokeStyle='rgba(169,201,237,0.09)';ctx.lineWidth=1;
    const spacing=34;
    for(let x=(view.x%spacing+spacing)%spacing;x<cw;x+=spacing){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,ch);ctx.stroke();}
    for(let y=(view.y%spacing+spacing)%spacing;y<ch;y+=spacing){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(cw,y);ctx.stroke();}
    ctx.setLineDash([3,7]);ctx.strokeStyle='rgba(169,201,237,.24)';
    ctx.beginPath();ctx.moveTo(view.x,45);ctx.lineTo(view.x,ch-52);ctx.stroke();
    ctx.restore();
  }
  function trail(points,color){
    if(points.length<2)return;
    ctx.save();ctx.lineWidth=1.8;ctx.lineJoin='round';ctx.lineCap='round';
    const start=Math.max(1,points.length-620);
    for(let i=start;i<points.length;i++){
      const a=point(points[i-1].x,points[i-1].y),b=point(points[i].x,points[i].y);
      const opacity=Math.pow((i-start+1)/(points.length-start),1.6)*.7;
      ctx.strokeStyle=`rgba(${color},${opacity.toFixed(3)})`;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    ctx.restore();
  }
  function rod(a,b,color,width){
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();
  }
  function bob(p,r,color,stroke){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*PI);ctx.fill();
    ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke();
    ctx.fillStyle='#0d1a2d';ctx.beginPath();ctx.arc(p.x,p.y,Math.max(2,r*.22),0,2*PI);ctx.fill();
  }
  function drawPendulum(){
    const p=cartesian(state), a={x:view.x,y:view.y},b=point(p.x1,p.y1),c=point(p.x2,p.y2);
    if(trailsOn){trail(primaryTrail,'169,201,237');trail(secondaryTrail,'255,199,139');if(alternate)trail(comparisonTrail,'231,156,170');}
    if(alternate){const q=cartesian(alternate),qb=point(q.x1,q.y1),qc=point(q.x2,q.y2);
      ctx.save();ctx.globalAlpha=.65;ctx.setLineDash([4,4]);rod(a,qb,colors.comparison,2);rod(qb,qc,colors.comparison,2);ctx.restore();
      ctx.beginPath();ctx.arc(qc.x,qc.y,6,0,2*PI);ctx.fillStyle=colors.comparison;ctx.fill();
      ctx.setLineDash([3,5]);ctx.strokeStyle=colors.comparison;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(c.x,c.y);ctx.lineTo(qc.x,qc.y);ctx.stroke();ctx.setLineDash([]);
    }
    rod(a,b,colors.upper,3.5);rod(b,c,colors.lower,3.5);
    bob(b,Math.max(7,Math.min(16,8+3.2*Math.sqrt(params.m1))),colors.upper,'#e0edfb');
    bob(c,Math.max(8,Math.min(19,9+3.8*Math.sqrt(params.m2))),colors.lower,'#ffe4c5');
    ctx.save();ctx.fillStyle='#7893b1';ctx.beginPath();ctx.arc(a.x,a.y,7,0,2*PI);ctx.fill();
    ctx.fillStyle='#0d1a2d';ctx.beginPath();ctx.arc(a.x,a.y,2.8,0,2*PI);ctx.fill();
    ctx.font='12px Segoe UI, sans-serif';ctx.fillStyle=colors.upper;ctx.fillText('m₁',b.x+15,b.y-13);ctx.fillStyle=colors.lower;ctx.fillText('m₂',c.x+17,c.y-13);
    ctx.restore();
  }
  function drawGraph(){
    gc.clearRect(0,0,gw,gh);
    const samples=energyHistory.slice(-650);if(!samples.length)return;
    const pad={l:9,r:10,t:9,b:14};const plotW=gw-pad.l-pad.r, plotH=gh-pad.t-pad.b;
    const maxE=Math.max(1,energy0*1.1,...samples.map(p=>Math.max(p.E,p.K,p.U)*1.12));
    gc.lineWidth=1;gc.strokeStyle='#354962';
    for(let i=0;i<=3;i++){const y=pad.t+i*plotH/3;gc.beginPath();gc.moveTo(pad.l,y);gc.lineTo(gw-pad.r,y);gc.stroke();}
    const first=samples[0].t,last=samples[samples.length-1].t;
    const span=Math.max(1.5,last-first);
    const series=[['U',colors.upper],['K',colors.lower],['E',colors.total]];
    for(const [key,color] of series){
      gc.strokeStyle=color;gc.lineWidth=key==='E'?1.6:1.5;gc.beginPath();
      samples.forEach((p,i)=>{const x=pad.l+(p.t-first)/span*plotW;const y=pad.t+plotH*(1-p[key]/maxE);if(i===0)gc.moveTo(x,y);else gc.lineTo(x,y);});gc.stroke();
    }
    $('chartLeft').textContent=`${first.toFixed(1)} s`;
    $('chartRight').textContent=`${(first+span).toFixed(1)} s`;
  }
  function draw(){
    if(cw<=1||ch<=1)return;
    ctx.clearRect(0,0,cw,ch);view=camera();drawGrid();drawPendulum();drawGraph();
  }
  function frame(t){
    const elapsed=lastFrame?Math.min((t-lastFrame)/1000,.08):0;lastFrame=t;
    if(running){accumulator+=elapsed*speed;let steps=0;
      while(accumulator>=DT && steps<160){advance();accumulator-=DT;steps++;}
      if(steps===160)accumulator=0;
    }
    if(needsDraw){updateReadout();draw();needsDraw=false;}
    requestAnimationFrame(frame);
  }
  function sliderChange(id){
    params[id]=Number($(id).value);$(id+'Val').textContent=fmt[id](params[id]);
    selectPreset();reset(false);
  }
  for(const id of Object.keys(params))$(id).addEventListener('input',()=>sliderChange(id));
  const presets={
    chaotic:{a1:120,a2:-10,l1:1.15,l2:1.05,m1:1,m2:1,g:9.81,damping:0},
    gentle:{a1:20,a2:12,l1:1.15,l2:1.05,m1:1,m2:1,g:9.81,damping:0},
    symmetric:{a1:90,a2:-90,l1:1,l2:1,m1:1,m2:1,g:9.81,damping:0},
    unstable:{a1:179,a2:178,l1:1.15,l2:1.05,m1:1,m2:1,g:9.81,damping:0}
  };
  document.querySelectorAll('.preset').forEach(btn=>btn.addEventListener('click',()=>{
    Object.assign(params,presets[btn.dataset.preset]);syncUI();selectPreset(btn);reset();
  }));
  $('playBtn').addEventListener('click',()=>{running=!running;accumulator=0;updateControls();});
  $('resetBtn').addEventListener('click',()=>reset());
  $('stepBtn').addEventListener('click',()=>{
    if(running) return;
    for(let i=0;i<Math.round(STEP_SECONDS/DT);i++) advance();
    updateReadout();
  });
  $('speedSelect').addEventListener('change',e=>speed=Number(e.target.value));
  $('trailToggle').addEventListener('change',e=>{trailsOn=e.target.checked;needsDraw=true;});
  $('chaosToggle').addEventListener('change',e=>{compareOn=e.target.checked;reset(running);});
  $('perturbation').addEventListener('change',e=>{
    perturbation=Number.isFinite(e.target.valueAsNumber)?Math.max(0.001,Math.min(10,e.target.valueAsNumber)):perturbation;
    e.target.value=String(perturbation);
    if(compareOn) reset();
  });
  $('exportBtn').addEventListener('click',()=>{
    const rows=energyHistory.at(-1)?.t===simTime?energyHistory:[...energyHistory,reading()].slice(-RECORD_LIMIT);
    const lines=['time_s,theta1_deg,theta2_deg,kinetic_J,potential_J,total_J,tip_separation_m,initial_offset_deg',...rows.map(r=>[r.t,r.a1,r.a2,r.K,r.U,r.E,r.separation,compareOn?perturbation:null].map(x=>x===null?'':x.toFixed(6)).join(','))];
    const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='double_pendulum_energy.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
  function canvasPos(e){const r=sim.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  function setAngleDragged(e){
    if(!dragging)return;
    const mouse=canvasPos(e),first=cartesian(state);const origin=dragging==='upper'?{x:view.x,y:view.y}:point(first.x1,first.y1);
    const angle=Math.atan2(mouse.x-origin.x,mouse.y-origin.y);
    const id=dragging==='upper'?'a1':'a2';params[id]=Math.round(Math.max(-180,Math.min(180,angle/RAD)));
    state=[params.a1*RAD,0,params.a2*RAD,0];
    $(id).value=String(params[id]);$(id+'Val').textContent=fmt[id](params[id]);
    selectPreset();reset(false);
  }
  sim.addEventListener('pointerdown',e=>{
    if(!view)return;
    const mouse=canvasPos(e),p=cartesian(state),b=point(p.x1,p.y1),c=point(p.x2,p.y2);
    const d1=Math.hypot(mouse.x-b.x,mouse.y-b.y),d2=Math.hypot(mouse.x-c.x,mouse.y-c.y);
    if(Math.min(d1,d2)>35)return;
    dragging=d2<=d1?'lower':'upper';sim.classList.add('dragging');sim.setPointerCapture(e.pointerId);setAngleDragged(e);
  });
  sim.addEventListener('pointermove',e=>{if(dragging)setAngleDragged(e);});
  function endDrag(){dragging=null;sim.classList.remove('dragging');}
  sim.addEventListener('pointerup',endDrag);sim.addEventListener('pointercancel',endDrag);
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.repeat||document.activeElement.closest('a, input, select, textarea, button, [contenteditable]'))return;
    if(e.code==='Space'){e.preventDefault();$('playBtn').click();}
    else if(e.key.toLowerCase()==='r')reset();
  });
  if(window.ResizeObserver){new ResizeObserver(resize).observe($('frame'));new ResizeObserver(resize).observe(graph);}
  else window.addEventListener('resize',resize);
  resize();syncUI();selectPreset(document.querySelector('[data-preset="chaotic"]'));reset();requestAnimationFrame(frame);
})();
