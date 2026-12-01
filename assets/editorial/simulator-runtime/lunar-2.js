
'use strict';
const $=id=>document.getElementById(id), PI=Math.PI, RAD=PI/180, DEG=180/PI;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,Number.isFinite(v)?v:a));
const fmt=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—';
const len2=(x,z)=>Math.hypot(x,z);
const missions=[
{name:'Mare Tranquillitatis',zone:'TRANQUILITY',subtitle:'Precision descent · training',description:'A calm approach toward a surveyed flat landing site. Your first controlled lunar touchdown.',start:[148,340,-120],velocity:[-3.4,-6,2.7],fuel:1,radius:29},
{name:'High-Energy Descent',zone:'OCEANUS PROCELLARUM',subtitle:'Fast horizontal approach',description:'High initial lateral velocity and long braking distance. Guidance must cancel both velocity components.',start:[310,790,-240],velocity:[-17,-13,9],fuel:1,radius:32},
{name:'Crater Rim Diversion',zone:'ARISTARCHUS',subtitle:'Offset approach · hazardous terrain',description:'Begin beyond a steep crater with a strong crossrange error. Target the illuminated plateau.',start:[-340,420,250],velocity:[13,-7,-10],fuel:.9,radius:26},
{name:'Propellant Emergency',zone:'FRA MAURO',subtitle:'Low reserve · constrained thrust',description:'Reduced initial fuel leaves little margin for aggressive maneuvering. Conserve impulse.',start:[105,245,105],velocity:[-3,-7,-3],fuel:.35,radius:26},
{name:'Night-Side Precision',zone:'SHACKLETON',subtitle:'Low sun · demanding tolerance',description:'Poor surface lighting and displaced entry geometry make the final approach harder.',start:[-280,530,-85],velocity:[11,-11,-1],fuel:.83,radius:24}
];
const descriptions={
 manual:'Control throttle, pitch, roll, yaw, and horizontal RCS translation.',
 pid:'PID feedback corrects lateral drift and follows a descent speed that decreases with altitude.',
 lqr:'Quadratic state feedback corrects lateral position and speed while a separate loop regulates descent rate.',
 polynomial:'A quintic trajectory connects the current flight state to the pad. Position and velocity feedback track the reference descent.',
 zem:'Zero-effort miss and velocity estimate where an unforced descent would end and steer to correct both errors.',
 mpc:'Model predictive control replans seven seconds of motion four times per simulated second. It balances tracking and control effort within thrust and tilt limits.',
 mpsp:'Model predictive static programming uses terminal position and velocity errors to correct a sequence of remaining thrust commands.',
 suicide:'Coast until the estimated braking point, then perform a late braking burn while correcting lateral drift.',
 hover:'Hold the position and altitude at which hover was engaged.',
 custom:'Run a JavaScript guidance function in a Web Worker. Open the code editor to compile it.'
};
const exampleCode=`// SELENE 3D — CUSTOM PRECISION GUIDANCE EXAMPLE
// state.position / state.velocity use metres and metres/second.
// x = east, y = up, z = north; target is the landing pad.
// pitch / roll / yaw output is in DEGREES, throttle is 0..1.
function guidance(state, tools) {
  const h = Math.max(0, state.radarAltitude);
  const xError = state.position.x - state.target.x;
  const zError = state.position.z - state.target.z;

  // Horizontal PD acceleration commands (m/s²).
  const ax = tools.clamp(-0.015 * xError - 0.22 * state.velocity.x, -1.7, 1.7);
  const az = tools.clamp(-0.015 * zError - 0.22 * state.velocity.z, -1.7, 1.7);

  // Descent-rate schedule: slower as the ground approaches.
  const desiredVy = -Math.min(21, 0.55 + 0.58 * Math.sqrt(2 * h * 1.4));
  const ay = tools.clamp(0.90 * (desiredVy - state.velocity.y), -1.5, 2.8);

  // Tilt to produce the requested horizontal acceleration.
  const lift = state.gravity + ay;
  const desiredPitch = Math.atan2(az, lift);
  const desiredRoll = -Math.atan2(ax, lift);
  const demandedAcceleration = Math.hypot(ax, lift, az);

  return {
    throttle: tools.clamp(state.mass * demandedAcceleration / state.maxThrust, 0, 1),
    pitch: tools.radToDeg(desiredPitch),
    roll: tools.radToDeg(desiredRoll),
    yaw: 0
  };
}`;
// ---------- Vector, matrix and terrain utilities ----------
const v3=(x=0,y=0,z=0)=>[x,y,z], add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],
 dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>{const d=Math.hypot(...a)||1;return a.map(x=>x/d)};
function ident(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}
function mm(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let row=0;row<4;row++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+row]*b[c*4+k];r[c*4+row]=s}return r}
function tr(x,y,z){const m=ident();m[12]=x;m[13]=y;m[14]=z;return m}
function sc(x,y,z){const m=ident();m[0]=x;m[5]=y;m[10]=z;return m}
function rx(a){const c=Math.cos(a),s=Math.sin(a),m=ident();m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m}
function ry(a){const c=Math.cos(a),s=Math.sin(a),m=ident();m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m}
function rz(a){const c=Math.cos(a),s=Math.sin(a),m=ident();m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m}
const trs=(t,r,s)=>mm(mm(tr(...t),r||ident()),sc(...(s||[1,1,1])));
function perspective(fov,aspect,near,far){const m=new Float32Array(16),f=1/Math.tan(fov*.5);m[0]=f/aspect;m[5]=f;m[10]=(far+near)/(near-far);m[11]=-1;m[14]=2*far*near/(near-far);return m}
function lookAt(eye,target,up=[0,1,0]){let z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x),m=ident();m[0]=x[0];m[1]=y[0];m[2]=z[0];m[4]=x[1];m[5]=y[1];m[6]=z[1];m[8]=x[2];m[9]=y[2];m[10]=z[2];m[12]=-dot(x,eye);m[13]=-dot(y,eye);m[14]=-dot(z,eye);return m}
function projectWorld(p){const a=camera.vp,x=p[0],y=p[1],z=p[2];let w=a[3]*x+a[7]*y+a[11]*z+a[15];if(w<=.01)return null;let px=(a[0]*x+a[4]*y+a[8]*z+a[12])/w,py=(a[1]*x+a[5]*y+a[9]*z+a[13])/w;return [(px*.5+.5)*screen.w,(1-(py*.5+.5))*screen.h,w]}
const craterDefs=[[-290,-230,90,19],[310,230,125,24],[-450,430,210,42],[500,-330,180,35],[-650,-100,260,35],[115,-455,110,17],[740,420,250,53],[-140,630,160,25],[420,580,85,13],[-730,-550,155,20],[65,310,95,10]];
function rawHeight(x,z){let h=9.4*Math.sin(x/135)*Math.cos(z/191)+7.8*Math.sin((x+z)/246)+4.8*Math.cos(z/73)+1.8*Math.sin(x/19)*Math.sin(z/29);for(const [cx,cz,r,d] of craterDefs){const q=Math.hypot(x-cx,z-cz)/r;if(q<1){const k=1-q*q;h-=d*k*k}const dr=(q-1.035)/.18;if(Math.abs(dr)<3)h+=d*.32*Math.exp(-dr*dr)}return h}
function heightAt(x,z){const h=rawHeight(x,z),r=Math.hypot(x,z);const t=clamp((r-24)/30,0,1);const smooth=t*t*(3-2*t);return h*smooth}
const randomSeed=(seed=1)=>()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return(seed>>>0)/4294967296};
const state={phase:'ready',guidance:'manual',mission:0,t:0,steps:0,accumulator:0,scale:1,gravity:1.625,maxThrust:45000,isp:305,fuelMax:8400,dryMass:5200,ship:null,control:{throttle:0,pitch:0,roll:0,yaw:0},landingPlan:{},target:{x:0,y:0,z:0},fuelFactor:1,hoverTarget:null,trail:[],telemetry:[],report:null,logTime:0,quality:2,score:0};
const camera={view:'CHASE',theta:2.25,phi:.49,zoom:1.0,drag:false,lastX:0,lastY:0,vp:ident(),eye:[0,0,0],target:[0,0,0]};
const screen={w:1,h:1,dpr:1},keys={},holds={};let gl,program,attrib={},uni={},assets={},shaderError=null,lastRAF=0,lastHUD=0,lastFPS=0,frames=0,rafCounter=0,toastTimeout=null,worker=null,workerReady=false,workerPending=false,workerPendingAt=0,workerBusyAt=0,workerCompileTimer=null,customCommand={throttle:0,pitch:0,roll:0,yaw:0},customMessageID=0,lastWorkerSend=0,customError='',soundOn=false;
// ---------- Self-contained WebGL 3D rendering ----------
function compileShader(type,src){let sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));return sh}
function initGL(){const canvas=$('world');gl=canvas.getContext('webgl',{antialias:true,alpha:true,depth:true,powerPreference:'high-performance'})||canvas.getContext('experimental-webgl',{alpha:true});if(!gl){shaderError='This browser cannot initialize WebGL.';return false}
 const vs=`attribute vec3 aPos;attribute vec3 aNorm;attribute vec3 aTint;
uniform mat4 uVP,uModel;uniform vec3 uSun,uCamera,uTint;uniform float uEmissive;
varying vec3 vColor,vWorld;varying float vFog,vDay;
void main(){vec4 world=uModel*vec4(aPos,1.0);vec3 n=normalize(mat3(uModel)*aNorm);
float day=max(0.0,dot(n,normalize(uSun)));float light=0.21+0.90*day;
vColor=aTint*uTint*(light+uEmissive);vWorld=world.xyz;vDay=day;
vFog=clamp((length(world.xyz-uCamera)-480.0)/1850.0,0.0,0.8);
gl_Position=uVP*world;}`;
 const fs=`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vColor,vWorld;varying float vFog,vDay;
uniform float uAlpha,uSurface;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
void main(){vec3 c=vColor;
if(uSurface>0.1){vec2 p=vWorld.xz;float dunes=noise(p*0.034);float grit=noise(p*0.4);float micro=hash(floor(p*8.0));
float brightness=0.75+0.27*dunes+0.15*grit+0.08*(micro-0.5);
vec2 tile=floor(p/22.0),fr=fract(p/22.0)-0.5;vec2 ctr=vec2(hash(tile+4.1),hash(tile+5.2));fr-=0.40*(ctr-0.5);
float r=length(fr);float craterRadius=mix(.075,.27,hash(tile+9.2));float shadow=1.0-0.19*(1.0-smoothstep(craterRadius*.55,craterRadius*.88,r));
float rim=0.09*exp(-pow((r-craterRadius)/.026,2.0));
brightness*=shadow+rim;
c*=brightness;float pebbles=step(0.9975,micro)*(0.16+0.18*vDay);c+=vec3(pebbles);
}
c=mix(c,vec3(0.095,0.104,0.120),vFog);
// Preserve silvery lunar greys and warm engine highlights; sRGB is approximated.
gl_FragColor=vec4(pow(max(c,vec3(0.0)),vec3(0.93)),uAlpha);}`;
 try{const v=compileShader(gl.VERTEX_SHADER,vs),f=compileShader(gl.FRAGMENT_SHADER,fs);program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));gl.useProgram(program);for(const [k,vv] of Object.entries({pos:'aPos',normal:'aNorm',color:'aTint'}))attrib[k]=gl.getAttribLocation(program,vv);for(const [k,vv] of Object.entries({vp:'uVP',model:'uModel',sun:'uSun',camera:'uCamera',tint:'uTint',emissive:'uEmissive',alpha:'uAlpha',surface:'uSurface'}))uni[k]=gl.getUniformLocation(program,vv);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);gl.uniform3f(uni.sun,.66,.78,-.34);return true}catch(e){shaderError='WebGL shader error: '+String(e.message);return false}}
function builder(){return{v:[],i:[],vertex(p,n,c=[1,1,1]){const id=this.v.length/9;this.v.push(...p,...n,...c);return id},tri(a,b,c){this.i.push(a,b,c)},quad(a,b,c,d){this.i.push(a,b,c,a,c,d)}}}
function upload(b,mode){const mesh={vbo:gl.createBuffer(),ibo:null,count:0,mode:mode||gl.TRIANGLES,indexed:!!b.i.length};gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vbo);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(b.v),gl.STATIC_DRAW);if(mesh.indexed){mesh.ibo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(b.i),gl.STATIC_DRAW);mesh.count=b.i.length}else mesh.count=b.v.length/9;return mesh}
function deleteMesh(mesh){if(!mesh)return;gl.deleteBuffer(mesh.vbo);if(mesh.ibo)gl.deleteBuffer(mesh.ibo)}
function makeBox(){const b=builder(),face=(p,n)=>{let a=p.map(q=>b.vertex(q,n));b.quad(...a)};face([[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]],[0,0,1]);face([[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]],[0,0,-1]);face([[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]],[-1,0,0]);face([[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]],[1,0,0]);face([[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]],[0,1,0]);face([[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]],[0,-1,0]);return upload(b)}
function makeCylinder(n=12,taper=1){const b=builder();for(let k=0;k<n;k++){const a=2*PI*k/n,c=2*PI*(k+1)/n,nx=Math.cos((a+c)/2),nz=Math.sin((a+c)/2);let i=b.vertex([Math.cos(a),-.5,Math.sin(a)],[nx,0,nz]),j=b.vertex([Math.cos(c),-.5,Math.sin(c)],[nx,0,nz]),p=b.vertex([Math.cos(c)*taper,.5,Math.sin(c)*taper],[nx,0,nz]),q=b.vertex([Math.cos(a)*taper,.5,Math.sin(a)*taper],[nx,0,nz]);b.quad(i,j,p,q);let a1=b.vertex([0,.5,0],[0,1,0]),a2=b.vertex([Math.cos(a)*taper,.5,Math.sin(a)*taper],[0,1,0]),a3=b.vertex([Math.cos(c)*taper,.5,Math.sin(c)*taper],[0,1,0]);b.tri(a1,a3,a2);let z1=b.vertex([0,-.5,0],[0,-1,0]),z2=b.vertex([Math.cos(a),-.5,Math.sin(a)],[0,-1,0]),z3=b.vertex([Math.cos(c),-.5,Math.sin(c)],[0,-1,0]);b.tri(z1,z2,z3)}return upload(b)}
function makeSphere(lat=9,lon=15){const b=builder();for(let j=0;j<=lat;j++){const theta=PI*j/lat;for(let k=0;k<=lon;k++){const a=2*PI*k/lon,n=[Math.sin(theta)*Math.cos(a),Math.cos(theta),Math.sin(theta)*Math.sin(a)];b.vertex(n,n)}}for(let j=0;j<lat;j++)for(let k=0;k<lon;k++){let i=j*(lon+1)+k;b.quad(i,i+1,i+lon+2,i+lon+1)}return upload(b)}
function makeRing(r1,r2,n=90){const b=builder();for(let k=0;k<n;k++){const a=k*2*PI/n,c=(k+1)*2*PI/n,nn=[0,1,0];let i=b.vertex([Math.cos(a)*r1,0,Math.sin(a)*r1],nn),j=b.vertex([Math.cos(a)*r2,0,Math.sin(a)*r2],nn),p=b.vertex([Math.cos(c)*r2,0,Math.sin(c)*r2],nn),q=b.vertex([Math.cos(c)*r1,0,Math.sin(c)*r1],nn);b.quad(i,j,p,q)}return upload(b)}
function makeTerrain(quality=2){const n=(window.innerWidth<780?[72,110,146]:[110,165,226])[quality],b=builder(),span=2450;for(let j=0;j<=n;j++){let z=(j/n-.5)*span;for(let i=0;i<=n;i++){let x=(i/n-.5)*span,h=heightAt(x,z),dx=(heightAt(x+2,z)-heightAt(x-2,z))/4,dz=(heightAt(x,z+2)-heightAt(x,z-2))/4;let nn=norm([-dx,1,-dz]),grain=.79+.08*Math.sin(x*.11+z*.18)+.07*Math.sin(x*.71)*Math.sin(z*.23)+.08*Math.cos(x*.037-z*.051),shade=clamp(grain,0.57,1.08);let col=[.66*shade,.655*shade,.64*shade];const near=Math.hypot(x,z)<55;if(near)col=[.73*shade,.715*shade,.69*shade];b.vertex([x,h,z],nn,col)}}for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i,c=a+n+1;b.tri(a,c,a+1);b.tri(a+1,c,c+1)}return upload(b)}
function makeRocks(){const rng=randomSeed(914),b=builder();for(let k=0;k<480;k++){let x=(rng()-.5)*2200,z=(rng()-.5)*2200;if(Math.hypot(x,z)<61)continue;let r=.7+rng()*3.9,height=r*(.3+rng()*.8),y=heightAt(x,z),shade=.52+rng()*.31,col=[shade,shade*.99,shade*.96],nSides=5;let top=b.vertex([x,y+height,z],[0,1,0],col);for(let j=0;j<nSides;j++){const a=j*PI*2/nSides,c=(j+1)*PI*2/nSides,p=[x+Math.cos(a)*r,y,z+Math.sin(a)*r],q=[x+Math.cos(c)*r,y,z+Math.sin(c)*r],no=norm(cross(sub(q,p),sub([x,y+height,z],p)));let ii=b.vertex(p,no,col),jj=b.vertex(q,no,col);b.tri(top,ii,jj)}}return upload(b)}
function makeGrid(){const b=builder();for(let r of [45,70,110,170])for(let k=0;k<90;k++){let a=k*2*PI/90,c=(k+1)*2*PI/90;for(const th of [a,c]){let x=Math.cos(th)*r,z=Math.sin(th)*r;b.vertex([x,heightAt(x,z)+.5,z],[0,1,0],[.35,.55,.59])}}return upload(b,gl.LINES)}
function rodTransform(a,b,r){const vy=norm(sub(b,a)),basis= Math.abs(vy[1])>.94 ? [1,0,0] : [0,1,0],vx=norm(cross(basis,vy)),vz=cross(vx,vy),m=ident();m[0]=vx[0]*r;m[1]=vx[1]*r;m[2]=vx[2]*r;m[4]=vy[0]*Math.hypot(...sub(b,a));m[5]=vy[1]*Math.hypot(...sub(b,a));m[6]=vy[2]*Math.hypot(...sub(b,a));m[8]=vz[0]*r;m[9]=vz[1]*r;m[10]=vz[2]*r;m[12]=(a[0]+b[0])/2;m[13]=(a[1]+b[1])/2;m[14]=(a[2]+b[2])/2;return m}
function initMeshes(){assets.box=makeBox();assets.cyl=makeCylinder(12);assets.hex=makeCylinder(6);assets.oct=makeCylinder(8);assets.cone=makeCylinder(14,.01);assets.bell=makeCylinder(16,.55);assets.sphere=makeSphere();assets.ring=makeRing(27.8,28.4);assets.innerRing=makeRing(10,10.35);assets.grid=makeGrid();assets.rocks=makeRocks();assets.terrain=makeTerrain(state.quality);assets.shadow=makeRing(.02,1,32);}
function rebuildTerrain(){if(!gl)return;deleteMesh(assets.terrain);assets.terrain=makeTerrain(state.quality)}
let currentDraw=0;
function draw(mesh,model=ident(),tint=[1,1,1],emit=0,alpha=1){if(!gl||!mesh)return;gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vbo);const stride=9*4;gl.enableVertexAttribArray(attrib.pos);gl.vertexAttribPointer(attrib.pos,3,gl.FLOAT,false,stride,0);gl.enableVertexAttribArray(attrib.normal);gl.vertexAttribPointer(attrib.normal,3,gl.FLOAT,false,stride,3*4);gl.enableVertexAttribArray(attrib.color);gl.vertexAttribPointer(attrib.color,3,gl.FLOAT,false,stride,6*4);gl.uniformMatrix4fv(uni.model,false,model);gl.uniform3fv(uni.tint,tint);gl.uniform1f(uni.emissive,emit);gl.uniform1f(uni.alpha,alpha);gl.uniform1f(uni.surface,mesh===assets.terrain?1:(mesh===assets.rocks?.45:0));if(mesh.indexed){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ibo);gl.drawElements(mesh.mode,mesh.count,gl.UNSIGNED_SHORT,0)}else gl.drawArrays(mesh.mode,0,mesh.count);currentDraw++}
const colors={gold:[.88,.64,.24],goldLight:[.99,.81,.48],silver:[.74,.83,.85],dark:[.14,.22,.28],black:[.08,.11,.13],white:[.86,.91,.94],glass:[.16,.34,.42],aqua:[.22,.88,.86],green:[.37,.91,.64],red:[.96,.36,.30]};
function drawLander(){const s=state.ship;if(!s)return;const orient=mm(mm(ry(s.yaw),rx(s.pitch)),rz(s.roll)),base=mm(tr(s.x,s.y,s.z),orient);const part=(mesh,p,scale,col,emit=0)=>draw(mesh,mm(base,trs(p,ident(),scale)),col,emit);
 const rod=(a,b,r,col)=>draw(assets.cyl,mm(base,rodTransform(a,b,r)),col);
 // Gold octagonal Apollo-inspired descent stage with visible thermal panels.
 part(assets.hex,[0,3.05,0],[2.6,2.1,2.45],colors.gold);part(assets.oct,[0,4.18,0],[2.75,.22,2.75],colors.silver);part(assets.oct,[0,2.0,0],[2.55,.21,2.55],colors.goldLight);
 for(let i=0;i<6;i++){let a=2*PI*i/6;part(assets.box,[Math.sin(a)*2.45,3.02,Math.cos(a)*2.45],[.18,1.7,.27],i%2?colors.goldLight:colors.dark)}
 // Ascent stage, airlock, cockpit glass, optics and antenna assembly.
 part(assets.oct,[0,5.75,0],[1.88,2.35,1.88],colors.silver);part(assets.box,[0,6.0,1.63],[1.83,1.23,.26],colors.dark);part(assets.box,[-.56,6.13,1.81],[.67,.72,.08],colors.glass,.22);part(assets.box,[.56,6.13,1.81],[.67,.72,.08],colors.glass,.22);
 part(assets.oct,[0,6.98,0],[1.98,.17,1.98],colors.goldLight);part(assets.cyl,[0,7.40,0],[.42,.72,.42],colors.silver);rod([0,7.6,0],[.8,9.4,-.25],.045,colors.silver);part(assets.sphere,[.8,9.45,-.25],[.17,.17,.17],colors.aqua,.36);
 for(let i=0;i<4;i++){const a=(i+.5)*PI/2,sn=Math.sin(a),cs=Math.cos(a);const anchor=[sn*2.0,3.3,cs*2.0],knee=[sn*3.7,1.65,cs*3.7],foot=[sn*4.65,.13,cs*4.65];rod(anchor,knee,.17,colors.silver);rod(knee,foot,.12,colors.silver);rod([sn*2.0,2.8,cs*2.0],[sn*4.65,.35,cs*4.65],.07,colors.goldLight);part(assets.sphere,foot,[.7,.12,.7],colors.goldLight);part(assets.sphere,[sn*2.0,3.3,cs*2.0],[.17,.17,.17],colors.dark)}
 for(const x of [-1,1])for(const z of [-1,1]){part(assets.box,[x*1.88,6.8,z*1.58],[.42,.27,.42],colors.dark);for(const dx of [-.18,.18])part(assets.cyl,[x*1.88+dx,6.8,z*1.93],[.09,.18,.1],colors.silver)}

 // MLI gold foil quilt lines, propellant canisters, docking equipment and external thrusters.
 for(let j=0;j<6;j++){let a=j*PI/3;part(assets.box,[Math.sin(a)*2.50,3.1,Math.cos(a)*2.50],[.08,1.56,.12],j%2?colors.goldLight:colors.dark)}
 for(const sign of [-1,1]){part(assets.cyl,[sign*2.02,5.48,-.25],[.48,1.55,.48],colors.white);part(assets.cyl,[sign*2.02,6.42,-.25],[.33,.22,.33],colors.dark);part(assets.box,[sign*2.04,4.79,-.25],[.75,.22,.87],colors.gold)}
 for(let i=0;i<8;i++){const a=i*PI/4;part(assets.box,[Math.sin(a)*1.92,5.35,Math.cos(a)*1.92],[.24,.08,.2],colors.dark)}
 part(assets.box,[0,5.60,-1.83],[1.48,.86,.12],colors.goldLight);
 part(assets.bell,[0,1.42,0],[.87,1.12,.87],colors.dark);part(assets.cyl,[0,.76,0],[.62,.16,.62],colors.silver);
 const throttled=s.throttleActual>0.01&&s.fuel>0&&state.phase==='flying';if(throttled){const f=s.throttleActual,flame=2.2+f*5.7,near=clamp(s.y-heightAt(s.x,s.z),0,1),length=Math.min(flame,Math.max(.8,s.y-heightAt(s.x,s.z)+.3));const pulse=1+.045*Math.sin(state.t*39);part(assets.cone,[0,.35-length*.49,0],[.63*f+.22,length*pulse,.63*f+.22],[1.0,.61,.16],1.1);part(assets.cone,[0,.4-length*.32,0],[.3*f+.12,length*.62,.3*f+.12],[.95,.88,.58],1.3)}
}
function render3D(){if(!gl||shaderError)return;let w=screen.w,h=screen.h;gl.viewport(0,0,Math.round(w*screen.dpr),Math.round(h*screen.dpr));gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
 const s=state.ship,ground=heightAt(s.x,s.z),alt=Math.max(0,s.y-ground);let focus=[s.x,s.y+3,s.z],eye,theta=camera.theta,phi=camera.phi,dist=clamp((42+alt*.085)*camera.zoom,39,320);
 if(camera.view==='TOP'){const d=clamp(115+alt*.24,110,550)*camera.zoom;eye=[s.x+1,s.y+d,s.z+.1];focus=[s.x,s.y,s.z]}
 else if(camera.view==='COCKPIT'){const forward=[Math.sin(s.yaw),0,Math.cos(s.yaw)];eye=[s.x+forward[0]*.7,s.y+6.22,s.z+forward[2]*.7];focus=[s.x+forward[0]*85,s.y-44,s.z+forward[2]*85]}
 else if(camera.view==='PAD'){const m=missions[state.mission],ay=m.start[1]+heightAt(m.start[0],m.start[2]);focus=[m.start[0]*.43,ay*.46,m.start[2]*.43];eye=[focus[0]+m.start[0]*.48+410,focus[1]+Math.max(240,ay*.55),focus[2]+m.start[2]*.48+490]}
 else{if(camera.view==='CHASE')theta=s.yaw+2.25;focus=[s.x,s.y- Math.min(alt*.035,14),s.z];eye=[focus[0]+dist*Math.sin(theta)*Math.cos(phi),focus[1]+dist*Math.sin(phi),focus[2]+dist*Math.cos(theta)*Math.cos(phi)]}
 const view=lookAt(eye,focus),proj=perspective(camera.view==='COCKPIT'?80*RAD:61*RAD,w/h,.12,3700);camera.eye=eye;camera.target=focus;camera.vp=mm(proj,view);gl.uniformMatrix4fv(uni.vp,false,camera.vp);gl.uniform3fv(uni.camera,eye);
 gl.depthMask(true);draw(assets.terrain,ident(),[1,1,1]);draw(assets.rocks,ident(),[1,1,1]);gl.depthMask(false);draw(assets.grid,ident(),[1,1,1],.33,.24);draw(assets.ring,tr(0,.6,0),[.24,.99,.9],1.1,.92);draw(assets.innerRing,tr(0,.7,0),[.29,.98,1],1.45,.65);gl.depthMask(true);
 // Target center beacon, markers and a faint spacecraft shadow.
 for(let i=0;i<4;i++){const a=(i+.5)*PI/2,x=32*Math.cos(a),z=32*Math.sin(a);draw(assets.cyl,trs([x,heightAt(x,z)+1.2,z],ident(),[.15,2.4,.15]),colors.aqua,1.35,.9);draw(assets.sphere,trs([x,heightAt(x,z)+2.4,z],ident(),[.44,.44,.44]),colors.aqua,1.5)}
 if(alt<400){gl.depthMask(false);draw(assets.shadow,trs([s.x,ground+.28,s.z],ident(),[4.3+alt*.04,1,4.3+alt*.04]),[.02,.025,.031],0,clamp(.4-alt/900,.06,.38));gl.depthMask(true)}
 if(camera.view!=='COCKPIT')drawLander();renderTrajectory();
}
function renderLine(points,color,alpha=.55){if(!gl||points.length<2)return;const arr=[];for(const p of points)arr.push(p[0],p[1],p[2],0,1,0,1,1,1);const data=new Float32Array(arr),buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);const str=36;gl.vertexAttribPointer(attrib.pos,3,gl.FLOAT,false,str,0);gl.vertexAttribPointer(attrib.normal,3,gl.FLOAT,false,str,12);gl.vertexAttribPointer(attrib.color,3,gl.FLOAT,false,str,24);gl.uniformMatrix4fv(uni.model,false,ident());gl.uniform3fv(uni.tint,color);gl.uniform1f(uni.emissive,1.0);gl.uniform1f(uni.alpha,alpha);gl.depthMask(false);gl.drawArrays(gl.LINE_STRIP,0,points.length);gl.depthMask(true);gl.deleteBuffer(buf)}
function renderTrajectory(){const trail=state.trail;if(trail.length>1){renderLine(trail,[.23,.9,.95],.73)}if(state.phase==='flying'&&state.ship){const s=state.ship;if(camera.view!=='COCKPIT'){const pred=[],T=Math.min(28,Math.max(3,Math.sqrt(Math.max(0,2*(s.y-heightAt(s.x,s.z))/state.gravity))+3));for(let t=0;t<T;t+=.9){let x=s.x+s.vx*t,z=s.z+s.vz*t,y=s.y+s.vy*t-.5*state.gravity*t*t;if(y<heightAt(x,z))break;pred.push([x,y,z])}if(pred.length>1)renderLine(pred,[1,.66,.29],.45)}}}
function resize(){screen.dpr=Math.min(window.devicePixelRatio||1,window.innerWidth<780?1.3:2);screen.w=Math.max(1,window.innerWidth);screen.h=Math.max(1,window.innerHeight);for(let id of ['sky','world','effects']){const canvas=$(id);canvas.width=Math.floor(screen.w*screen.dpr);canvas.height=Math.floor(screen.h*screen.dpr);canvas.style.width=screen.w+'px';canvas.style.height=screen.h+'px'}drawSky()}
function drawSky(){let can=$('sky'),c=can.getContext('2d'),w=can.width,h=can.height,d=screen.dpr;c.setTransform(1,0,0,1,0,0);let g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#020712');g.addColorStop(.55,'#071221');g.addColorStop(1,'#263445');c.fillStyle=g;c.fillRect(0,0,w,h);const rng=randomSeed(9007);for(let i=0;i<620;i++){let x=rng()*w,y=rng()*h*.78,size=(.35+rng()*1.2)*d,op=.14+rng()*.64;c.globalAlpha=op;c.fillStyle=rng()>.88?'#a1d8fb':'#f1f8ff';c.beginPath();c.arc(x,y,size,0,2*PI);c.fill()}c.globalAlpha=1;
 // A softly illuminated Earth rendered in the distant sky.
 const eX=w*.79,eY=h*.22,eR=Math.min(w,h)*.050,halo=c.createRadialGradient(eX,eY,eR*.22,eX,eY,eR*2.3);halo.addColorStop(0,'rgba(128,180,220,.13)');halo.addColorStop(1,'rgba(28,88,136,0)');c.fillStyle=halo;c.beginPath();c.arc(eX,eY,eR*2.3,0,PI*2);c.fill();c.save();c.beginPath();c.arc(eX,eY,eR,0,2*PI);c.clip();let p=c.createRadialGradient(eX-eR*.55,eY-eR*.4,2,eX+eR*.25,eY+eR*.2,eR*1.35);p.addColorStop(0,'#d0f3ff');p.addColorStop(.23,'#5da4d3');p.addColorStop(.7,'#164775');p.addColorStop(1,'#061b39');c.fillStyle=p;c.fillRect(eX-eR,eY-eR,eR*2,eR*2);c.fillStyle='rgba(94,150,120,.75)';const continents=[ [[-.79,-.23],[-.61,-.54],[-.32,-.6],[-.18,-.36],[-.24,-.08],[-.45,.04],[-.31,.27],[-.47,.50],[-.64,.24]], [[.04,-.7],[.48,-.68],[.72,-.41],[.54,-.12],[.31,.02],[.22,.31],[.01,.22],[-.11,-.12]],[[.12,.37],[.3,.26],[.46,.45],[.34,.7],[.18,.87],[.01,.62]],[[-.48,.60],[-.29,.48],[-.16,.70],[-.31,.85]]];for(const land of continents){c.beginPath();land.forEach(([x,y],i)=>i?c.lineTo(eX+x*eR,eY+y*eR):c.moveTo(eX+x*eR,eY+y*eR));c.closePath();c.fill()}c.globalAlpha=.32;c.lineWidth=eR*.055;c.strokeStyle='#f4fbff';for(let i=0;i<23;i++){const a=rng()*PI*2,rr=eR*Math.sqrt(rng())*.86,x=eX+Math.cos(a)*rr,y=eY+Math.sin(a)*rr;c.beginPath();c.ellipse(x,y,eR*(.13+rng()*.26),eR*.04,rng()*PI,0,PI);c.stroke()}c.restore();c.globalAlpha=1}
// ---------- Canvas 2D fallback: actual perspective-projected 3D polygons ----------
// Used on browsers/devices where WebGL is disabled (including some preview environments).
let softwareContext=null;
function softCamera(){const s=state.ship,alt=agl(),w=screen.w,h=screen.h,theta=camera.view==='CHASE'?s.yaw+2.25:camera.theta,phi=camera.phi,dist=clamp((42+alt*.085)*camera.zoom,39,320);let target=[s.x,s.y-Math.min(alt*.035,14),s.z],eye;
 if(camera.view==='TOP'){const d=clamp(115+alt*.24,110,550)*camera.zoom;eye=[s.x+1,s.y+d,s.z+.1];target=[s.x,s.y,s.z]}
 else if(camera.view==='COCKPIT'){let f=[Math.sin(s.yaw),0,Math.cos(s.yaw)];eye=[s.x+f[0]*.7,s.y+6.22,s.z+f[2]*.7];target=[s.x+f[0]*85,s.y-44,s.z+f[2]*85]}
 else if(camera.view==='PAD'){const m=missions[state.mission];const ay=m.start[1]+heightAt(m.start[0],m.start[2]);target=[m.start[0]*.43,ay*.46,m.start[2]*.43];eye=[target[0]+m.start[0]*.48+410,target[1]+Math.max(240,ay*.55),target[2]+m.start[2]*.48+490]}
 else eye=[target[0]+dist*Math.sin(theta)*Math.cos(phi),target[1]+dist*Math.sin(phi),target[2]+dist*Math.cos(theta)*Math.cos(phi)];camera.eye=eye;camera.target=target;camera.vp=mm(perspective((camera.view==='COCKPIT'?80:61)*RAD,w/h,.12,3700),lookAt(eye,target))}
function transformPoint(m,p){return[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]]}
let regolithPattern=null, regolithCanvas=null;
function makeRegolithPattern(c){if(regolithPattern)return regolithPattern;regolithCanvas=document.createElement('canvas');regolithCanvas.width=256;regolithCanvas.height=256;const t=regolithCanvas.getContext('2d');const image=t.createImageData(256,256),rng=randomSeed(31045);
 const coarse=new Float32Array(32*32);for(let i=0;i<coarse.length;i++)coarse[i]=rng();
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  let gx=x/8,gy=y/8,ix=Math.floor(gx)%32,iy=Math.floor(gy)%32,fx=gx-Math.floor(gx),fy=gy-Math.floor(gy);fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  let A=coarse[iy*32+ix],B=coarse[iy*32+(ix+1)%32],C=coarse[((iy+1)%32)*32+ix],D=coarse[((iy+1)%32)*32+(ix+1)%32];const n=(A*(1-fx)+B*fx)*(1-fy)+(C*(1-fx)+D*fx)*fy;
  let v=Math.floor(116+94*n+(rng()-.5)*66),off=(y*256+x)*4;image.data[off]=Math.min(255,v+4);image.data[off+1]=Math.min(255,v+1);image.data[off+2]=Math.min(255,v);image.data[off+3]=255;
 }t.putImageData(image,0,0);regolithPattern=c.createPattern(regolithCanvas,'repeat');return regolithPattern}
const detailedCraterList=(()=>{const rnd=randomSeed(7113),a=[];for(let i=0;i<175;i++){let x=(rnd()-.5)*2450,z=(rnd()-.5)*2450;if(Math.hypot(x,z)<42)continue;a.push({x,z,r:2+rnd()*18,fade:.07+rnd()*.11})}return a})();
const pebbleList=(()=>{const rnd=randomSeed(9981),a=[];for(let i=0;i<240;i++){let x=(rnd()-.5)*2000,z=(rnd()-.5)*2000;if(Math.hypot(x,z)<46)continue;a.push({x,z,r:.45+rnd()*2.2})}return a})();
function paintRegolithDetails(c,w,h){c.save();c.globalCompositeOperation='source-atop';c.globalAlpha=.17;c.fillStyle=makeRegolithPattern(c);c.fillRect(0,0,w,h);c.restore();
 for(const a of detailedCraterList){if(Math.hypot(a.x-camera.target[0],a.z-camera.target[2])>1100)continue;const y=heightAt(a.x,a.z),p=projectWorld([a.x,y+.12,a.z]),q=projectWorld([a.x+a.r,y+.12,a.z]),v=projectWorld([a.x,y+.12,a.z+a.r]);if(!p||!q||!v)continue;const rx=Math.hypot(p[0]-q[0],p[1]-q[1]),ry=Math.hypot(p[0]-v[0],p[1]-v[1]);if(rx<1.0||ry<.35||rx>240||ry>240||p[0]<-240||p[0]>w+240||p[1]<-240||p[1]>h+240)continue;
 c.save();c.translate(p[0],p[1]);c.rotate(Math.atan2(q[1]-p[1],q[0]-p[0]));c.scale(Math.max(1,rx),Math.max(1,ry));const r=c.createRadialGradient(-.22,-.19,.02,0,0,1.18);r.addColorStop(0,'rgba(14,15,17,.21)');r.addColorStop(.64,'rgba(20,23,25,.13)');r.addColorStop(.78,'rgba(20,22,24,.02)');r.addColorStop(.94,'rgba(246,243,230,.13)');r.addColorStop(1,'rgba(220,218,205,0)');c.fillStyle=r;c.beginPath();c.arc(0,0,1.14,0,2*Math.PI);c.fill();c.restore();
 }
 for(let i=0;i<pebbleList.length;i++){const p=pebbleList[i],pos=projectWorld([p.x,heightAt(p.x,p.z)+p.r*.20,p.z]);if(!pos||pos[0]<0||pos[0]>w||pos[1]<0||pos[1]>h)continue;const far=Math.hypot(p.x-camera.eye[0],p.z-camera.eye[2]);const size=clamp(p.r*250/Math.max(70,far),.2,4.2);if(size<.9)continue;c.fillStyle='rgba(30,32,35,.45)';c.beginPath();c.ellipse(pos[0]+size*.35,pos[1]+size*.28,size*1.5,size*.55,-.24,0,2*PI);c.fill();c.fillStyle='rgba(212,210,202,.42)';c.beginPath();c.ellipse(pos[0],pos[1]-size*.35,size,size*.6,-.15,0,2*PI);c.fill();}
}
function paintEngineDust(c,w,h){const s=state.ship;if(!s||s.throttleActual<.09||agl()>85||state.phase!=='flying')return;const hgt=agl(),ground=heightAt(s.x,s.z)+.45,p=projectWorld([s.x,ground,s.z]),q=projectWorld([s.x+15,ground,s.z]),v=projectWorld([s.x,ground,s.z+15]);if(!p||!q||!v)return;const rx=clamp(Math.hypot(q[0]-p[0],q[1]-p[1]),6,350),ry=clamp(Math.hypot(v[0]-p[0],v[1]-p[1]),3,220),level=clamp((85-hgt)/85,0,1)*s.throttleActual;
 c.save();c.translate(p[0],p[1]);c.scale(rx*2.3,ry*1.5);const dust=c.createRadialGradient(0,0,.05,0,0,1);dust.addColorStop(0,'rgba(240,233,205,'+(.19*level)+')');dust.addColorStop(.35,'rgba(200,190,166,'+(.16*level)+')');dust.addColorStop(1,'rgba(190,178,155,0)');c.fillStyle=dust;c.beginPath();c.arc(0,0,1,0,2*PI);c.fill();c.restore();}
function renderSoftware(){if(!softwareContext)softwareContext=$('world').getContext('2d',{alpha:true});if(!softwareContext)return;const c=softwareContext,d=screen.dpr,w=screen.w,h=screen.h;c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);if(!state.ship)return;softCamera();const polys=[],eye=camera.eye,sun=norm([.66,.78,-.34]);
 function addFace(p1,p2,p3,color,emissive=0,alpha=1,groundFace=false){const a=projectWorld(p1),b=projectWorld(p2),c2=projectWorld(p3);if(!a||!b||!c2)return;const minX=Math.min(a[0],b[0],c2[0]),maxX=Math.max(a[0],b[0],c2[0]),minY=Math.min(a[1],b[1],c2[1]),maxY=Math.max(a[1],b[1],c2[1]);if(maxX<-10||minX>w+10||maxY<-10||minY>h+10)return;
 let no=norm(cross(sub(p2,p1),sub(p3,p1)));if(no[1]<-.12)no=mul(no,-1);let bright=.30+.82*Math.max(.0,dot(no,sun))+emissive;if(groundFace){const cx=(p1[0]+p2[0]+p3[0])/3,cz=(p1[2]+p2[2]+p3[2])/3,dx=(heightAt(cx+5,cz)-heightAt(cx-5,cz))/10,dz=(heightAt(cx,cz+5)-heightAt(cx,cz-5))/10;const n=norm([-dx,1,-dz]);bright=.80+.24*(Math.max(0,dot(n,sun))-.68);}let rgb=color.map(a=>Math.floor(clamp(a*bright,0,255))),depth=(Math.hypot(...sub(p1,eye))+Math.hypot(...sub(p2,eye))+Math.hypot(...sub(p3,eye)))/3;let fog=clamp((depth-650)/1650,0,.75);rgb=rgb.map((v,i)=>Math.floor(v*(1-fog)+[28,35,46][i]*fog));polys.push({a,b,c:c2,z:depth,color:`rgba(${rgb.join(',')},${alpha})`,groundFace})}
 function faceLocal(model,a,b,c,color,emit=0,alpha=1){addFace(transformPoint(model,a),transformPoint(model,b),transformPoint(model,c),color,emit,alpha)}
 function box3(model,center,size,color){let [x,y,z]=center,[a,b,c]=size.map(t=>t/2);const p=[[-a,-b,-c],[a,-b,-c],[a,b,-c],[-a,b,-c],[-a,-b,c],[a,-b,c],[a,b,c],[-a,b,c]].map(v=>[v[0]+x,v[1]+y,v[2]+z]);for(let f of [[4,5,6,7],[1,0,3,2],[0,4,7,3],[5,1,2,6],[3,7,6,2],[0,1,5,4]]){faceLocal(model,p[f[0]],p[f[1]],p[f[2]],color);faceLocal(model,p[f[0]],p[f[2]],p[f[3]],color)}}
 function cylinder3(model,center,r1,r2,len,n,color){const [x,y,z]=center;for(let i=0;i<n;i++){const a=2*PI*i/n,b=2*PI*(i+1)/n,p=[x+Math.cos(a)*r1,y-len/2,z+Math.sin(a)*r1],q=[x+Math.cos(b)*r1,y-len/2,z+Math.sin(b)*r1],r=[x+Math.cos(b)*r2,y+len/2,z+Math.sin(b)*r2],s=[x+Math.cos(a)*r2,y+len/2,z+Math.sin(a)*r2];faceLocal(model,p,q,r,color);faceLocal(model,p,r,s,color);faceLocal(model,[x,y+len/2,z],s,r,color)}}
 function rod3(model,a,b,r,col){const d=norm(sub(b,a)),ref=Math.abs(d[1])>.85?[1,0,0]:[0,1,0],right=norm(cross(d,ref)),fw=norm(cross(d,right));for(let i=0;i<5;i++){const k=2*PI*i/5,k2=2*PI*(i+1)/5;const u=add(add(a,mul(right,r*Math.cos(k))),mul(fw,r*Math.sin(k))),v=add(add(a,mul(right,r*Math.cos(k2))),mul(fw,r*Math.sin(k2))),w2=add(add(b,mul(right,r*Math.cos(k2))),mul(fw,r*Math.sin(k2))),x=add(add(b,mul(right,r*Math.cos(k))),mul(fw,r*Math.sin(k)));faceLocal(model,u,v,w2,col);faceLocal(model,u,w2,x,col)}}
 // Procedural terrain mesh, true perspective and face-based lighting.
 const s=state.ship,centerX=s.x*.26,centerZ=s.z*.26,extent=1700,N=window.innerWidth<780?(state.quality===0?24:state.quality===1?31:41):(state.quality===0?32:state.quality===1?47:64),cell=extent/N;let old=[];for(let j=0;j<=N;j++){let z=centerZ-extent/2+j*cell;let row=[];for(let i=0;i<=N;i++){let x=centerX-extent/2+i*cell;row.push([x,heightAt(x,z),z])}old.push(row)}for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=old[j][i],b=old[j][i+1],q=old[j+1][i],r=old[j+1][i+1],hue=.93+.035*Math.sin(a[0]*.012+a[2]*.017)+.018*Math.sin(a[0]*.031)*Math.cos(a[2]*.036),col=[172*hue,171*hue,167*hue];addFace(a,q,b,col,0,1,true);addFace(b,q,r,col,0,1,true)}
 // Physical target rings, raised just above ground.
 for(let radius of [29,10])for(let k=0;k<84;k++){let a=2*PI*k/84,b=2*PI*(k+1)/84,inner=radius-.40,outer=radius+.40,y=.65,col=[60,245,232],p=[Math.cos(a)*inner,y,Math.sin(a)*inner],q=[Math.cos(a)*outer,y,Math.sin(a)*outer],r=[Math.cos(b)*outer,y,Math.sin(b)*outer],u=[Math.cos(b)*inner,y,Math.sin(b)*inner];addFace(p,q,r,col,1);addFace(p,r,u,col,1)}
 for(let i=0;i<4;i++){const a=(i+.5)*PI/2,x=32*Math.cos(a),z=32*Math.sin(a),y=heightAt(x,z);box3(ident(),[x,y+1.4,z],[.6,2.8,.6],[88,246,231])}
 // Perspective spacecraft geometry with independently modeled landing legs.
 if(camera.view!=='COCKPIT'){const rot=mm(mm(ry(s.yaw),rx(s.pitch)),rz(s.roll)),model=mm(tr(s.x,s.y,s.z),rot);
 cylinder3(model,[0,3.0,0],2.6,2.6,2.2,6,[222,171,59]);cylinder3(model,[0,4.21,0],2.75,2.75,.27,8,[194,213,216]);cylinder3(model,[0,5.72,0],1.9,1.9,2.35,8,[197,211,219]);cylinder3(model,[0,7.02,0],1.97,1.97,.24,8,[230,184,84]);cylinder3(model,[0,1.45,0],.92,.55,1.1,10,[44,57,66]);
 for(let i=0;i<6;i++){const a=i*PI/3;box3(model,[Math.sin(a)*2.45,3.1,Math.cos(a)*2.45],[.16,1.82,.2],i%2?[241,195,101]:[93,80,61]);}for(const zSign of [-1,1]){cylinder3(model,[2.1*zSign,5.45,0],.45,.45,1.4,8,[231,233,224]);box3(model,[2.1*zSign,4.74,0],[.88,.22,1],[203,164,75])}box3(model,[0,6,1.73],[2,.95,.18],[22,66,85]);box3(model,[-.58,6.13,1.85],[.64,.67,.1],[41,120,154]);box3(model,[.58,6.13,1.85],[.64,.67,.1],[41,120,154]);cylinder3(model,[0,7.4,0],.38,.38,.65,8,[180,207,221]);rod3(model,[0,7.6,0],[.8,9.45,0],.065,[224,230,231]);
 for(let i=0;i<4;i++){let a=(i+.5)*PI/2,sn=Math.sin(a),cs=Math.cos(a),k=[sn*3.75,1.65,cs*3.75],foot=[sn*4.65,.16,cs*4.65];rod3(model,[sn*1.95,3.3,cs*1.95],k,.16,[180,204,217]);rod3(model,k,foot,.12,[199,224,235]);rod3(model,[sn*2,2.84,cs*2],foot,.06,[223,184,84]);cylinder3(model,[foot[0],foot[1],foot[2]],.48,.48,.14,8,[226,184,87])}
 if(s.throttleActual>.05&&state.phase==='flying'){let len=Math.min(2.4+5*s.throttleActual,Math.max(.7,agl()+.2));cylinder3(model,[0,.32-len*.5,0],.06,.67*s.throttleActual+.15,len,12,[247,172,66])}
 }
 const drawTriangles=items=>{items.sort((a,b)=>b.z-a.z);for(const t of items){c.fillStyle=t.color;c.beginPath();c.moveTo(t.a[0],t.a[1]);c.lineTo(t.b[0],t.b[1]);c.lineTo(t.c[0],t.c[1]);c.closePath();c.fill()}};
 drawTriangles(polys.filter(p=>p.groundFace));paintRegolithDetails(c,w,h);drawTriangles(polys.filter(p=>!p.groundFace));paintEngineDust(c,w,h);
 // 3D flight path and ballistic descent estimates projected into scene.
 const drawLine=(line,color)=>{if(line.length<2)return;c.strokeStyle=color;c.lineWidth=1.5;c.beginPath();let started=false;for(const p of line){const q=projectWorld(p);if(!q){started=false;continue}if(!started){c.moveTo(q[0],q[1]);started=true}else c.lineTo(q[0],q[1])}c.stroke()};drawLine(state.trail,'rgba(98,245,235,.62)');if(state.phase==='flying'){const p=[],T=Math.min(26,ballisticTTC());for(let tt=0;tt<T;tt+=1){let x=s.x+s.vx*tt,z=s.z+s.vz*tt,y=s.y+s.vy*tt-.5*state.gravity*tt*tt;if(y<heightAt(x,z))break;p.push([x,y,z])}drawLine(p,'rgba(255,183,91,.65)')}
}

// ---------- Dynamics, built-in guidance, controls ----------
function makeShip(m){const initialFuel=state.fuelMax*Number($('fuel-load').value)/100*m.fuel;return{x:m.start[0],y:m.start[1]+heightAt(m.start[0],m.start[2]),z:m.start[2],vx:m.velocity[0],vy:m.velocity[1],vz:m.velocity[2],pitch:0,roll:0,yaw:0,wp:0,wr:0,wy:0,throttleCmd:0,throttleActual:0,fuel:initialFuel,fuelStart:initialFuel,mass:state.dryMass+initialFuel,ax:0,ay:-state.gravity,az:0}}
function agl(){if(!state.ship)return 0;return Math.max(0,state.ship.y-heightAt(state.ship.x,state.ship.z))}
function pdGuidance(target,hold=false,useIntegral=false){const s=state.ship,alt=agl(),g=state.gravity;const x=s.x-target.x,z=s.z-target.z;const vDesired=hold?clamp((target.y-s.y)*.16,-4.2,4.2):-Math.min(23,.52+.61*Math.sqrt(2*alt*1.4));const vErr=vDesired-s.vy;let ix=0,iz=0,iv=0;if(useIntegral){const acc=state.pid;acc.ix=clamp(acc.ix-x/120,-800,800);acc.iz=clamp(acc.iz-z/120,-800,800);acc.iv=clamp(acc.iv+vErr/120,-24,24);ix=.00011*acc.ix;iz=.00011*acc.iz;iv=.006*acc.iv}let ax=clamp(-.015*x-.22*s.vx+ix,-1.85,1.85),az=clamp(-.015*z-.22*s.vz+iz,-1.85,1.85);let ay=clamp(.94*vErr+iv,-1.5,2.7);return accelToCommand(ax,ay,az,0)}
function lqrGuidance(){const s=state.ship,h=agl(),qPos=.00027,qVel=.019,r=1,Kp=Math.sqrt(qPos/r),Kd=Math.sqrt(qVel/r+2*Kp);const ax=clamp(-Kp*(s.x-state.target.x)-Kd*s.vx,-1.85,1.85),az=clamp(-Kp*(s.z-state.target.z)-Kd*s.vz,-1.85,1.85),vTarget=-Math.min(22,.55+.60*Math.sqrt(2*h*1.4)),ay=clamp(.90*(vTarget-s.vy),-1.5,2.7);return accelToCommand(ax,ay,az)}
function accelToCommand(ax,ay,az,yaw=0){const g=state.gravity,s=state.ship,lift=Math.max(.15,g+ay),roll=clamp(-Math.atan2(ax,lift),-29*RAD,29*RAD),pitch=clamp(Math.atan2(az,lift),-29*RAD,29*RAD),total=Math.hypot(ax,lift,az);return{throttle:clamp(s.mass*total/state.maxThrust,0,1),pitch:pitch*DEG,roll:roll*DEG,yaw:yaw*DEG}}
function zemGuidance(){const s=state.ship,h=agl(),g=state.gravity;const tgo=clamp(4+1.00*Math.sqrt(2*h/Math.max(.7,g)),7,55);let ax=6*(state.target.x-s.x-s.vx*tgo)/(tgo*tgo)+2*s.vx/tgo;let az=6*(state.target.z-s.z-s.vz*tgo)/(tgo*tgo)+2*s.vz/tgo;
 const yTarget=state.target.y+.2,vyTarget=-.7;let ay=6*(yTarget-s.y-s.vy*tgo+.5*g*tgo*tgo)/(tgo*tgo)-2*(vyTarget-s.vy+g*tgo)/tgo-g; // Net acceleration from ZEM/ZEV after subtracting gravity feedforward
 ax=clamp(ax,-2,2);az=clamp(az,-2,2);ay=clamp(ay,-1.6,2.7);const terminal=clamp((85-h)/65,0,1);if(terminal>0){const pd=pdGuidance(state.target);const predictive=accelToCommand(ax,ay,az);return{throttle:predictive.throttle*(1-terminal)+pd.throttle*terminal,pitch:predictive.pitch*(1-terminal)+pd.pitch*terminal,roll:predictive.roll*(1-terminal)+pd.roll*terminal,yaw:0}}return accelToCommand(ax,ay,az)}
function suicideGuidance(){const s=state.ship,h=agl(),maxDecel=Math.max(.35,state.maxThrust/Math.max(100,s.mass)-state.gravity),stop=s.vy<0?s.vy*s.vy/(2*maxDecel):0,margin=6+h*.012;const ax=clamp(-.014*s.x-.20*s.vx,-1.55,1.55),az=clamp(-.014*s.z-.20*s.vz,-1.55,1.55);if(h>stop*1.25+margin&&h>32){let ay=-state.gravity*.73;return accelToCommand(ax,ay,az)}if(h<24)return pdGuidance(state.target);let vSafe=-clamp(Math.sqrt(2*maxDecel*Math.max(1,h-2))*.67,2.5,29);const ay=clamp(1.5*(vSafe-s.vy),-.4,maxDecel);return accelToCommand(ax,ay,az)}
function guidanceCommand(){
 switch(state.guidance){
  case 'pid': return pdGuidance(state.target,false,true);
  case 'lqr': return lqrGuidance();
  case 'zem': return zemGuidance();
  case 'suicide': return suicideGuidance();
  case 'hover': return pdGuidance(state.hoverTarget||state.ship,true);
  case 'custom': return customCommand;
  case 'polynomial':
  case 'mpc':
  case 'mpsp': {
   const acceleration=seleneGuidance.acceleration(state.guidance,state.landingPlan,state.ship,
    state.target,state.t,state.gravity,state.maxThrust);
   return accelToCommand(...acceleration);
  }
  default: return null;
 }
}
function wrap(a){return Math.atan2(Math.sin(a),Math.cos(a))}
function action(name){return!!keys[name]||!!holds[name]}
function applyManual(dt){const s=state.ship;if(action('throttleUp'))s.throttleCmd=clamp(s.throttleCmd+.48*dt,0,1);if(action('throttleDown'))s.throttleCmd=clamp(s.throttleCmd-.48*dt,0,1);
 const rollInput=Number(action('rollRight'))-Number(action('rollLeft')),pitchInput=Number(action('pitchUp'))-Number(action('pitchDown')),yawInput=Number(action('yawRight'))-Number(action('yawLeft'));
 s.wr=clamp((s.wr+rollInput*.57*dt)*Math.exp(-dt*.68),-.7,.7);s.wp=clamp((s.wp+pitchInput*.57*dt)*Math.exp(-dt*.68),-.7,.7);s.wy=clamp((s.wy+yawInput*.53*dt)*Math.exp(-dt*.68),-.7,.7);
}
function applyAttitude(cmd,dt){const s=state.ship,desired={pitch:clamp(cmd.pitch,-37,37)*RAD,roll:clamp(cmd.roll,-37,37)*RAD,yaw:clamp(cmd.yaw,-180,180)*RAD};const accel=.78;
 s.wp=clamp(s.wp+clamp(3.6*wrap(desired.pitch-s.pitch)-2.9*s.wp,-accel,accel)*dt,-.62,.62);
 s.wr=clamp(s.wr+clamp(3.6*wrap(desired.roll-s.roll)-2.9*s.wr,-accel,accel)*dt,-.62,.62);
 s.wy=clamp(s.wy+clamp(2.7*wrap(desired.yaw-s.yaw)-2.5*s.wy,-accel*.7,accel*.7)*dt,-.55,.55);
 s.throttleCmd=clamp(cmd.throttle,0,1);
}
function stepPhysics(dt){if(state.phase!=='flying')return;const s=state.ship;state.t+=dt;state.steps++;
 if(state.guidance==='manual')applyManual(dt);else{const cmd=guidanceCommand();if(cmd)applyAttitude(cmd,dt)}
 s.pitch=wrap(s.pitch+s.wp*dt);s.roll=wrap(s.roll+s.wr*dt);s.yaw=wrap(s.yaw+s.wy*dt);
 // First-order engine valve lag and mass-dependent thrust and acceleration.
 s.throttleActual+=(s.throttleCmd-s.throttleActual)*(1-Math.exp(-dt/0.27));if(s.fuel<=0){s.throttleActual=0;s.throttleCmd=0}
 const thrust=s.fuel>0?state.maxThrust*s.throttleActual:0,used=Math.min(s.fuel,thrust*dt/(state.isp*9.80665));s.fuel=Math.max(0,s.fuel-used);s.mass=state.dryMass+s.fuel;
 // Rotation order: yaw(Y) * pitch(X) * roll(Z), thrust aligned with vehicle +Y axis.
 const cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),cr=Math.cos(s.roll),sr=Math.sin(s.roll),cy=Math.cos(s.yaw),sy=Math.sin(s.yaw);
 const ux=-cy*sr+sy*sp*cr,uy=cp*cr,uz=sy*sr+cy*sp*cr,acc=thrust/s.mass;
 s.ax=acc*ux;s.ay=acc*uy-state.gravity;s.az=acc*uz;
 if(state.guidance==='manual'){const dx=Number(action('strafeRight'))-Number(action('strafeLeft')),dz=Number(action('strafeForward'))-Number(action('strafeBack'));const rcs=.34;s.ax+=rcs*(cy*dx+sy*dz);s.az+=rcs*(-sy*dx+cy*dz)}
 // Semi-implicit integration at 120 Hz: numerically stable during powered landing.
 s.vx+=s.ax*dt;s.vy+=s.ay*dt;s.vz+=s.az*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
 const surf=heightAt(s.x,s.z);if(s.y<=surf){s.y=surf;finishLanding();return}
 if(state.steps%18===0){state.trail.push([s.x,s.y+3,s.z]);if(state.trail.length>500)state.trail.shift()}
 if(state.t-state.logTime>=.20){state.logTime=state.t;recordLog()}
 if(state.guidance==='custom'&&workerReady){const now=performance.now();if(workerPending&&now-workerPendingAt>650){workerFailure('Guidance watchdog timeout. Automatic control disengaged.');return}if(!workerPending&&now-lastWorkerSend>=50){sendWorkerStep();lastWorkerSend=now}}
}
function takeSnapshot(){const s=state.ship;return{t:state.t,dt:1/20,position:{x:s.x,y:s.y,z:s.z},velocity:{x:s.vx,y:s.vy,z:s.vz},radarAltitude:agl(),attitude:{pitch:s.pitch*DEG,roll:s.roll*DEG,yaw:s.yaw*DEG},angularRate:{pitch:s.wp*DEG,roll:s.wr*DEG,yaw:s.wy*DEG},mass:s.mass,fuel:s.fuel,fuelFraction:s.fuel/state.fuelMax,gravity:state.gravity,maxThrust:state.maxThrust,isp:state.isp,target:{...state.target},throttle:s.throttleActual}}
function recordLog(){const s=state.ship;state.telemetry.push({t:state.t,x:s.x,y:s.y,z:s.z,vx:s.vx,vy:s.vy,vz:s.vz,alt:agl(),pitch:s.pitch*DEG,roll:s.roll*DEG,yaw:s.yaw*DEG,fuel:s.fuel,mass:s.mass,throttle:s.throttleActual,ax:s.ax,ay:s.ay,az:s.az,mode:state.guidance});if(state.telemetry.length>75000)state.telemetry.shift()}
function finishLanding(){const s=state.ship,horiz=Math.hypot(s.vx,s.vz),vertical=Math.abs(s.vy),tilt=Math.hypot(s.pitch*DEG,s.roll*DEG),dist=Math.hypot(s.x,s.z),radius=missions[state.mission].radius,inside=dist<=radius;
 const slope=Math.atan(Math.hypot((heightAt(s.x+2,s.z)-heightAt(s.x-2,s.z))/4,(heightAt(s.x,s.z+2)-heightAt(s.x,s.z-2))/4))*DEG;
 const good=vertical<=3.1&&horiz<=2.35&&tilt<=9&&slope<=11;let score=good?clamp(Math.round(100-vertical*9-horiz*7-tilt*1.4-dist*.21),15,100):0;
 state.report={safe:good,inside,score,vertical,horiz,tilt,dist,slope,fuel:s.fuel,time:state.t,mission:missions[state.mission].name,mode:state.guidance,x:s.x,z:s.z,reason:good?(inside?'Safe touchdown within the designated zone.':'Survivable landing outside the designated target zone.'):'Impact outside safe touchdown limits.'};state.phase=good?'landed':'crashed';s.throttleActual=0;s.throttleCmd=0;state.trail.push([s.x,s.y+3,s.z]);recordLog();updateUI();showToast(good?'TOUCHDOWN CONFIRMED':'IMPACT — VEHICLE LOST',good?'good':'bad');setTimeout(showResult,800)}
function initMission(index=0,openModal=true){state.mission=clamp(index,0,missions.length-1);state.gravity=Number($('gravity-setting').value);state.maxThrust=Number($('thrust-setting').value)*1000;state.scale=Number($('speed-setting').value);state.landingPlan={};$('mobile-speed-btn').textContent='TIME '+state.scale+'×';state.quality=Number($('detail-setting').value);if(gl&&assets.terrain&&state.quality!==initMission.prevQuality){rebuildTerrain();initMission.prevQuality=state.quality}
 const m=missions[state.mission];state.ship=makeShip(m);state.target={x:0,y:heightAt(0,0),z:0};state.phase='ready';state.t=0;state.steps=0;state.accumulator=0;state.startAGL=agl();state.logTime=0;state.trail=[[state.ship.x,state.ship.y+3,state.ship.z]];state.telemetry=[];state.report=null;state.hoverTarget=null;state.control={throttle:0,pitch:0,roll:0,yaw:0};state.pid={ix:0,iz:0,iv:0};customCommand={throttle:state.gravity*state.ship.mass/state.maxThrust,pitch:0,roll:0,yaw:0};workerPending=false;keysReset();$('mission-select').value=state.mission;$('throttle-slider').value=0;$('mission-index').textContent=String(index+1).padStart(2,'0')+' / 05';$('mission-title').textContent=m.name;$('mission-subtitle').textContent=m.subtitle;$('mission-desc').textContent=m.description;$('landing-zone').textContent=m.zone;$('radius-read').textContent=m.radius+' m';$('max-t-read').textContent=fmt(state.maxThrust/1000,0)+' kN';if(state.guidance==='hover')state.hoverTarget={x:state.ship.x,y:state.ship.y,z:state.ship.z};updateUI();if(openModal)introModal();else hideModal()}
function startFlight(){if(state.phase==='paused'){state.phase='flying';hideModal();setSidePanel();updateUI();return}if(state.phase==='flying')return;if(state.phase==='landed'||state.phase==='crashed')initMission(state.mission,false);if(state.guidance==='custom'&&!workerReady){setMode('manual');showToast('COMPILE CUSTOM GUIDANCE BEFORE LAUNCH');openCode();return}state.phase='flying';state.accumulator=0;hideModal();setSidePanel();showToast(state.guidance==='manual'?'PILOT IN CONTROL':'GUIDANCE ENGAGED: '+state.guidance.toUpperCase());updateUI()}
function pauseToggle(){if(state.phase==='flying'){state.phase='paused';keysReset();updateUI();showPause()}else if(state.phase==='paused'){startFlight()}else if(state.phase==='ready')introModal()}
function setMode(m){if(m==='custom'&&!workerReady){$('guidance-select').value=state.guidance;openCode();showToast('COMPILE YOUR GUIDANCE TO ACTIVATE');return}state.guidance=m;state.landingPlan={};$('guidance-select').value=m;$('guidance-desc').textContent=descriptions[m];$('guidance-live').textContent=m.toUpperCase();$('computer-status').textContent=m==='manual'?'STANDBY':m==='custom'?'USER CODE':'ENGAGED';if(m==='pid')state.pid={ix:0,iz:0,iv:0};if(m==='hover'&&state.ship)state.hoverTarget={x:state.ship.x,y:state.ship.y,z:state.ship.z};if(m==='manual'&&state.ship){state.ship.throttleCmd=state.ship.throttleActual;$('throttle-slider').value=Math.round(state.ship.throttleCmd*100)}if(m==='custom'){workerPending=false;lastWorkerSend=0}updateUI()}
function keysReset(){for(const k in keys)delete keys[k];for(const k in holds)delete holds[k]}
// ---------- Worker-based programmable guidance ----------
const workerProgram=`'use strict';
let guidanceFn=null;
const api={clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),radToDeg:r=>r*180/Math.PI,degToRad:d=>d*Math.PI/180,hypot:Math.hypot,sqrt:Math.sqrt,min:Math.min,max:Math.max,abs:Math.abs};
self.onmessage=function(ev){let d=ev.data;try{if(d.type==='compile'){
 const factory=new Function('"use strict";\\n'+d.code+'\\nreturn guidance;');
 const result=factory();if(typeof result!=='function')throw Error('Define a function named guidance(state, tools).');guidanceFn=result;
 self.postMessage({type:'compiled'});
 }else if(d.type==='step'){
 if(!guidanceFn)throw Error('Guidance not compiled.');const result=guidanceFn(d.state,api);
 if(!result||typeof result!=='object')throw Error('Return an object: { throttle, pitch, roll, yaw }.');
 for(const k of ['throttle','pitch','roll','yaw']){if(typeof result[k]!=='number'||!Number.isFinite(result[k]))throw Error('Invalid '+k+': expected finite number.');}
 self.postMessage({type:'result',id:d.id,command:result});
 }}catch(err){self.postMessage({type:'error',message:String(err&&err.message||err).slice(0,280)});}}`;
function workerFailure(message){customError=message;workerReady=false;workerPending=false;if(worker){worker.terminate();worker=null}clearTimeout(workerCompileTimer);$('code-status').textContent='ERROR · '+message;$('code-status').style.color='#ff919a';if(state.guidance==='custom')setMode('manual');showToast(message,'bad')}
function compileCustom(){const code=$('code').value;try{localStorage.setItem('selene3d-guidance',code)}catch{}
 if(typeof Worker==='undefined'){workerFailure('Web Workers unavailable in this browser.');return}if(worker)worker.terminate();workerReady=false;workerPending=false;const blob=new Blob([workerProgram],{type:'application/javascript'});let url=URL.createObjectURL(blob);
 try{worker=new Worker(url)}catch(e){URL.revokeObjectURL(url);workerFailure('Worker creation blocked: '+e.message);return}URL.revokeObjectURL(url);
 $('code-status').textContent='Compiling guidance in isolated worker…';$('code-status').style.color='#edc17a';worker.onmessage=e=>{const d=e.data;if(d.type==='compiled'){clearTimeout(workerCompileTimer);workerReady=true;$('code-status').textContent='✓ Compiled. Flight computer is active at 20 Hz.';$('code-status').style.color='#8deac1';setMode('custom');showToast('CUSTOM GUIDANCE ONLINE','good');return}if(d.type==='error'){workerFailure(d.message);return}if(d.type==='result'){if(d.id!==customMessageID)return;workerPending=false;customCommand={throttle:clamp(d.command.throttle,0,1),pitch:clamp(d.command.pitch,-37,37),roll:clamp(d.command.roll,-37,37),yaw:clamp(d.command.yaw,-180,180)}}};worker.onerror=e=>workerFailure('Worker exception: '+(e.message||'unknown'));
 worker.postMessage({type:'compile',code});clearTimeout(workerCompileTimer);workerCompileTimer=setTimeout(()=>{if(!workerReady)workerFailure('Compiler timed out. Check for loops in global script code.')},1800)}
function sendWorkerStep(){if(!worker||!workerReady||state.phase!=='flying')return;workerPending=true;workerPendingAt=performance.now();const id=++customMessageID;worker.postMessage({type:'step',id,state:takeSnapshot()})}
// ---------- HUD, maps, assessments and exports ----------
function showToast(message,kind='normal'){const el=$('toast');el.textContent=message;el.style.borderColor=kind==='bad'?'#d96d76':kind==='good'?'#7edeb4':'#3c91a0';el.classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.remove('show'),2900)}
function clockText(t){let mm=Math.floor(t/60),ss=Math.floor(t%60);return'T+ '+String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0')}
function updateUI(){const s=state.ship;if(!s)return;const h=agl(),speed=Math.hypot(s.vx,s.vz),r=Math.hypot(s.x,s.z),fu=s.fuel/state.fuelMax*100,th=s.throttleActual*100;
 const flightButton=$('fly-btn');
 const flightLabel=state.phase==='paused'?'RESUME FLIGHT':state.phase==='flying'?'FLYING':state.report?'FLY AGAIN':'START FLIGHT';
 if(flightButton.textContent!==flightLabel)flightButton.textContent=flightLabel;
 $('altitude').innerHTML=fmt(h,h<100?1:0)+'<em> m</em>';$('vertical-speed').innerHTML=(s.vy>=0?'+':'')+fmt(s.vy,1)+'<em> m/s</em>';$('horizontal-speed').innerHTML=fmt(speed,1)+'<em> m/s</em>';$('distance').innerHTML=fmt(r,0)+'<em> m</em>';
 $('fuel-read').textContent=fmt(s.fuel,0)+' kg · '+fmt(fu,0)+'%';$('fuel-bar').style.width=clamp(fu,0,100)+'%';$('throttle-read').textContent=fmt(th,0)+'%';$('throttle-bar').style.width=th+'%';$('mass-read').textContent=fmt(s.mass,0)+' kg';$('twr-read').textContent=fmt(state.maxThrust*s.throttleActual/(s.mass*state.gravity),2);$('ttc-read').textContent=s.vy<-.01?fmt(h/(-s.vy),1)+' s':'—';
 $('tilt-read').textContent=fmt(s.pitch*DEG,1)+'° / '+fmt(s.roll*DEG,1)+'°';$('yaw-read').textContent=fmt(s.yaw*DEG,0)+'°';$('accel-read').textContent=fmt(state.maxThrust*s.throttleActual/s.mass,1)+' m/s²';$('throttle-dock').textContent=fmt(s.throttleCmd*100,0)+'%';if(document.activeElement!==$('throttle-slider'))$('throttle-slider').value=Math.round(s.throttleCmd*100);
 $('top-phase').textContent=state.phase==='flying'?'POWERED DESCENT':state.phase==='paused'?'FLIGHT PAUSED':state.phase==='landed'?'SAFE TOUCHDOWN':state.phase==='crashed'?'VEHICLE LOST':'MISSION READY';$('top-light').classList.toggle('on',state.phase==='flying'||state.phase==='landed');$('clock').textContent=clockText(state.t);$('pause-btn').textContent=state.phase==='paused'?'RESUME':'PAUSE';$('scene-phase').textContent=state.phase==='flying'?state.guidance.toUpperCase()+' / LUNAR DESCENT':state.phase==='landed'?'CONTACT LIGHT · SAFE LANDING':state.phase==='crashed'?'IMPACT / LANDING FAILED':state.phase==='paused'?'SIMULATION HOLD':'3D POWERED DESCENT / STANDBY';$('scene-tip').textContent=state.phase==='flying'?'RADAR '+fmt(h,0)+' M  •  X / Z TO PAD '+fmt(r,0)+' M  •  '+(state.guidance==='manual'?'PILOT CONTROL':'GNC '+state.guidance.toUpperCase()):'DRAG TO ORBIT · CAMERA VIEWS · MANUAL OR AUTONOMOUS GUIDANCE';
 const mobileMode=state.guidance==='polynomial'?'POLY':state.guidance.toUpperCase();
 $('mobile-state').textContent=state.phase==='flying'?mobileMode:state.phase.toUpperCase();$('mobile-alt').textContent=fmt(h,1)+' m';$('mobile-drop').textContent=fmt((state.startAGL||h)-h,1)+' m';$('mobile-vy').textContent=(s.vy>=0?'+':'')+fmt(s.vy,1)+' m/s';const progress=clamp(1-h/Math.max(1,state.startAGL||h),0,1)*100;$('descent-progress').style.height=progress+'%';$('alt-dot').style.bottom='calc('+progress+'% - 2px)';
 $('guidance-live').textContent=state.guidance.toUpperCase();$('computer-status').textContent=state.guidance==='manual'?'STANDBY':state.guidance==='custom'?(workerReady?'USER CODE':'FAULT'):'ENGAGED';
 const inside=r<=missions[state.mission].radius,objectives=[['Enter landing zone',inside],['Lateral speed < 2.35 m/s',speed<2.35],['Descent rate < 3.10 m/s',Math.abs(s.vy)<3.1],['Tilt < 9 degrees',Math.hypot(s.pitch,s.roll)*DEG<9],['Propellant available',s.fuel>0]];
 const el=$('objectives');if(el.children.length!==objectives.length){el.innerHTML=objectives.map(()=>'<div class="objective"><span class="check">✓</span><span></span></div>').join('')}objectives.forEach(([name,good],i)=>{const item=el.children[i];item.classList.toggle('done',good);item.children[1].textContent=name});drawAttitude();drawMap()}
function adjustCanvas(id){const can=$(id),d=screen.dpr,w=can.clientWidth||233,h=can.clientHeight||138;if(can.width!==Math.floor(w*d)||can.height!==Math.floor(h*d)){can.width=Math.floor(w*d);can.height=Math.floor(h*d)}const c=can.getContext('2d');c.setTransform(d,0,0,d,0,0);return{c,w,h}}
function drawAttitude(){if(!state.ship)return;const {c,w,h}=adjustCanvas('attitude-display'),s=state.ship;c.clearRect(0,0,w,h);c.save();c.translate(w/2,h/2);c.beginPath();c.rect(-w/2+2,-h/2+2,w-4,h-4);c.clip();c.rotate(-s.roll);const pitchOffset=clamp(s.pitch*DEG,-60,60)*1.4;c.translate(0,pitchOffset);c.fillStyle='rgba(48,86,113,.34)';c.fillRect(-w,-h*2,w*2,h*2);c.fillStyle='rgba(117,90,66,.5)';c.fillRect(-w,0,w*2,h*2);c.strokeStyle='#a0d9e1';c.lineWidth=1.2;c.beginPath();c.moveTo(-w,0);c.lineTo(w,0);c.stroke();c.lineWidth=.6;c.strokeStyle='rgba(181,227,235,.46)';for(let i=-60;i<=60;i+=10){if(!i)continue;const y=-i*1.4;c.beginPath();c.moveTo(-12,y);c.lineTo(12,y);c.stroke()}c.restore();c.save();c.translate(w/2,h/2);c.strokeStyle='#8ce6dd';c.lineWidth=2;c.beginPath();c.moveTo(-42,0);c.lineTo(-12,0);c.lineTo(0,7);c.lineTo(12,0);c.lineTo(42,0);c.stroke();c.fillStyle='#c7f7ee';c.font='700 10px ui-monospace,monospace';c.textAlign='center';c.fillText('ATTITUDE DIRECTOR',0,-h/2+16);c.restore()}
function drawMap(){if(!state.ship)return;const{c,w,h}=adjustCanvas('map-display'),s=state.ship,mx=w/2,my=h/2,range=Math.max(105,Math.hypot(s.x,s.z)*1.22,agl()*.21),scale=Math.min(w,h)*.41/range;const pt=(x,z)=>[mx+x*scale,my-z*scale];c.fillStyle='#081624';c.fillRect(0,0,w,h);c.strokeStyle='rgba(91,160,188,.14)';c.lineWidth=1;for(let r=1;r<4;r++){c.beginPath();c.arc(mx,my,r*35*scale,0,2*PI);c.stroke()}c.beginPath();c.moveTo(mx,0);c.lineTo(mx,h);c.moveTo(0,my);c.lineTo(w,my);c.stroke();c.strokeStyle='#6dd9d2';c.lineWidth=1.5;c.beginPath();c.arc(mx,my,missions[state.mission].radius*scale,0,2*PI);c.stroke();c.fillStyle='rgba(117,225,221,.10)';c.fill();const [sx,sy]=pt(s.x,s.z);c.strokeStyle='rgba(171,231,236,.42)';c.setLineDash([4,4]);c.beginPath();c.moveTo(mx,my);c.lineTo(sx,sy);c.stroke();c.setLineDash([]);
 c.fillStyle='#e6faff';c.beginPath();c.arc(sx,sy,4.5,0,2*PI);c.fill();c.strokeStyle='#e6faff';c.beginPath();c.moveTo(sx-9,sy);c.lineTo(sx+9,sy);c.moveTo(sx,sy-9);c.lineTo(sx,sy+9);c.stroke();const tf=ballisticTTC(),px=s.x+s.vx*tf,pz=s.z+s.vz*tf,[bx,by]=pt(px,pz);if(Number.isFinite(bx)&&Number.isFinite(by)){c.fillStyle='#ebbd77';c.beginPath();c.arc(bx,by,3.5,0,PI*2);c.fill()}c.fillStyle='#87a9c0';c.font='700 9px ui-monospace,monospace';c.fillText('N ↑',w-29,15);c.fillText('±'+Math.round(range)+'m',8,h-7)}
function ballisticTTC(){const s=state.ship,g=state.gravity,y=agl(),disc=s.vy*s.vy+2*g*y;return Math.max(0,(s.vy+Math.sqrt(Math.max(0,disc)))/g)}
function drawOverlay(){const c=$('effects').getContext('2d'),w=screen.w,h=screen.h,d=screen.dpr;c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);if(!state.ship||state.phase==='ready')return;
 const p=projectWorld([0,1.2,0]);if(p&&p[0]>0&&p[0]<w&&p[1]>70&&p[1]<h-90){const x=p[0],y=p[1],r=19;c.strokeStyle='rgba(128,247,225,.92)';c.lineWidth=1.4;c.beginPath();c.arc(x,y,r,0,PI*2);c.moveTo(x-r-13,y);c.lineTo(x-r+2,y);c.moveTo(x+r-2,y);c.lineTo(x+r+13,y);c.moveTo(x,y-r-12);c.lineTo(x,y-r+2);c.moveTo(x,y+r-2);c.lineTo(x,y+r+12);c.stroke();c.fillStyle='#a5fff0';c.font='800 10px ui-monospace,monospace';c.textAlign='center';c.fillText('LANDING TARGET',x,y-r-17)}
 const s=state.ship,alt=agl();
 if(camera.view==='PAD'){const q=projectWorld([s.x,s.y+4.1,s.z]);if(q){const x=q[0],y=q[1];if(x>18&&x<w-18&&y>160&&y<h-126){c.save();c.strokeStyle='#ffe4a2';c.lineWidth=1.7;c.beginPath();c.arc(x,y,12.5,0,PI*2);c.moveTo(x-18,y);c.lineTo(x-8,y);c.moveTo(x+8,y);c.lineTo(x+18,y);c.moveTo(x,y-18);c.lineTo(x,y-8);c.stroke();c.fillStyle='rgba(6,18,33,.85)';const label='LANDER · '+fmt(alt,0)+' m';c.font='800 10px ui-monospace,monospace';const tw=c.measureText(label).width;c.fillRect(clamp(x-tw/2-7,5,w-tw-19),y+18,tw+14,22);c.fillStyle='#ffdb95';c.textAlign='center';c.fillText(label,clamp(x,12+tw/2,w-12-tw/2),y+33);c.restore()}}}
 if(alt<65&&s.throttleActual>.15&&state.phase==='flying'){const p=projectWorld([s.x,heightAt(s.x,s.z)+.8,s.z]);if(p){const a=clamp((65-alt)/65,0,.38)*s.throttleActual,rad=clamp(80/(camera.zoom*Math.max(.65,alt*.02)),15,130),g=c.createRadialGradient(p[0],p[1],1,p[0],p[1],rad);g.addColorStop(0,`rgba(209,181,128,${a})`);g.addColorStop(1,'rgba(120,105,83,0)');c.fillStyle=g;c.beginPath();c.ellipse(p[0],p[1],rad,rad*.38,0,0,2*PI);c.fill()}}}
function dl(name,content,mime='text/plain'){const blob=new Blob([content],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)}
function exportCSV(){if(!state.telemetry.length){showToast('NO TELEMETRY RECORDED');return}const fields=['t','x','y','z','vx','vy','vz','alt','pitch','roll','yaw','fuel','mass','throttle','ax','ay','az','mode'];const data=[fields.join(','),...state.telemetry.map(r=>fields.map(k=>typeof r[k]==='number'?r[k].toFixed(5):r[k]).join(','))].join('\r\n');dl('selene3d_mission_'+(state.mission+1)+'_telemetry.csv',data,'text/csv;charset=utf-8')}
function exportReport(){if(!state.report){showToast('LAND A SPACECRAFT TO GENERATE THE REPORT');return}let r=state.report;const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');const entries=[['Mission',r.mission],['Flight mode',r.mode],['Outcome',r.safe?r.inside?'Successful precision landing':'Safe off-target landing':'Impact beyond safety limits'],['Score',r.score+' / 100'],['Vertical touchdown speed',fmt(r.vertical,3)+' m/s'],['Horizontal touchdown speed',fmt(r.horiz,3)+' m/s'],['Attitude tilt',fmt(r.tilt,2)+'°'],['Pad miss distance',fmt(r.dist,2)+' m'],['Ground slope',fmt(r.slope,2)+'°'],['Fuel remaining',fmt(r.fuel,1)+' kg'],['Flight time',fmt(r.time,2)+' s'],['Max thrust',fmt(state.maxThrust,0)+' N'],['Lunar gravity',fmt(state.gravity,3)+' m/s²'],['Assessment',r.reason]];let rows=entries.map(([a,b])=>'<tr><td>'+esc(a)+'</td><td>'+esc(b)+'</td></tr>').join('');let html='<!doctype html><html><head><meta charset="utf-8"><title>SELENE 3D Flight Report</title><style>body{font-family:system-ui;margin:42px auto;max-width:760px;color:#162c3e}h1{letter-spacing:-.04em}p{color:#567}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #ddd;padding:11px}td:first-child{width:43%;font-weight:700}</style></head><body><h1>SELENE 3D · Landing Report</h1><p>Generated from local simulation telemetry · Educational 3D spacecraft landing model</p><table>'+rows+'</table><p>Simulation physics: 120 Hz semi-implicit integration, 3-axis translational acceleration, modeled orientation servos, engine throttle lag, variable mass, and procedural lunar terrain.</p></body></html>';dl('selene3d_flight_report.html',html,'text/html;charset=utf-8')}
// ---------- In-game mission dialogs ----------
function hideModal(){$('shade').classList.add('hidden')}
function showModal(html){
 const modal=$('modal');
 modal.innerHTML=html;
 $('shade').classList.remove('hidden');
 modal.scrollTop=0;
}
function introModal(){
 const m=missions[state.mission];
 showModal(`<h1>Descend onto the Moon.</h1>
  <p>Pilot the lander, choose an autopilot, or write your own guidance. Brake the descent and cancel lateral drift before touchdown.</p>
  <div class="tri">
   <div><small>Initial radar altitude</small><b>${fmt(m.start[1],0)} m</b></div>
   <div><small>Range to pad</small><b>${fmt(Math.hypot(m.start[0],m.start[2]),0)} m</b></div>
   <div><small>Surface gravity</small><b>${fmt(state.gravity,3)} m/s²</b></div>
  </div>
  <p><b style="color:#a7eadf">${m.name}.</b> ${m.description}</p>
  <div class="buttons">
   <button class="btn primary" id="modal-start">BEGIN MISSION →</button>
   <button class="btn" id="modal-choose">CHOOSE GUIDANCE</button>
   <button class="btn" id="modal-auto">PID AUTO-LANDING</button>
   <button class="btn" id="modal-demo">WATCH 3× DEMO</button>
   <button class="btn" id="modal-edit">WRITE GUIDANCE &lt;/&gt;</button>
  </div>
  <div class="tipnote">Use W/S for throttle, A/D for roll, the arrows for pitch and yaw, and Q/E and Z/C for translation. Switch to the Pad camera to see the descent from the surface.</div>`);
 $('modal-start').onclick=startFlight;
 $('modal-choose').onclick=chooseGuidance;
 $('modal-auto').onclick=()=>{setMode('pid');startFlight()};
 $('modal-demo').onclick=()=>{
  setMode('pid');camera.view='PAD';$('camera-btn').textContent='CAM: PAD';
  state.scale=3;$('speed-setting').value=3;$('speed-val').textContent='3.0×';$('mobile-speed-btn').textContent='TIME 3×';
  startFlight();showToast('DEMO ON · SURFACE CAMERA · 3× TIME');
 };
 $('modal-edit').onclick=()=>{hideModal();openCode()};
}
function showPause(){
 const s=state.ship;
 showModal(`<h1>Simulation paused.</h1>
  <p>Change guidance modes or resume from the saved flight state.</p>
  <div class="tri">
   <div><small>Radar altitude</small><b>${fmt(agl(),1)} m</b></div>
   <div><small>Vertical speed</small><b>${fmt(s.vy,2)} m/s</b></div>
   <div><small>Fuel remaining</small><b>${fmt(s.fuel,0)} kg</b></div>
  </div>
  <div class="buttons">
   <button class="btn primary" id="modal-resume">RESUME DESCENT →</button>
   <button class="btn" id="modal-choose">CHOOSE GUIDANCE</button>
   <button class="btn" id="modal-restart">RESTART MISSION</button>
   <button class="btn" id="modal-guidance">GUIDANCE EDITOR</button>
  </div>`);
 $('modal-resume').onclick=startFlight;
 $('modal-choose').onclick=chooseGuidance;
 $('modal-restart').onclick=()=>initMission(state.mission);
 $('modal-guidance').onclick=()=>{hideModal();openCode()};
}
function showResult(){const r=state.report;if(!r)return;showModal(`<div class="hero">POST-FLIGHT ASSESSMENT // ${r.safe?'TOUCHDOWN VERIFIED':'VEHICLE LOST'}</div><h1>${r.safe?(r.inside?'Precision landing complete.':'Safe landing, outside pad.'):'Hard impact on the lunar surface.'}</h1><div class="score ${r.safe?'':'fail'}">${r.score}<span style="font-size:16px;color:#91a5b7"> / 100</span></div><p>${r.reason}</p><div class="resultgrid"><div><small>VERTICAL IMPACT SPEED</small><b>${fmt(r.vertical,2)} m/s</b></div><div><small>LATERAL IMPACT SPEED</small><b>${fmt(r.horiz,2)} m/s</b></div><div><small>ATTITUDE TILT</small><b>${fmt(r.tilt,1)}°</b></div><div><small>LANDING DISPERSION</small><b>${fmt(r.dist,1)} m</b></div><div><small>REMAINING PROPELLANT</small><b>${fmt(r.fuel,0)} kg</b></div><div><small>GUIDANCE MODE</small><b>${r.mode.toUpperCase()}</b></div></div><div class="buttons"><button class="btn primary" id="modal-retry">RETRY</button><button class="btn" id="modal-next">NEXT MISSION</button><button class="btn" id="modal-csv">SAVE TELEMETRY</button><button class="btn" id="modal-report">SAVE REPORT</button></div><div class="tipnote">Touchdown safety envelope: |vertical speed| ≤ 3.1 m/s; horizontal speed ≤ 2.35 m/s; combined pitch/roll tilt ≤ 9°; local slope ≤ 11°.</div>`);$('modal-retry').onclick=()=>initMission(state.mission);$('modal-next').onclick=()=>initMission((state.mission+1)%missions.length);$('modal-csv').onclick=exportCSV;$('modal-report').onclick=exportReport}
// ---------- Editor, user inputs, camera interaction ----------
const mobilePanels=[['left-panel','mission-menu'],['right-panel','data-menu']];
function setSidePanel(next){
 for(const [id,button] of mobilePanels){
  $(id).classList.toggle('open',id===next);
  $(button).setAttribute('aria-expanded',String(id===next));
 }
}
function chooseGuidance(){
 hideModal();
 closeCode();
 setSidePanel('left-panel');
 const select=$('guidance-select');
 $('left-panel').scrollTop=select.closest('.card').offsetTop;
 select.focus({preventScroll:true});
}

let codeReturnFocus=null, codeReturnPanel=null;
function openCode(){
 if(!$('codepanel').classList.contains('hidden'))return;
 codeReturnFocus=document.activeElement;
 codeReturnPanel=codeReturnFocus?.closest('.sidebar.open')?.id;
 keysReset();
 $('codepanel').classList.remove('hidden');
 setSidePanel();
 $('code').focus();
}
function closeCode(restoreFocus=false){
 if($('codepanel').classList.contains('hidden'))return;
 $('codepanel').classList.add('hidden');
 if(restoreFocus){
  if(codeReturnPanel)setSidePanel(codeReturnPanel);
  const fallback=$('code-btn').offsetParent?$('code-btn'):$('mobile-code-btn');
  const target=codeReturnFocus?.isConnected&&codeReturnFocus.offsetParent?codeReturnFocus:fallback;
  target.focus();
 }
 codeReturnFocus=codeReturnPanel=null;
}
function cycleCamera(){let choices=['CHASE','PAD','ORBIT','TOP','COCKPIT'],i=choices.indexOf(camera.view);camera.view=choices[(i+1)%choices.length];$('camera-btn').textContent='CAM: '+camera.view;showToast('CAMERA · '+camera.view)}
function bindUI(){missions.forEach((m,i)=>{const opt=document.createElement('option');opt.value=i;opt.textContent=String(i+1).padStart(2,'0')+'  '+m.name;$('mission-select').appendChild(opt)});
 $('mission-select').onchange=e=>initMission(Number(e.target.value));$('guidance-select').onchange=e=>setMode(e.target.value);$('take-control').onclick=()=>setMode('manual');$('open-editor').onclick=openCode;$('code-btn').onclick=openCode;$('mobile-code-btn').onclick=openCode;$('code-close').onclick=()=>closeCode(true);
 $('compile-btn').onclick=compileCustom;$('example-btn').onclick=()=>{$('code').value=exampleCode;$('code-status').textContent='Example loaded — click COMPILE & ACTIVATE.'};$('save-code-btn').onclick=()=>dl('selene3d_custom_guidance.js',$('code').value,'text/javascript;charset=utf-8');$('import-code-btn').onclick=()=>$('file-import').click();$('file-import').onchange=e=>{const f=e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{$('code').value=String(rd.result);$('code-status').textContent='Imported '+f.name+' — click COMPILE & ACTIVATE.'};rd.readAsText(f);e.target.value=''};
 $('code').addEventListener('keydown',e=>{if(e.key==='Tab'&&!e.shiftKey&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();const t=e.target,a=t.selectionStart,b=t.selectionEnd;t.value=t.value.slice(0,a)+'  '+t.value.slice(b);t.selectionStart=t.selectionEnd=a+2}});
 $('mobile-speed-btn').onclick=()=>{const choices=[1,2,4],current=Number(state.scale),at=choices.findIndex(x=>Math.abs(x-current)<.01);const next=choices[(at+1)%choices.length];state.scale=next;$('speed-setting').value=String(next);$('speed-val').textContent=next.toFixed(1)+'×';$('mobile-speed-btn').textContent='TIME '+next+'×';showToast('TIME ACCELERATION · '+next+'×')};
 $('camera-btn').onclick=cycleCamera;$('restart-btn').onclick=()=>initMission(state.mission);$('pause-btn').onclick=pauseToggle;$('fly-btn').onclick=()=>{if(state.phase==='ready'||state.phase==='landed'||state.phase==='crashed')startFlight();else if(state.phase==='paused')pauseToggle();else showToast('FLIGHT ALREADY IN PROGRESS')};$('cut-btn').onclick=()=>{setMode('manual');state.ship.throttleCmd=0;$('throttle-slider').value=0;showToast('ENGINE CUTOFF')};$('csv-btn').onclick=exportCSV;$('report-btn').onclick=exportReport;
 $('throttle-slider').oninput=e=>{if(state.guidance!=='manual')setMode('manual');state.ship.throttleCmd=Number(e.target.value)/100};
 const sliderInfo=[['fuel-load','fuel-setting',v=>v+'%'],['thrust-setting','thrust-val',v=>v+' kN'],['gravity-setting','gravity-val',v=>Number(v).toFixed(3)],['speed-setting','speed-val',v=>Number(v).toFixed(1)+'×'],['detail-setting','detail-val',v=>['LOW','MEDIUM','HIGH'][v]]];for(let [a,b,format]of sliderInfo)$(a).oninput=e=>{const v=e.target.value;$(b).textContent=format(v);if(a==='speed-setting'){state.scale=Number(v);$('mobile-speed-btn').textContent='TIME '+Number(v)+'×'}};
 const mappings={KeyW:'throttleUp',KeyS:'throttleDown',KeyA:'rollLeft',KeyD:'rollRight',ArrowUp:'pitchUp',ArrowDown:'pitchDown',ArrowLeft:'yawLeft',ArrowRight:'yawRight',KeyQ:'strafeLeft',KeyE:'strafeRight',KeyZ:'strafeBack',KeyC:'strafeForward'};
 window.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
  if(!$('codepanel').classList.contains('hidden')){
   if(e.code==='Escape'){e.preventDefault();closeCode(true);}
   return;
  }
  if(e.target.closest?.('input,textarea,select,button,a,summary,[contenteditable]'))return;
  const control=mappings[e.code];
  if(control&&state.phase==='flying'){
   keys[control]=true;
   e.preventDefault();
   if(state.guidance!=='manual')setMode('manual');
   return;
  }
  if(e.repeat)return;
  switch(e.code){case'KeyV':cycleCamera();break;case'KeyP':case'Escape':pauseToggle();break;case'KeyR':initMission(state.mission);break;case'KeyG':setMode('pid');break;case'KeyX':setMode('manual');state.ship.throttleCmd=0;break;case'Space':if(state.phase==='ready')startFlight();else pauseToggle();e.preventDefault();break}
 });
 window.addEventListener('keyup',e=>{const control=mappings[e.code];if(control&&keys[control]){keys[control]=false;e.preventDefault()}});window.addEventListener('blur',keysReset);
 for(const button of document.querySelectorAll('[data-hold]')){const key=button.dataset.hold;button.addEventListener('pointerdown',e=>{e.preventDefault();if(state.guidance!=='manual')setMode('manual');holds[key]=true;button.classList.add('held');button.setPointerCapture?.(e.pointerId)});const release=e=>{holds[key]=false;button.classList.remove('held');try{if(button.hasPointerCapture?.(e.pointerId))button.releasePointerCapture(e.pointerId)}catch{}};button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',()=>{holds[key]=false;button.classList.remove('held')})}
 for(const [id,button] of mobilePanels){
  $(button).onclick=()=>{closeCode();setSidePanel($(id).classList.contains('open')?null:id)};
 }
 let pointerId=null;const can=$('scene-input');can.addEventListener('pointerdown',e=>{if(pointerId!==null)return;pointerId=e.pointerId;camera.lastX=e.clientX;camera.lastY=e.clientY;camera.drag=true;can.setPointerCapture?.(pointerId)});can.addEventListener('pointermove',e=>{if(!camera.drag||e.pointerId!==pointerId)return;let dx=e.clientX-camera.lastX,dy=e.clientY-camera.lastY;camera.lastX=e.clientX;camera.lastY=e.clientY;if(camera.view==='CHASE'){camera.view='ORBIT';$('camera-btn').textContent='CAM: ORBIT'}if(camera.view==='ORBIT'){camera.theta+=dx*.005;camera.phi=clamp(camera.phi+dy*.004,.1,1.43)}});const end=e=>{if(e.pointerId===pointerId){camera.drag=false;pointerId=null}};can.addEventListener('pointerup',end);can.addEventListener('pointercancel',end);can.addEventListener('wheel',e=>{e.preventDefault();camera.zoom=clamp(camera.zoom*Math.exp(e.deltaY*.0012),.42,3.1)},{passive:false});
 window.addEventListener('resize',resize);document.addEventListener('visibilitychange',()=>{physicsClock=performance.now();if(document.hidden)keysReset()});
 try{$('code').value=localStorage.getItem('selene3d-guidance')||exampleCode}catch{$('code').value=exampleCode}}
// ----- Reliability architecture: physics and flight instruments have their own timer.
// A failing or slow WebGL / software drawing frame must NEVER halt the simulation.
const operaMobile = /Android/i.test(navigator.userAgent) && /(OPR|OPT|Opera)/i.test(navigator.userAgent);
let physicsClock=0, physicsTimer=null, lastRenderAt=0, renderFault='', faultCount=0, physicsFault='', hudFault='', physicsPulseCount=0, lastHeartbeat=0;
function runtimeLabel(txt,status){
 const msg=$('runtime-msg'),led=$('runtime-led');
 if(msg)msg.textContent=txt;
 if(led)led.className='rt-led '+(status||'');
}
function showRuntimeError(location,error){
 const message=(error&&error.message)||String(error);
 window.__seleneRuntimeError=location+': '+message;
 runtimeLabel('ERROR · OPEN DIAG','error');
 console.error('[SELENE] '+location,error);
}
function updateDiagnostics(){
 $('runtime-time').textContent='T +'+state.t.toFixed(1)+'s';
 if(physicsFault){runtimeLabel('PHYSICS STOPPED','error')}
 else if(state.phase==='flying'){runtimeLabel('PHYSICS RUNNING','running')}
 else if(state.phase==='paused'){runtimeLabel('PAUSED · RESUME','')}
 else if(state.phase==='landed'){runtimeLabel('TOUCHDOWN','running')}
 else if(state.phase==='crashed'){runtimeLabel('IMPACT','error')}
 else {runtimeLabel('READY FOR FLIGHT','')}
 $('diag-log').textContent=[
  'BROWSER: '+navigator.userAgent.slice(0,150),
  'SIMULATION STATE: '+state.phase,
  'PHYSICS PULSES: '+physicsPulseCount,
  'INTEGRATION STEPS: '+state.steps,
  'SIMULATION TIME: '+state.t.toFixed(3)+' s',
  'RADAR ALTITUDE: '+(state.ship?agl().toFixed(3)+' m':'not initialized'),
  'VERTICAL VELOCITY: '+(state.ship?state.ship.vy.toFixed(3)+' m/s':'not initialized'),
  'RENDERER: '+(gl?'WebGL procedural HD':'Software detailed HD')+' · preference: '+graphicsPreference,
  'DRAW CALLS: '+rafCounter,
  'RENDER FAULTS: '+faultCount,
  'LAST RENDER ERROR: '+(renderFault||'none'),
  'PHYSICS ERROR: '+(physicsFault||'none'),
  'HUD ERROR: '+(hudFault||'none'),
  'SCRIPT ERROR: '+(window.__seleneRuntimeError||'none')
 ].join('\n');
}
function physicsPulse(){
 const now=performance.now();
 if(!physicsClock)physicsClock=now;
 const elapsed=Math.max(0,Math.min((now-physicsClock)/1000,.25));
 physicsClock=now;
 physicsPulseCount++;
 if(state.phase==='flying'&&!physicsFault){
   try{
     // Substeps preserve the original 120Hz semi-implicit dynamics.
     state.accumulator=Math.min(.60,state.accumulator+elapsed*state.scale);
     const dt=1/120;
     let steps=0;
     while(state.accumulator>=dt&&steps<85&&state.phase==='flying'){
       stepPhysics(dt);
       state.accumulator-=dt;
       steps++;
     }
   }catch(e){
     physicsFault=String(e&&e.message||e);
     state.phase='paused';
     showRuntimeError('PHYSICS',e);
   }
 }
 if(now-lastHUD>140){
  lastHUD=now;
  try{updateUI();hudFault=''}catch(e){hudFault=String(e&&e.message||e);showRuntimeError('TELEMETRY',e)}
 }
 if(now-lastHeartbeat>300){
  lastHeartbeat=now;
  try{updateDiagnostics()}catch(e){console.warn('diagnostics',e)}
 }
}
function fallbackAfterRenderFailure(e){
 faultCount++;
 renderFault=String(e&&e.message||e);
 showRuntimeError('3D RENDER',e);
 if(gl){
   try{
    const old=$('world'),replacement=document.createElement('canvas');
    replacement.id='world';
    replacement.setAttribute('aria-label','Software 3D lunar flight scene');
    old.parentNode.replaceChild(replacement,old);
    gl=null;program=null;shaderError=null;assets={};softwareContext=null;
    resize();
    graphicsPreference='software';$('renderer-select').value='software';$('renderer-read').textContent='SOFT HD';$('gfx-btn').textContent='SOFT';$('gfx-btn').classList.add('fallback');
    renderFault+=' (switched to improved software 3D)';
   }catch(e2){renderFault+='; recovery error: '+String(e2)}
 }
}
function renderLoop(timestamp){
 rafCounter++;frames++;
 if(timestamp-lastFPS>1000){
  $('fps').textContent=Math.round(frames*1000/Math.max(1,timestamp-lastFPS))+(gl?' FPS · WEBGL HD':' FPS · SOFTWARE HD');
  lastFPS=timestamp;frames=0;
 }
 // Limit software render work on phones; physics uses an independent 30Hz timer.
 const minGap=gl?0:(window.innerWidth<780?105:70);
 if(timestamp-lastRenderAt>=minGap){
   lastRenderAt=timestamp;
   try{
     if(gl){if(gl.isContextLost()){throw new Error('WebGL context lost')}render3D()}else renderSoftware();
     drawOverlay();
   }catch(e){
     fallbackAfterRenderFailure(e);
     // Keep the rendering loop alive; the physics timer is unaffected.
   }
 }
 try{requestAnimationFrame(renderLoop)}catch(e){showRuntimeError('ANIMATION TIMER',e)}
}
let graphicsPreference='auto', graphicsFaultCount=0;
function setGraphics(mode,quiet=false){
 graphicsPreference=mode;try{localStorage.setItem('selene-graphics',mode)}catch(e){}
 // HTML Canvas contexts cannot change type, so swap the draw-only canvas;
 // scene-input retains all camera pointer handlers and physics is untouched.
 const old=$('world'),replacement=document.createElement('canvas');replacement.id='world';replacement.setAttribute('aria-label','Rendered 3D lunar landscape');old.parentNode.replaceChild(replacement,old);
 gl=null;program=null;assets={};shaderError=null;softwareContext=null;graphicsFaultCount=0;
 resize();
 if(mode!=='software'){
   try{if(initGL()){initMeshes();}else{gl=null;program=null;shaderError=null}}catch(e){renderFault=String(e);gl=null;program=null;shaderError=null;console.warn('WebGL unavailable',e)}
 }
 if(!gl){try{softwareContext=$('world').getContext('2d',{alpha:true});if(!softwareContext){const c=$('world'),fresh=document.createElement('canvas');fresh.id='world';c.parentNode.replaceChild(fresh,c);resize();softwareContext=fresh.getContext('2d',{alpha:true})}}catch(e){showRuntimeError('SOFTWARE GRAPHICS',e)}}
 $('renderer-select').value=mode;
 const label=gl?'GPU HD':'SOFT HD';$('renderer-read').textContent=label;
 const btn=$('gfx-btn');btn.textContent=gl?'GPU':'SOFT';btn.classList.toggle('fallback',!gl);
 if(!quiet)showToast(gl?'ENHANCED WEBGL GRAPHICS ENABLED':'COMPATIBILITY 3D · ENHANCED REGOLITH TEXTURES');
 updateDiagnostics();
}
function boot(){
 runtimeLabel('SCRIPT ACTIVE · STARTING','');
 // Install flight diagnostic buttons before graphics initialization.
 $('diag-btn').onclick=()=>{$('diag-panel').hidden=!$('diag-panel').hidden;updateDiagnostics()};
 $('diag-close').onclick=()=>{$('diag-panel').hidden=true};
 $('diag-test').onclick=()=>{
   $('diag-panel').hidden=true;
   physicsFault='';
   if(state.phase!=='ready')initMission(state.mission,false);
   setMode('pid');
   camera.view='PAD';$('camera-btn').textContent='CAM: PAD';
   state.scale=3;$('mobile-speed-btn').textContent='TIME 3×';
   startFlight();
   showToast('AUTOMATIC FLIGHT TEST · CHECK RUNNING TIME');
 };
 try{bindUI();resize();}catch(e){showRuntimeError('USER INTERFACE',e);return}
 // Use the best renderer Opera can actually initialize; independently timed
 // physics and fallback protection now make trying WebGL safe.
 $('detail-setting').value=window.innerWidth<780?'1':'2';
 $('detail-val').textContent=window.innerWidth<780?'MEDIUM':'HIGH';
 let preferred='auto';try{preferred=localStorage.getItem('selene-graphics')||'auto'}catch(e){}
 if(!['auto','webgl','software'].includes(preferred))preferred='auto';
 setGraphics(preferred,true);
 $('renderer-select').onchange=e=>setGraphics(e.target.value);
 $('gfx-btn').onclick=()=>setGraphics(gl?'software':'auto');
 try{
   setMode('manual');initMission(0,true);
 }catch(e){showRuntimeError('MISSION SETUP',e);return}
 // Start physics timer *before* any potentially expensive graphics work.
 physicsClock=performance.now();
 physicsTimer=setInterval(physicsPulse,33);
 physicsPulse();
 try{requestAnimationFrame(renderLoop)}catch(e){showRuntimeError('DRAW STARTUP',e)}
}

boot();
