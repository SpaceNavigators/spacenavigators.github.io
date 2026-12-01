
'use strict';
(()=>{
const $=(id)=>document.getElementById(id);
const canvas=$('scene'),ctx=canvas.getContext('2d',{alpha:false});
// ARES CINEMATIC RENDERER — standalone WebGL1 graphics layer; flight physics remains unchanged.
function makeCinematicRenderer(el){
 const gl=el.getContext('webgl',{alpha:false,depth:true,stencil:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'high-performance'}) || el.getContext('experimental-webgl');
 if(!gl)return null;
 const vs=`attribute vec3 aPos;attribute vec3 aNor;attribute vec4 aCol;uniform mat4 uVP;uniform vec4 uQ;uniform vec3 uOffset;uniform vec3 uScale;varying vec3 vNormal;varying vec3 vWorld;varying vec4 vColor;void main(){vec3 p=aPos*uScale,n=aNor;vec3 t=2.0*cross(uQ.yzw,p);p=p+uQ.x*t+cross(uQ.yzw,t);t=2.0*cross(uQ.yzw,n);n=n+uQ.x*t+cross(uQ.yzw,t);vNormal=normalize(n);vWorld=p+uOffset;vColor=aCol;gl_Position=uVP*vec4(vWorld,1.0);}`;
 const fs=`precision mediump float;varying vec3 vNormal;varying vec3 vWorld;varying vec4 vColor;uniform vec3 uEye;uniform float uFog;uniform float uGlow;uniform float uTime;uniform float uSurface;uniform sampler2D uSoilTex;uniform vec3 uSun;float texNoise(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 void main(){vec3 n=normalize(vNormal);vec3 l=normalize(uSun);float diffuse=max(0.0,dot(n,l));float rim=pow(1.0-max(0.0,dot(n,normalize(uEye-vWorld))),2.0);float spec=pow(max(0.0,dot(reflect(-l,n),normalize(uEye-vWorld))),22.0);vec3 col=vColor.rgb*(0.43+0.64*diffuse)+vec3(1.0,0.81,0.65)*spec*0.2+vec3(0.48,0.27,0.18)*rim*0.16;if(uSurface>.5){vec3 regolith=texture2D(uSoilTex,vWorld.xy*.040).rgb;float large=texNoise(floor(vWorld.xy*.18));col*=mix(vec3(1.0),regolith*1.12,.82);col*=(.90+large*.17);}else{float metal=texNoise(floor(vWorld.xy*16.0+vWorld.z*11.0))-.5;col+=vec3(metal*.015);}
 col=mix(col,vec3(1.0,0.69,0.29),clamp(uGlow,0.0,1.0)*0.82);float fog=1.0-exp(-length(uEye-vWorld)*uFog);col=mix(col,vec3(0.70,0.40,0.29),clamp(fog,0.0,0.92));col=pow(max(col,0.0),vec3(0.93));gl_FragColor=vec4(col,vColor.a);}`;
 const skyVS=`attribute vec2 aPos;varying vec2 uv;void main(){uv=aPos*.5+.5;gl_Position=vec4(aPos,0.99999,1.0);}`;
 const skyFS=`precision mediump float;varying vec2 uv;uniform float uAlt;uniform float uDust;uniform float uTime;uniform float uDay;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){float y=uv.y;float high=smoothstep(32000.0,95000.0,uAlt);float haze=smoothstep(0.13,0.48,y)*(1.0-smoothstep(0.51,0.82,y));vec3 top=mix(vec3(.105,.15,.205),vec3(.015,.024,.047),high);vec3 horizon=mix(vec3(.82,.46,.30),vec3(.36,.19,.15),high);vec3 base=mix(horizon,top,smoothstep(.17,.96,y));base=mix(base,vec3(.75,.47,.34),haze*(.11+uDust*.24));float ss=length((uv-vec2(.77,.78))*vec2(1.0,1.5));base+=vec3(1.0,.60,.34)*.24*exp(-ss*ss*14.);base+=vec3(1.0,.87,.62)*1.1*exp(-ss*ss*3600.);float band=.004*sin(uv.y*470.0+uv.x*190.0+uTime*.02);base+=band;vec2 cell=floor(uv*vec2(410.,220.));float st=step(.995,hash(cell))*smoothstep(.2,.0,length(fract(uv*vec2(410.,220.))-.5));base+=vec3(st*high*.5);float curve=smoothstep(.30,.05,length((uv-vec2(.51,-.44))*vec2(.75,1.0))-.76);base=mix(base,vec3(.55,.25,.15),high*curve*.7);float vign=1.0-.21*pow(length((uv-.5)*1.26),2.);gl_FragColor=vec4(base*vign,1.0);}`;
 function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('WebGL shader: '+gl.getShaderInfoLog(s));return s;}
 function program(v,f){const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,v));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('WebGL link: '+gl.getProgramInfoLog(p));return p;}
 let prog,skyprog;try{prog=program(vs,fs);skyprog=program(skyVS,skyFS);}catch(e){console.error(e);return null;}
 const a={p:gl.getAttribLocation(prog,'aPos'),n:gl.getAttribLocation(prog,'aNor'),c:gl.getAttribLocation(prog,'aCol')};const u={VP:gl.getUniformLocation(prog,'uVP'),q:gl.getUniformLocation(prog,'uQ'),o:gl.getUniformLocation(prog,'uOffset'),s:gl.getUniformLocation(prog,'uScale'),eye:gl.getUniformLocation(prog,'uEye'),fog:gl.getUniformLocation(prog,'uFog'),glow:gl.getUniformLocation(prog,'uGlow'),surface:gl.getUniformLocation(prog,'uSurface'),soil:gl.getUniformLocation(prog,'uSoilTex'),time:gl.getUniformLocation(prog,'uTime'),sun:gl.getUniformLocation(prog,'uSun')};
 const su={alt:gl.getUniformLocation(skyprog,'uAlt'),dust:gl.getUniformLocation(skyprog,'uDust'),time:gl.getUniformLocation(skyprog,'uTime'),day:gl.getUniformLocation(skyprog,'uDay')};
 const skyquad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyquad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
 let quality='balanced',effects=true,terrainMesh=null,rocksMesh=null,craftEntry=null,craftLand=null,canopy=null,plumes=null,plasma=null,dustMesh=null,shadowMesh=null,landMarks=null;
 let terrainStamp='',dpr=1,drawCount=0;
 const RG=(r,g,b,alpha=1)=>[r/255,g/255,b/255,alpha];
 // Procedural regolith material: noisy sediment, micro-pebbles and diffuse mineral grains.
 // Everything is generated locally once and mipmapped, so the HTML remains fully offline.
 function makeSoilTexture(){const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');const image=g.createImageData(512,512),d=image.data;
  let grids=[64,16,4].map(n=>{let arr=new Float32Array((n+1)*(n+1));for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)arr[j*(n+1)+i]=Math.sin((i%n)*26.3+(j%n)*15.94)*.5+.5;return{n,arr};});
  function nAt(x,y,grid){const {n,arr}=grid,u=x/512*n,v=y/512*n;let i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;a=a*a*(3-2*a);b=b*b*(3-2*b);const at=(ix,iy)=>arr[(iy%n)*(n+1)+(ix%n)];return((at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b);}
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){let q=nAt(x,y,grids[0])*.36+nAt(x,y,grids[1])*.40+nAt(x,y,grids[2])*.24,grain=(Math.sin(x*33.93+y*16.14)*1234.59)%1;let b=Math.max(0,Math.min(1,q*.9+.09+grain*.07)),k=(y*512+x)*4;d[k]=Math.floor(152+70*b);d[k+1]=Math.floor(131+58*b);d[k+2]=Math.floor(106+46*b);d[k+3]=255;}
  g.putImageData(image,0,0);
  for(let i=0;i<5500;i++){let x=(Math.sin(i*61.31)*.5+.5)*512,y=(Math.sin(i*19.77+3)*.5+.5)*512,sz=.25+Math.pow(Math.abs(Math.sin(i*7.66)),5)*3.0,t=(Math.sin(i*4.23)*.5+.5);g.fillStyle=`rgba(35,23,17,${.13+t*.16})`;g.beginPath();g.ellipse(x+sz*.25,y+sz*.26,sz*1.33,sz*.72,.3,0,Math.PI*2);g.fill();g.fillStyle=`rgba(${118+t*75},${93+t*59},${69+t*48},${.39+t*.32})`;g.beginPath();g.ellipse(x,y,sz,sz*.65,.3,0,Math.PI*2);g.fill();g.fillStyle='rgba(255,229,195,.18)';g.beginPath();g.ellipse(x-sz*.30,y-sz*.2,sz*.53,sz*.23,.3,0,Math.PI*2);g.fill();}
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);return t;
 }
 const soilTex=makeSoilTexture();

 const cp={white:RG(231,222,201),metal:RG(148,166,169),dark:RG(32,41,49),gold:RG(197,148,78),foil:RG(224,179,98),bronze:RG(155,88,57),ceramic:RG(104,69,55),red:RG(188,72,51),ivory:RG(236,215,185),blue:RG(72,133,160),tan:RG(185,121,77)};
 function rand(n){const x=Math.sin(n*78.233+31.89)*43758.545;return x-Math.floor(x);}
 function noise2(x,z){let a=Math.floor(x),b=Math.floor(z),fx=x-a,fz=z-b;fx=fx*fx*(3-2*fx);fz=fz*fz*(3-2*fz);let a0=rand(a*19.77+b*35.91),a1=rand((a+1)*19.77+b*35.91),b0=rand(a*19.77+(b+1)*35.91),b1=rand((a+1)*19.77+(b+1)*35.91);return (a0+(a1-a0)*fx)*(1-fz)+(b0+(b1-b0)*fx)*fz;}
 function height(x,y,rough){let n=(noise2(x*.006,y*.006)-noise2(0,0))*30+(noise2(x*.021,y*.021)-noise2(0,0))*9+(noise2(x*.11,y*.11)-noise2(0,0))*1.3;
   let dune=Math.sin(x*.014+y*.009)*8+(Math.cos(y*.012-x*.004)-1)*10;
   let crater=0;for(let k=0;k<10;k++){let cx=(rand(k*3+1)-.5)*1150,cy=(rand(k*3+3)-.5)*1150,r=16+rand(k*9+2)*58,d=Math.hypot(x-cx,y-cy)/r;crater+=(-13*Math.exp(-d*d*3.6)+9*Math.exp(-Math.pow((d-1.12)*3.8,2)))*(0.5+rand(k*71));}
   return (n+dune+crater)*rough*.33;
 }
 class Mesh{
  constructor(){this.v=[];this.idx=[];this.count=0;}
  tri(p1,p2,p3,col){const ax=p2[0]-p1[0],ay=p2[1]-p1[1],az=p2[2]-p1[2],bx=p3[0]-p1[0],by=p3[1]-p1[1],bz=p3[2]-p1[2];let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,mag=Math.hypot(nx,ny,nz)||1;nx/=mag;ny/=mag;nz/=mag;
  for(const p of [p1,p2,p3])this.v.push(...p,nx,ny,nz,...col);this.count+=3;}
  triSmooth(p1,p2,p3,n1,n2,n3,c1,c2,c3){for(const [p,n,col] of [[p1,n1,c1],[p2,n2,c2],[p3,n3,c3]])this.v.push(...p,...n,...col);this.count+=3;}
  quad(a,b,c,d,col){this.tri(a,b,c,col);this.tri(a,c,d,col);}
  box(x,y,z,dx,dy,dz,col){let x0=x-dx/2,x1=x+dx/2,y0=y-dy/2,y1=y+dy/2,z0=z-dz/2,z1=z+dz/2;const p=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];for(let ids of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])this.quad(...ids.map(i=>p[i]),col);}
  cyl(x,y,z,r1,r2,hi,segments,col,cap=true){let z0=z-hi/2,z1=z+hi/2;for(let i=0;i<segments;i++){let t=i*Math.PI*2/segments,t1=(i+1)*Math.PI*2/segments;let a=[x+r1*Math.cos(t),y+r1*Math.sin(t),z0],b=[x+r1*Math.cos(t1),y+r1*Math.sin(t1),z0],c=[x+r2*Math.cos(t1),y+r2*Math.sin(t1),z1],d=[x+r2*Math.cos(t),y+r2*Math.sin(t),z1];this.quad(a,b,c,d,col);if(cap){this.tri([x,y,z0],b,a,col);this.tri([x,y,z1],d,c,col);}}}
  sphere(x,y,z,r,col,lon=12,lat=8){for(let j=0;j<lat;j++){let a=Math.PI*j/lat,b=Math.PI*(j+1)/lat;for(let i=0;i<lon;i++){let u=i*Math.PI*2/lon,v=(i+1)*Math.PI*2/lon;const pt=(t,p)=>[x+r*Math.sin(p)*Math.cos(t),y+r*Math.sin(p)*Math.sin(t),z+r*Math.cos(p)];this.quad(pt(u,a),pt(v,a),pt(v,b),pt(u,b),col);}}}
  rod(a,b,r,col,n=8){const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...d)||1;let dir=d.map(x=>x/len),ref=Math.abs(dir[2])<.88?[0,0,1]:[0,1,0],u=[dir[1]*ref[2]-dir[2]*ref[1],dir[2]*ref[0]-dir[0]*ref[2],dir[0]*ref[1]-dir[1]*ref[0]],m=Math.hypot(...u)||1;u=u.map(x=>x/m);const v=[dir[1]*u[2]-dir[2]*u[1],dir[2]*u[0]-dir[0]*u[2],dir[0]*u[1]-dir[1]*u[0]];
  for(let j=0;j<n;j++){const t=j*2*Math.PI/n,t2=(j+1)*2*Math.PI/n,pt=(pos,ang)=>pos.map((x,i)=>x+r*(Math.cos(ang)*u[i]+Math.sin(ang)*v[i]));this.quad(pt(a,t),pt(a,t2),pt(b,t2),pt(b,t),col);}}
  upload(){if(!this.count)return null;const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.v),gl.STATIC_DRAW);return{buf:b,count:this.count};}
 }
 function makeEntry(){let m=new Mesh();const n=36,levels=[[-1.8,.74],[-1.45,1.14],[-.75,1.62],[.12,2.16],[.48,2.21]];for(let j=0;j<levels.length-1;j++){const [z0,r0]=levels[j],[z1,r1]=levels[j+1];for(let i=0;i<n;i++){const t=i*2*Math.PI/n,t2=(i+1)*2*Math.PI/n,pt=(r,t,z)=>[r*Math.cos(t),r*Math.sin(t),z];const cc=(i+j)%7===0?RG(212,194,158):j===0?RG(89,104,112):j===1?RG(179,188,180):RG(218,210,192);m.quad(pt(r0,t,z0),pt(r0,t2,z0),pt(r1,t2,z1),pt(r1,t,z1),cc);}}
  for(let ring=0;ring<8;ring++){const r0=ring/8*2.22,r1=(ring+1)/8*2.22;for(let i=0;i<36;i++){let t=i*Math.PI/18,t2=(i+1)*Math.PI/18,col=ring%3===0?RG(73+Math.floor(rand(i+ring)*21),49,45):((i+ring)%5===0?RG(180,96,57):RG(121+ring*4,79+ring*2,58));const p=(r,a)=>[r*Math.cos(a),r*Math.sin(a),.5+.075*Math.cos(r*1.1)];m.quad(p(r0,t),p(r1,t),p(r1,t2),p(r0,t2),col);}}
  m.cyl(0,0,-1.95,.32,.32,.5,14,cp.dark);m.box(0,0,-1.72,1.0,.82,.65,cp.metal);for(let i=0;i<8;i++){let ang=i*Math.PI/4;m.rod([.86*Math.cos(ang),.86*Math.sin(ang),-1.44],[1.99*Math.cos(ang),1.99*Math.sin(ang),.16],.055,cp.dark);}
  m.sphere(.5,.3,-1.68,.28,cp.blue);m.rod([0,0,-1.95],[0,0,-2.6],.04,cp.metal);return m.upload();}
 function makeDescent(){let m=new Mesh();const N=8, top=.62,bottom=-.35,rad=1.3;
  for(let i=0;i<N;i++){let a=i*Math.PI*2/N,b=(i+1)*Math.PI*2/N,pa=(r,t,z)=>[r*Math.cos(t),r*Math.sin(t),z];const c=(i%3===0?RG(220,178,98):i%3===1?RG(186,129,65):RG(202,160,96));m.quad(pa(rad,a,bottom),pa(rad,b,bottom),pa(rad,b,top),pa(rad,a,top),c);m.tri([0,0,top],pa(rad,a,top),pa(rad,b,top),i%2?cp.white:cp.metal);m.tri([0,0,bottom],pa(rad,b,bottom),pa(rad,a,bottom),cp.dark);
   m.rod(pa(rad*.91,a,bottom),pa(rad*.91,a,top),.04,cp.dark);}
  m.box(0,0,.84,1.75,1.62,.40,cp.white);m.box(0,0,1.10,.98,1.06,.13,cp.gold);
  for(let x of [-.66,.66])for(let y of [-.72,.72]){m.sphere(x,y,.11,.44,cp.white,12,8);m.cyl(x,y,.20,.17,.17,.97,12,cp.gold);}
  for(let k=0;k<4;k++){let t=k*Math.PI/2+.785,a=[1.04*Math.cos(t),1.04*Math.sin(t),-.20],b=[2.19*Math.cos(t),2.19*Math.sin(t),-2.2];m.rod(a,b,.12,cp.metal,10);m.rod([.78*Math.cos(t),.78*Math.sin(t),.52],b,.042,cp.gold,8);m.rod(b,[2.42*Math.cos(t),2.42*Math.sin(t),-2.22],.10,cp.dark,8);m.cyl(b[0],b[1],-2.26,.36,.40,.10,12,cp.dark);m.cyl(b[0],b[1],-2.18,.16,.16,.08,12,cp.metal);}
  for(let i=0;i<6;i++){let a=i*Math.PI/3,x=1.02*Math.cos(a),y=1.02*Math.sin(a);m.cyl(x,y,-.80,.22,.38,.72,14,cp.metal);m.cyl(x,y,-1.13,.24,.31,.12,14,cp.dark);m.cyl(x,y,-.57,.16,.20,.17,12,cp.bronze);}
  for(let i=0;i<4;i++){let a=i*Math.PI/2,x=1.33*Math.cos(a),y=1.33*Math.sin(a);m.box(x,y,.12,.28,.40,.58,cp.dark);m.sphere(x,y,.41,.13,cp.red);}
  // Identifiable rover deck: black solar/equipment panel cells, optics, nav mast and communications antenna.
  m.box(.1,0,1.40,1.60,1.35,.09,cp.dark);for(let i=0;i<4;i++)for(let j=0;j<3;j++)m.box(-.49+i*.38,-.42+j*.42,1.464,.30,.32,.015,i%2?RG(45,72,91):RG(57,94,110));
  m.rod([-.55,.27,1.35],[-.55,.27,2.20],.06,cp.metal);m.sphere(-.55,.27,2.24,.18,cp.white);m.sphere(-.61,.13,2.25,.09,cp.blue);m.rod([.75,.35,1.25],[1.28,.45,2.02],.045,cp.metal);m.cyl(1.28,.45,2.07,.33,.33,.035,16,cp.white);
  m.box(.05,-1.05,.57,1.14,.09,.34,cp.white);m.box(.05,-1.1,.59,.95,.02,.17,cp.blue);
  for(let i=0;i<8;i++){let t=i*Math.PI/4;m.rod([1.24*Math.cos(t),1.24*Math.sin(t),-.1],[1.24*Math.cos(t),1.24*Math.sin(t),.6],.025,cp.dark);}
  return m.upload();}
 function makeChute(){let m=new Mesh(),N=32,B=8;
  for(let j=0;j<B;j++){let a=j/B*Math.PI*.52,b=(j+1)/B*Math.PI*.52;for(let i=0;i<N;i++){let t=i*2*Math.PI/N,t2=(i+1)*2*Math.PI/N;const pt=(theta,phi)=>[5.4*Math.sin(theta)*Math.cos(phi),5.4*Math.sin(theta)*Math.sin(phi),8.3+5.4*Math.cos(theta)-5.4*Math.cos(Math.PI*.52)];const cl=(i%8<3)?RG(192,59,47):i%8<5?RG(237,214,190):RG(151,49,39);m.quad(pt(a,t),pt(b,t),pt(b,t2),pt(a,t2),cl);}}
  for(let i=0;i<12;i++){let t=i*Math.PI/6,p=[5.4*Math.sin(Math.PI*.52)*Math.cos(t),5.4*Math.sin(Math.PI*.52)*Math.sin(t),8.3];m.rod([0,0,1.4],p,.012,cp.ivory,5);}
  return m.upload();}
 function makePlumes(){let m=new Mesh();for(let i=0;i<6;i++){let a=i*Math.PI/3,x=1.02*Math.cos(a),y=1.02*Math.sin(a);let n=14;for(let k=0;k<4;k++){let z0=-1.30-k*1.4,z1=z0-1.4,r0=.16+.065*k,r1=.12+.20*k;for(let j=0;j<n;j++){let t=j*2*Math.PI/n,t2=(j+1)*2*Math.PI/n,col=k<2?RG(119,220,255,.21):RG(255,140,61,.095);m.quad([x+r0*Math.cos(t),y+r0*Math.sin(t),z0],[x+r0*Math.cos(t2),y+r0*Math.sin(t2),z0],[x+r1*Math.cos(t2),y+r1*Math.sin(t2),z1],[x+r1*Math.cos(t),y+r1*Math.sin(t),z1],col);}}}
  return m.upload();}
 function makePlasma(){let m=new Mesh();const n=44;for(let k=0;k<5;k++){let r0=2.30+k*.21,r1=r0+.20,z=.55+k*.18;for(let i=0;i<n;i++){let t=i*2*Math.PI/n,t2=(i+1)*2*Math.PI/n,p=(r,theta)=>[r*Math.cos(theta),r*Math.sin(theta),z-.24*Math.sin(theta*3+k)];m.quad(p(r0,t),p(r1,t),p(r1,t2),p(r0,t2),k%2?RG(255,105,36,.10):RG(255,188,82,.16));}}
  return m.upload();}
 function makeShadow(){let m=new Mesh();for(let ring=0;ring<9;ring++){const a=ring/9*4.8,b=(ring+1)/9*4.8;for(let i=0;i<32;i++){const t=i*Math.PI/16,t2=(i+1)*Math.PI/16,p=(r,theta)=>[r*Math.cos(theta),r*Math.sin(theta),0];m.quad(p(a,t),p(b,t),p(b,t2),p(a,t2),RG(28,15,12,.25*(1-ring/10)));}}return m.upload();}
 function makeDust(){let m=new Mesh();for(let i=0;i<90;i++){let t=rand(i*2+3)*Math.PI*2,r=5+rand(i*5+8)*34,x=r*Math.cos(t),y=r*Math.sin(t),s=.7+rand(i*7+12)*4,z=-.4+rand(i+4)*.8;let c=i%4===0?RG(198,125,76,.20):RG(233,165,105,.13);m.quad([x-s,y-s,z],[x+s,y-s,z],[x+s,y+s,z],[x-s,y+s,z],c);}return m.upload();}
 function rebuildTerrain(cfg){if(terrainMesh)gl.deleteBuffer(terrainMesh.buf);if(rocksMesh)gl.deleteBuffer(rocksMesh.buf);
  const res=quality==='ultra'?152:quality==='mobile'?76:114,size=950,rough=Math.max(.1,cfg.terrainRoughness||.65);let m=new Mesh();
  const point=(i,j)=>{let x=(i/res-.5)*size,y=(j/res-.5)*size;return[x,y,height(x,y,rough)];};
  const normal=(x,y)=>{let dx=(height(x+1.5,y,rough)-height(x-1.5,y,rough))/3,dy=(height(x,y+1.5,rough)-height(x,y-1.5,rough))/3,l=Math.hypot(-dx,-dy,1);return[-dx/l,-dy/l,1/l];};
  const earth=(x,y)=>{let dust=noise2(x*.028,y*.028),fine=noise2(x*.13,y*.13),bed=noise2(x*.003+17,y*.003+3),br=(dust-.5)*.35+(fine-.5)*.18+(bed-.5)*.2;return[.58+br,.278+br*.55,.152+br*.30,1]};
  for(let i=0;i<res;i++)for(let j=0;j<res;j++){const p=point(i,j),q=point(i+1,j),r=point(i+1,j+1),t=point(i,j+1),n1=normal(p[0],p[1]),n2=normal(q[0],q[1]),n3=normal(r[0],r[1]),n4=normal(t[0],t[1]),c1=earth(p[0],p[1]),c2=earth(q[0],q[1]),c3=earth(r[0],r[1]),c4=earth(t[0],t[1]);m.triSmooth(p,q,r,n1,n2,n3,c1,c2,c3);m.triSmooth(p,r,t,n1,n3,n4,c1,c3,c4);}terrainMesh=m.upload();
  let r=new Mesh();const count=quality==='mobile'?340:quality==='ultra'?950:650;
  for(let i=0;i<count;i++){let x,y;if(i<count*.58){let ang=rand(i*9+2)*Math.PI*2,rad=6+Math.pow(rand(i*5+6),.65)*95;x=rad*Math.cos(ang);y=rad*Math.sin(ang);}else{x=(rand(i*27+11)-.5)*870;y=(rand(i*44+9)-.5)*870;}
   let d=Math.hypot(x,y);if(d<5)continue;let scale=(.24+Math.pow(rand(i*7+18),3)*2.2)*(.7+.7*rough),z=height(x,y,rough),hue=rand(i*6+5);let c=RG(88+hue*74,53+hue*36,43+hue*24);
   const nv=7;let ring=[];for(let k=0;k<nv;k++){let a=k*2*Math.PI/nv,rad=scale*(.64+.55*rand(i*19+k*7+3));ring.push([x+Math.cos(a)*rad,y+Math.sin(a)*rad,z+(.03+.13*rand(i*35+k))*scale]);}
   let peak=[x+(rand(i+2)-.5)*scale*.42,y+(rand(i+6)-.5)*scale*.40,z+scale*(.2+.53*rand(i+20))];for(let k=0;k<nv;k++){let shade=.78+.4*rand(i*17+k*4+9);let rgb=c.map((v,j)=>j===3?v:Math.min(1,v*shade));r.tri(ring[k],ring[(k+1)%nv],peak,rgb);}
   for(let k=1;k<nv-1;k++)r.tri(ring[0],ring[k+1],ring[k],cp.dark);
  }rocksMesh=r.upload();
  terrainStamp=rough+'|'+quality;
 }
 craftEntry=makeEntry();craftLand=makeDescent();canopy=makeChute();plumes=makePlumes();plasma=makePlasma();dustMesh=makeDust();shadowMesh=makeShadow();
 function persp(fov,aspect,near,far){const f=1/Math.tan(fov/2),q=1/(near-far);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*q,-1,0,0,(2*far*near)*q,0]);}
 function look(eye,target,up){let f=target.map((v,i)=>v-eye[i]),fm=Math.hypot(...f)||1;f=f.map(v=>v/fm);let s=[f[1]*up[2]-f[2]*up[1],f[2]*up[0]-f[0]*up[2],f[0]*up[1]-f[1]*up[0]],sm=Math.hypot(...s)||1;s=s.map(v=>v/sm);let v=[s[1]*f[2]-s[2]*f[1],s[2]*f[0]-s[0]*f[2],s[0]*f[1]-s[1]*f[0]];return new Float32Array([s[0],v[0],-f[0],0,s[1],v[1],-f[1],0,s[2],v[2],-f[2],0,-s.reduce((t,x,i)=>t+x*eye[i],0),-v.reduce((t,x,i)=>t+x*eye[i],0),f.reduce((t,x,i)=>t+x*eye[i],0),1]);}
 function mul(A,B){let C=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)C[c*4+r]+=A[k*4+r]*B[c*4+k];return C;}
 function bindMesh(mesh){gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buf);gl.enableVertexAttribArray(a.p);gl.enableVertexAttribArray(a.n);gl.enableVertexAttribArray(a.c);gl.vertexAttribPointer(a.p,3,gl.FLOAT,false,40,0);gl.vertexAttribPointer(a.n,3,gl.FLOAT,false,40,12);gl.vertexAttribPointer(a.c,4,gl.FLOAT,false,40,24);}
 function draw(mesh,q=[0,0,0,1],offset=[0,0,0],scale=[1,1,1],glow=0,surface=0){if(!mesh)return;bindMesh(mesh);gl.uniform4f(u.q,...q);gl.uniform3f(u.o,...offset);gl.uniform3f(u.s,...scale);gl.uniform1f(u.glow,glow);gl.uniform1f(u.surface,surface);gl.drawArrays(gl.TRIANGLES,0,mesh.count);drawCount++;}
 let lastMs=0;
 function render(s,cfg,cam,time,view){if(gl.isContextLost())return;
  const rect=el.getBoundingClientRect(),qw=Math.max(2,rect.width),qh=Math.max(2,rect.height);dpr=Math.min(window.devicePixelRatio||1,quality==='ultra'?1.8:quality==='mobile'?.85:1.25);let W=Math.round(qw*dpr),H=Math.round(qh*dpr);if(el.width!==W||el.height!==H){el.width=W;el.height=H;gl.viewport(0,0,W,H);}
  if(terrainStamp!==(Math.max(.1,cfg.terrainRoughness||.65)+'|'+quality))rebuildTerrain(cfg);
  const alt=Math.max(0,s.agl||0),isEntry=!!s.shield,isChute=!!s.chute,thr=clamp(s.throttle||0,0,1),heat=clamp((s.heatFlux||0)/1.3e6,0,1.5);const ground=alt<5000;
  gl.clearColor(.1,.1,.15,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.useProgram(skyprog);gl.bindBuffer(gl.ARRAY_BUFFER,skyquad);let skyAttr=gl.getAttribLocation(skyprog,'aPos');gl.enableVertexAttribArray(skyAttr);gl.vertexAttribPointer(skyAttr,2,gl.FLOAT,false,0,0);gl.uniform1f(su.alt,alt);gl.uniform1f(su.dust,cfg.dust||0);gl.uniform1f(su.time,time);gl.uniform1f(su.day,1);gl.drawArrays(gl.TRIANGLES,0,6);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.useProgram(prog);let az=cam.az,elv=cam.el,zoom=cam.zoom;
  if(view==='chase'){az=Math.atan2(s.vy||0,s.vx||1)+2.2;elv=.17;}if(view==='surface'){az=cam.az;elv=.01;zoom=zoom*.87;}
  let dist=(isEntry?18.6:16.8)/zoom*(qw<500?.76:1);if(isChute)dist=Math.max(dist,(qw<500?28.5:33)/zoom);const elevation=elv;let target=[0,0,isChute?4.0:0],eye=[dist*Math.cos(elevation)*Math.cos(az),dist*Math.cos(elevation)*Math.sin(az),dist*Math.sin(elevation)+target[2]],up=[0,0,1];if(view==='surface'){eye[2]=-1.05;target[2]=.4;}
  const VP=mul(persp((quality==='mobile'?52:47)*Math.PI/180,qw/qh,.16,2400),look(eye,target,up));gl.uniformMatrix4fv(u.VP,false,VP);gl.uniform3f(u.eye,...eye);gl.uniform3f(u.sun,.42,-.25,.86);gl.uniform1f(u.time,time);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,soilTex);gl.uniform1i(u.soil,0);
  // Atmosphere fog intensifies at lower altitude. Terrain plane is positioned under actual lander.
  let sceneAlt=alt<75?alt:75+Math.log1p(alt-75)*31;
  gl.uniform1f(u.fog,alt>8000?.012:(.004+.010*(cfg.dust||0)));gl.disable(gl.BLEND);
  if(alt<55000){gl.depthMask(true);draw(terrainMesh,[0,0,0,1],[0,0,-sceneAlt-2.30], [1,1,1],0,1);draw(rocksMesh,[0,0,0,1],[0,0,-sceneAlt-2.30],[1,1,1],0,1);}
  if(alt<130){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);draw(shadowMesh,[0,0,0,1],[0,0,-sceneAlt-2.15],[1,1,1]);gl.depthMask(true);gl.disable(gl.BLEND);}
  // The lander model is transformed by the same quaternion as the 6-DOF numerical state.
  const q=s.qRot||[1,0,0,0],bodyQ=[q[1],q[2],q[3],q[0]];
  draw(isEntry?craftEntry:craftLand,bodyQ);
  if(isChute){const inflate=clamp(s.chuteFill||.94,.15,1);draw(canopy,bodyQ,[0,0,0],[inflate,inflate,.7+.3*inflate]);}
  if(effects&&s.engine&&thr>.035&&!isEntry){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);let jitter=1+.09*Math.sin(time*24);draw(plumes,bodyQ,[0,0,0],[1,1,Math.max(.2,thr*1.4)*jitter],.8);gl.depthMask(true);gl.disable(gl.BLEND);}
  if(effects&&isEntry&&heat>.11){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);draw(plasma,bodyQ,[0,0,0],[1+heat*.14,1+heat*.14,1+heat*.09],heat);gl.depthMask(true);gl.disable(gl.BLEND);}
  if(effects&&alt<90&&s.engine&&thr>.07){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);let opacity=Math.max(.1,(1-alt/90))*thr;draw(dustMesh,[0,0,0,1],[0,0,-Math.max(alt,1)-1.9],[.65+opacity*.65,.65+opacity*.65,1],0);gl.depthMask(true);gl.disable(gl.BLEND);}
 }
 return{render,setQuality(v){quality=v==='ultra'||v==='mobile'?v:'balanced';terrainStamp='';},setEffects(v){effects=!!v;},getQuality(){return quality;},isAvailable:true};
}

const cine=makeCinematicRenderer($('scene3d'));let lastGLFrame=0;
const chart=$('chart'),cctx=chart.getContext('2d');
const map=$('groundMap'),mctx=map.getContext('2d');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
const signed=(n,d=0)=>`${n<0?'−':n>0?'+':''}${fmt(Math.abs(n),d)}`;
const ftime=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}.${Math.floor((t%1)*10)}`;
const defaultConfig={
 vehicleName:'Robotic lander',dryMass:900,fuelMass:430,shieldMass:450,backshellMass:220,chuteMass:35,diameter:4.5,entryCd:1.65,liftDrag:0.12,chuteArea:210,chuteCd:0.75,thrustKN:30,minThrottle:0.12,isp:225,maxFlux:1.7,chuteMaxMach:2.1,chuteMaxQ:1500,engineTiltMax:30,
 pressure:610,scaleHeight:10800,temperature:210,densityMultiplier:1,wind:8,windShear:15,gust:4,dust:0.26,terrainElevation:0,terrainRoughness:0.65,gravity:3.711,
 initialAltitude:125000,initialVx:5500,initialVz:-650,initialRange:720000,targetX:0,deployAt:14000,shieldAt:8000,separateAt:2200,legsAt:900,engineAt:1800,tdVertical:3.0,tdHorizontal:2.5,targetRadius:5000,
 pdAggression:1,aimWeight:1,desiredMargin:70,autoStage:true,controllerHz:5,seed:27,
 engineCount:6,engineEfficiency:1,throttleResponse:0.7,ignitionDelay:0.4,chuteInflateTime:4,chuteEfficiency:1,shieldHeatCapacity:300,structuralGMax:25,entryQMax:28000,coastFuelLeak:0,
 atmWave:0,atmWaveLength:18000,temperatureLapse:0.00036,windOscillation:1,navAltNoise:0,navVelNoise:0,navPosNoise:0,navAltBias:0,navSmoothing:1,navHz:5,
 hazardAvoid:false,hazardLevel:0,landingSlopeMax:14,hazardScanAltitude:2600,failureMode:'none',failureTime:260,
  initialCrossrange:0,initialVy:0,targetY:0,initialRollOffset:0,initialPitchOffset:0,initialYawOffset:0,windNorth:0,windNorthShear:0,crosswindGust:0,
  inertiaX:2200,inertiaY:2100,inertiaZ:1400,cpOffset:0.035,chuteLever:0.08,engineArm:1.3,rcsTorque:5500,rcsFuelRate:0.025,
  attitudeKp:1.5,attitudeKd:2.35,rateMax:35,gimbalMax:6,gimbalLag:0.18,aeroDamping:0.085,entryTrimAoA:12,entryBankAzimuth:0,
  touchdownTiltMax:12,touchdownRateMax:12,marsLatitude:18,marsRotation:0,
  navGyroNoise:0,navGyroBias:0,navAttNoise:0,
  guidance:'adaptive'
};
const vehicleProfiles={
 rover:{vehicleName:'Robotic lander',dryMass:900,fuelMass:430,shieldMass:450,backshellMass:220,chuteMass:35,diameter:4.5,entryCd:1.65,liftDrag:0.12,chuteArea:210,chuteCd:.75,thrustKN:30,isp:225},
 micro:{vehicleName:'Compact scientific probe',dryMass:420,fuelMass:230,shieldMass:260,backshellMass:145,chuteMass:20,diameter:3.3,entryCd:1.7,liftDrag:.08,chuteArea:160,chuteCd:.78,thrustKN:17,isp:230},
 cargo:{vehicleName:'Heavy cargo lander',dryMass:1850,fuelMass:850,shieldMass:680,backshellMass:300,chuteMass:60,diameter:5.1,entryCd:1.6,liftDrag:.12,chuteArea:310,chuteCd:.85,thrustKN:64,isp:240},
 lifting:{vehicleName:'Lifting-body experiment',dryMass:1220,fuelMass:580,shieldMass:560,backshellMass:180,chuteMass:30,diameter:5.7,entryCd:1.22,liftDrag:.48,chuteArea:225,chuteCd:.78,thrustKN:43,isp:245}
};
const scenarios={
 nominal:{name:'Jezero-class landing',desc:'Robotic lander · standard Mars EDL',values:{}},
 thin:{name:'Thin atmosphere',desc:'Low ambient density · reduced aero-braking',values:{pressure:370,densityMultiplier:0.85,wind:12,deployAt:12000}},
 dust:{name:'Regional dust storm',desc:'Opacity, winds, and gusts increased',values:{dust:0.87,wind:42,windShear:48,gust:29,densityMultiplier:1.08}},
 heavy:{name:'Heavy payload',desc:'Higher ballistic coefficient · high thrust',values:{vehicleName:'Heavy cargo lander',dryMass:1850,fuelMass:850,shieldMass:680,backshellMass:300,chuteMass:60,diameter:5.1,chuteArea:310,thrustKN:64,initialRange:760000,initialAltitude:125000}},
 precision:{name:'Precision landing',desc:'Tight ellipse · landing at constrained site',values:{targetRadius:450,tdVertical:2,tdHorizontal:1.5,wind:16,windShear:22,aimWeight:1.7}},
 highlands:{name:'Southern highlands',desc:'Elevated, thin atmosphere landing',values:{terrainElevation:4200,pressure:380,densityMultiplier:.95,terrainRoughness:1.2,hazardLevel:.5}},
 polar:{name:'Polar research station',desc:'Cold atmosphere, strong shear and highland terrain',values:{temperature:162,wind:-22,windShear:40,gust:17,terrainElevation:1200,atmWave:.15}},
 engineout:{name:'Engine-out challenge',desc:'Triggered descent-engine failure',values:{failureMode:'engine',failureTime:260,thrustKN:40,fuelMass:520,terrainRoughness:.7}},
 hazard:{name:'Boulder-field exploration',desc:'Rugged target with onboard hazard avoidance',values:{terrainRoughness:1.7,hazardLevel:.7,hazardAvoid:true,landingSlopeMax:8,targetRadius:2000}}
};
let cfg={...defaultConfig};let draft={...cfg};let selectedScenario='nominal',currentTab='vehicle',currentView='orbit3d',selectedProfile='rover';
let state=null,running=false,ended=false,lastFrame=0,accum=0,lastUi=0,lastChart=0,lastSample=-1,samples=[],events=[],customFn=null,customRuntimeError=false,phaseReached=new Set(['entry']);
let commands={throttle:0,pitchDeg:0,yawDeg:0,bank:0},manual={throttle:0,pitchDeg:0,yawDeg:0,bank:0};
let particles=[],stars=[],terrainSeed=27,flightDuration=0;
let batchMode=false,batchBusy=false,batchRecords=[],batchCanvas=null,replayActive=false,replayIndex=0,replayRecords=[],suspendToasts=false;
const extrasSelect={failureMode:[['none','No scheduled failure'],['engine','Engine-out (35% thrust lost)'],['chute','Parachute canopy tear'],['radar','Radar dropout for 20 s'],['leak','Propellant leak'],['wind','Wind-shift anomaly'],['rcs','RCS thruster outage'],['gimbal','Engine gimbal jam']]};
const bodyPresets={vehicle:[
 ['vehicleName','Vehicle name','text','Customizable label'],['dryMass','Dry lander mass','kg',100,20000,10],['fuelMass','Initial propellant','kg',0,16000,10],['shieldMass','Heat-shield mass','kg',0,8000,10],['backshellMass','Backshell mass','kg',0,8000,10],['chuteMass','Parachute system mass','kg',0,1000,5],
 ['diameter','Heat-shield diameter','m',1,15,.1],['entryCd','Entry drag coefficient','',.2,3.5,.05],['liftDrag','Lift-to-drag ratio','',0,1,.01],['chuteArea','Parachute reference area','m²',5,2000,5],['chuteCd','Parachute drag coefficient','',.2,2,.05],['thrustKN','Max engine thrust','kN',1,1000,1],['minThrottle','Min stable throttle','fraction',0,.9,.01],['isp','Engine specific impulse','s',100,450,5],['maxFlux','Shield heat-flux limit','MW/m²',.1,10,.1],['chuteMaxMach','Max chute Mach','',.6,4,.1],['chuteMaxQ','Max chute dynamic pressure','Pa',50,5000,50],['engineTiltMax','Max engine tilt','deg',0,60,1]
 ],atmos:[
 ['windNorth','Northward wind','m/s',-150,150,1],['windNorthShear','Northward wind shear','m/s',-150,150,1],['crosswindGust','Northward gust amplitude','m/s',0,100,1],['pressure','Surface pressure','Pa',100,3000,10],['scaleHeight','Density scale height','m',3000,20000,100],['temperature','Reference temperature','K',140,330,1],['densityMultiplier','Density factor','×',.2,3,.05],['wind','Surface horizontal wind','m/s',-150,150,1],['windShear','Upper-level wind shear','m/s',-150,150,1],['gust','Gust amplitude','m/s',0,100,1],['dust','Dust opacity','0–1',0,1,.01],['atmWave','Atmospheric density wave amplitude','0–0.7',0,.7,.05],['atmWaveLength','Density wave vertical wavelength','m',1000,80000,500],['temperatureLapse','Temperature lapse parameter','K/m',0,.003,.0001],['windOscillation','Gust variation rate','×',.05,6,.05],['terrainElevation','Landing-site elevation','m',-8000,10000,100],['terrainRoughness','Terrain relief','0–2',0,2,.05],['gravity','Mars gravity','m/s²',2,6,.001],['seed','Terrain & turbulence seed','integer',1,9999,1]
 ],mission:[
 ['initialCrossrange','Initial north/crossrange position','m',-200000,200000,500],['initialVy','Initial north velocity','m/s',-2500,2500,10],['targetY','Target north coordinate','m',-200000,200000,100],['initialAltitude','Initial altitude ASL','m',20000,300000,1000],['initialVx','Entry downrange velocity','m/s',0,8500,50],['initialVz','Entry vertical velocity','m/s',-2500,0,25],['initialRange','Initial distance behind target','m',10000,2000000,10000],['targetX','Landing target offset','m',-250000,250000,1000],
 ['deployAt','Chute deployment ceiling AGL','m',2000,35000,250],['shieldAt','Heat-shield release AGL','m',400,15000,250],['separateAt','Backshell separation AGL','m',200,6000,100],['legsAt','Leg deployment AGL','m',20,3500,20],['engineAt','Powered-descent target AGL','m',100,6000,50],['tdVertical','Safe vertical touchdown speed','m/s',.3,15,.1],['tdHorizontal','Safe horizontal touchdown speed','m/s',.3,15,.1],['targetRadius','Target-zone radius','m',100,200000,100]
 ],guidance:[
 ['pdAggression','Autopilot response factor','×',.3,3,.1],['aimWeight','Downrange target gain','×',0,3,.1],['desiredMargin','Height safety margin','m',10,800,10],['controllerHz','Controller update frequency','Hz',1,40,1]
 ],systems:[
 ['engineCount','Engine count','integer',1,12,1],['engineEfficiency','Nominal thrust efficiency','×',.2,1.2,.01],['throttleResponse','Throttle response time constant','s',0,8,.1],['ignitionDelay','Ignition delay after separation','s',0,20,.1],['chuteInflateTime','Chute inflation time','s',.2,25,.1],['chuteEfficiency','Chute design efficiency','×',.2,1.3,.05],['shieldHeatCapacity','TPS integrated heat capacity','MJ/m²',10,2000,10],['structuralGMax','Maximum allowable deceleration','Earth g',3,45,1],['entryQMax','Maximum entry dynamic pressure','Pa',3000,180000,500],['coastFuelLeak','Continuous fuel leakage','kg/s',0,10,.05],['failureTime','Pre-planned failure time','s',0,1800,10]
 ],nav:[
 ['navGyroNoise','Gyroscope rate noise (1σ)','deg/s',0,15,.05],['navGyroBias','Gyroscope bias','deg/s',-5,5,.05],['navAttNoise','Attitude measurement noise (1σ)','deg',0,12,.05],['navAltNoise','Radar altitude noise (1σ)','m',0,500,1],['navVelNoise','Velocity noise (1σ)','m/s',0,50,.1],['navPosNoise','Horizontal position noise (1σ)','m',0,10000,10],['navAltBias','Systematic radar altitude bias','m',-500,500,1],['navSmoothing','Sensor smoothing factor','0–1',.05,1,.05],['navHz','Navigation update rate','Hz',1,40,1]
 ],dynamics:[
 ['inertiaX','Ixx about body X','kg·m²',50,300000,50],['inertiaY','Iyy about body Y','kg·m²',50,300000,50],['inertiaZ','Izz about thrust axis','kg·m²',50,300000,50],
 ['cpOffset','Aero CP forward of CG','m',-.5,1,.005],['chuteLever','Chute force arm','m',-.5,1,.01],['engineArm','Engine to CG lever arm','m',.05,10,.05],['rcsTorque','RCS peak torque per axis','N·m',0,100000,100],['rcsFuelRate','RCS propellant at full torque','kg/s',0,2,.005],
 ['attitudeKp','Attitude controller Kp','1/s²',.1,12,.1],['attitudeKd','Body-rate damping Kd','1/s',.1,16,.1],['rateMax','Max commanded body rate','deg/s',2,180,1],['gimbalMax','Max gimbal rotation','deg',0,20,.5],['gimbalLag','Gimbal response time constant','s',.01,4,.01],['aeroDamping','Aero pitch/roll/yaw damping','×',0,2,.01],
 ['entryTrimAoA','Maximum entry trim angle of attack','deg',0,30,1],['entryBankAzimuth','Entry lift crosswind azimuth','deg',-180,180,5],
 ['initialRollOffset','Initial body-roll error','deg',-60,60,1],['initialPitchOffset','Initial body-pitch error','deg',-60,60,1],['initialYawOffset','Initial body-yaw error','deg',-60,60,1],
 ['touchdownTiltMax','Max touchdown lander tilt','deg',1,80,1],['touchdownRateMax','Max touchdown angular rate','deg/s',.5,90,.5],['marsLatitude','Mars latitude for rotation','deg',-90,90,1],['marsRotation','Mars rotation coupling (0/1)','0 or 1',0,1,1]
 ],hazards:[
 ['hazardLevel','Boulder / hazard severity','0–1',0,1,.05],['landingSlopeMax','Maximum safe landing slope','deg',1,35,1],['hazardScanAltitude','Hazard scan start altitude','m',100,10000,100]
 ]};
const helpText={inertiaX:'Body diagonal inertia about X, approximated as stage-mass-scaled during EDL.',inertiaY:'Body diagonal inertia about Y.',inertiaZ:'Body inertia about +Z thrust/spin axis.',cpOffset:'Aerodynamic CP position along +Z body axis relative to CG; positive gives restoring moment in this model.',rcsTorque:'Peak control torque in each body axis, from modeled reaction-control thrusters.',aeroDamping:'Empirical aerodynamic angular-rate damping; not a CFD derivative.',entryTrimAoA:'Maximum commanded body alignment offset from anti-relative-wind; lift depends on actual AoA.',touchdownTiltMax:'Actual thrust-axis tilt from local vertical must be below this to land safely.',touchdownRateMax:'Norm of actual body rates must remain under this.',initialPitchOffset:'Rotational pointing error applied to the initial quaternion.',marsRotation:'1 enables local ENU Coriolis coupling (constant-latitude approximation).',dryMass:'Landing dry mass, excluding all jettisonable elements and fuel.',fuelMass:'Finite fuel supply; engines consume propellant according to Isp.',entryCd:'Blunt-body aerodynamic drag during atmospheric entry.',liftDrag:'A simplified effective aerodynamic lift-to-drag magnitude.',thrustKN:'Combined engine maximum thrust. Throttle changes fuel consumption.',maxFlux:'Approximate heat-shield safety threshold (not an ablation model).',pressure:'Reference Mars surface pressure (typically near 610 Pa).',scaleHeight:'Exponential atmosphere: density decreases with altitude.',temperature:'Ideal-gas reference; sound speed varies with altitude.',wind:'Positive wind follows entry downrange direction.',gust:'Time/position-dependent pseudo-gust disturbances.',dust:'Visual dust opacity; high dust also increases environmental risk.',terrainElevation:'Local landing datum. Altitude above ground is altitude ASL minus this.',gravity:'Uniform local gravity; not a full planet gravity field.',initialRange:'Initial x = target offset minus this range.',deployAt:'Auto-stage chute only below this altitude AND within Mach/q limits.',separateAt:'Backshell separation threshold; initiates powered descent.',engineAt:'Minimum targeted engine ignition altitude. Controller may command thrust after separation.',targetRadius:'Horizontal landing footprint allowed for full target score.',pdAggression:'Gain scaling for velocity feedback and targeting.',aimWeight:'Horizontal tracking emphasis; zero minimizes target seeking.',desiredMargin:'Reserve altitude for braking and touchdown transitions.',chuteInflateTime:'Canopy drag ramps up during inflation; slow inflation can drastically reduce deceleration.',engineEfficiency:'Scaling of commanded maximum thrust in the propulsion model.',throttleResponse:'A first-order actuator lag; 0 is instantaneous.',ignitionDelay:'Time from backshell separation until engines produce thrust.',shieldHeatCapacity:'Integrated heat flux budget; simple linear proxy for TPS integrity.',entryQMax:'Vehicle-level maximum dynamic pressure threshold.',navSmoothing:'Proportion of the newest sensor sample used in estimated navigation.',hazardLevel:'Procedural hazards cause landing failure if sufficiently severe at touchdown.'};
const doc={predictive:'Stopping-height prediction with adaptive throttle management and vertical safety margin.',hazard:'Precision descent plus automatic hazard-aware landing-site selection.',adaptive:'Closed-loop throttle, vertical-velocity scheduling, and downrange correction.',conservative:'Earlier braking and slower commanded descent for a wider margin.',fuel:'Late-braking guidance that trades fuel margin against touchdown risk.',manual:'You set throttle and engine tilt, using touch sliders or keyboard.',custom:'Your JavaScript controller receives read-only flight-state and config copies.'};
const samplesOfCode={
 default:`// Example: powered descent with velocity-profile feedforward.
// User controller runs at the selected frequency; units are SI.
// Return { throttle: 0..1, pitchDeg, yawDeg, bank: -1..1 }.
// Optional actions: deployChute, jettisonShield,
//                   separateBackshell, deployLegs.
// Automatic staging can handle the sequence independently.

const h = Math.max(0, s.agl);
const desiredVz = -Math.max(1.15, Math.min(55, Math.sqrt(8.6*Math.max(0,h-8))));
const feedforward = s.vz < 0 ? Math.min(10, -s.vz*Math.sqrt(4.3)/Math.max(3,Math.sqrt(Math.max(0,h-8)))) : 0;
const aZ = (desiredVz - s.vz)/4.5 + feedforward;
const blend = Math.min(1, h/1100);
const posErr = Math.max(-12000,Math.min(12000,s.x-s.targetX));
const gain = 0.65*(1-blend) + 0.11*blend;
const aX = Math.max(-s.aMax*0.55,Math.min(s.aMax*0.55,-gain*s.vx-0.000075*posErr*blend));
const aY = Math.max(-s.aMax*0.35,Math.min(s.aMax*0.35,-gain*s.vy-0.000075*(s.y-s.targetY)*blend));
const pitchDeg = Math.atan2(aX, Math.max(1,s.g+aZ))*180/Math.PI;
let throttle = (s.g + aZ) / Math.max(0.1,s.aMax*Math.cos(pitchDeg*Math.PI/180));
if (h < 35) throttle = (s.g + Math.max(-5,Math.min(16,(-0.85-s.vz)*1.15))) / Math.max(0.1,s.aMax*Math.cos(pitchDeg*Math.PI/180));
return { throttle, pitchDeg, yawDeg:Math.atan2(aY,Math.max(1,s.g+aZ))*180/Math.PI, bank: 0.3 };`,
 gentle:`// High-safety early-braking example\nconst desired = -Math.min(32,Math.sqrt(Math.max(0,s.agl)*6)+1);\nconst az=(desired-s.vz)/3;\nconst ax=-s.vx*.12;\nconst pitchDeg=Math.atan2(ax,Math.max(1,s.g+az))*180/Math.PI;\nreturn {throttle:(s.g+az)/Math.max(.1,s.aMax*Math.cos(pitchDeg*Math.PI/180)),pitchDeg,bank:0.25};`,
 experimental:`// Energy / suicide-burn example (may fail if poorly tuned)\nconst h=Math.max(1,s.agl-12);\nconst falling=Math.max(0,-s.vz);\nconst braking=(falling*falling)/(2*h);\nreturn {throttle:(s.g+braking)/Math.max(1,s.aMax),pitchDeg:-Math.min(25,s.vx*.5),bank:0};`
};
let codeDraft=samplesOfCode.default;
function seeded(n){let v=Math.sin(n*127.1+terrainSeed*76.2)*43758.5453;return v-Math.floor(v)}
function noise(x){let n=Math.floor(x),t=x-n;t=t*t*(3-2*t);return lerp(seeded(n),seeded(n+1),t)}
function terrainAt(x){let r=cfg.terrainRoughness;return cfg.terrainElevation+r*(52*Math.sin(x/18500+1.8)+21*Math.sin(x/5600)+9*Math.sin(x/1150)+25*(noise(x/3100)-.5));}
function groundSlope(x){return Math.atan(Math.abs(terrainAt(x+12)-terrainAt(x-12))/24)*180/Math.PI;}
function terrainHazard(x){const a=clamp(.55*noise(x/55+73)+.45*noise(x/125+183),0,1);return cfg.hazardLevel*clamp((a-.44)*2.15,0,1);}
function plannedLandingY(s){if(!cfg.hazardAvoid&&cfg.guidance!=='hazard')return cfg.targetY;return s.navTargetY==null?cfg.targetY:s.navTargetY;}
function plannedLandingX(s){if(!cfg.hazardAvoid&&!(['hazard'].includes(cfg.guidance)))return cfg.targetX;return s.navTargetX==null?cfg.targetX:s.navTargetX;}
function pickSafeLanding(s){const cx=cfg.targetX,cy=cfg.targetY,reach=Math.max(250,Math.min(cfg.targetRadius,2200)),N=5;let bx=cx,by=cy,score=Infinity;
 for(let i=-N;i<=N;i++)for(let j=-N;j<=N;j++){const x=cx+i*reach/N,y=cy+j*reach/N,sl=surfaceSlope(x,y),haz=surfaceHazard(x,y),distance=Math.hypot(x-cx,y-cy)/reach;
 const penalty=4.5*(sl/Math.max(1,cfg.landingSlopeMax))**2+10*haz+1.4*distance;if(penalty<score){score=penalty;bx=x;by=y;}}
 s.navTargetX=bx;s.navTargetY=by;addEvent('2D terrain scan: ΔX '+signed(bx-cx)+' m, ΔY '+signed(by-cy)+' m · slope '+fmt(surfaceSlope(bx,by),1)+'°','good');}
function rand01(x){const v=Math.sin(x*12.9898+cfg.seed*91.377)*43758.5453;return v-Math.floor(v)}
function sensorNoise(t,channel){const idx=Math.floor(t*cfg.navHz+1e-5);return (rand01(idx*127.13+channel*88.71)+rand01(idx*277.91+channel*18.37)+rand01(idx*12.773+channel*39.13)-1.5)*2;}
function sensedState(s){if(cfg.guidance==='manual')return s;
 if(!s.navEstimate||s.t-(s.navStamp||-999)>=(1/cfg.navHz)-1e-8){
  if(!(s.blackoutUntil>s.t)){
   const obs={agl:s.agl+cfg.navAltBias+cfg.navAltNoise*sensorNoise(s.t,1),z:s.z+cfg.navAltBias+cfg.navAltNoise*sensorNoise(s.t,1),x:s.x+cfg.navPosNoise*sensorNoise(s.t,3),y:s.y+cfg.navPosNoise*sensorNoise(s.t,6),vx:s.vx+cfg.navVelNoise*sensorNoise(s.t,4),vy:s.vy+cfg.navVelNoise*sensorNoise(s.t,7),vz:s.vz+cfg.navVelNoise*sensorNoise(s.t,5)};
   const old=s.navEstimate,alpha=cfg.navSmoothing;s.navEstimate=old?Object.fromEntries(Object.keys(obs).map(k=>[k,lerp(old[k],obs[k],alpha)])):obs;s.navStamp=s.t;
  }
 }
 return s.navEstimate?{...s,...s.navEstimate,navTargetX:s.navTargetX,navTargetY:s.navTargetY}:s;
}
function injectFailure(mode,auto=false){if(!state||ended||!mode||mode==='none')return false;let s=state;
 if(mode==='engine'){let count=Math.max(1,Math.round(cfg.engineCount*.35));s.failedEngines=clamp((s.failedEngines||0)+count,0,cfg.engineCount);s.engineHealth=1-s.failedEngines/cfg.engineCount;addEvent('ANOMALY · '+s.failedEngines+' of '+cfg.engineCount+' descent engines lost · available thrust '+fmt(s.engineHealth*100)+'%','bad');}
 if(mode==='chute'){s.chuteHealth=clamp(s.chuteHealth*.35,.05,1);addEvent('ANOMALY · Parachute tear, canopy drag lost','bad');}
 if(mode==='radar'){s.blackoutUntil=Math.max(s.blackoutUntil||0,s.t+20);addEvent('ANOMALY · Radar navigation blackout (20 seconds)','bad');}
 if(mode==='leak'){s.leakRate=(s.leakRate||0)+1.8;addEvent('ANOMALY · Fuel-system leak +1.8 kg/s','bad');}
 if(mode==='wind'){s.windShift=(s.windShift||0)+85;addEvent('ANOMALY · Abrupt downrange wind shift +85 m/s','bad');}
 if(mode==='rcs'){s.rcsHealth=0;addEvent('ANOMALY · RCS attitude-control torque lost','bad');}if(mode==='gimbal'){s.gimbalJammed=true;addEvent('ANOMALY · Engine gimbal frozen at current angle','bad');}
 if(!auto)toast('Injected anomaly: '+mode);return true;}
function atmosphere(z,time=0){let h=Math.max(-8000,z);const temp=clamp(cfg.temperature-cfg.temperatureLapse*h,125,350);
 const wave=1+cfg.atmWave*(.6*Math.sin(h/Math.max(100,cfg.atmWaveLength)*6.283+terrainSeed*.07)+.4*Math.sin(time*.018+terrainSeed*.2));
 const pressure=Math.max(0,cfg.pressure*Math.exp(-h/cfg.scaleHeight)*wave),rho=Math.max(0,pressure/(188.92*temp)*cfg.densityMultiplier);
 const wind=cfg.wind+(state?.windShift||0)+cfg.windShear*(1-Math.exp(-Math.max(0,h)/16000))+cfg.gust*(Math.sin(time*.13*cfg.windOscillation+terrainSeed*1.1)+.37*Math.sin(time*.63*cfg.windOscillation+.005*h));
 const northWind=cfg.windNorth+cfg.windNorthShear*(1-Math.exp(-Math.max(0,h)/18000))+cfg.crosswindGust*(Math.sin(time*.17*cfg.windOscillation+terrainSeed*.72)+.38*Math.sin(time*.49+z*.002));const sound=Math.sqrt(1.29*188.92*temp);return {rho,wind,northWind,sound,temp,pressure};}
function init(forBatch=false){
 cfg={...draft};terrainSeed=cfg.seed;state={t:0,x:cfg.targetX-cfg.initialRange,y:cfg.initialCrossrange,z:cfg.initialAltitude,vx:cfg.initialVx,vy:cfg.initialVy,vz:cfg.initialVz,qRot:[1,0,0,0],omega:[0,0,0],gimbal:[0,0],rcsUsed:0,pointingError:0,tilt:0,angularRate:0,attitudeTorque:[0,0,0],fuel:cfg.fuelMass,chute:false,shield:true,backshell:true,legs:false,engine:false,stage:'entry',heatDose:0,peakHeat:0,peakQ:0,peakG:0,peakMach:0,impact:null,throttle:0,pitchDeg:0,bank:0,pointing:0,lastCtrl:-999,lastSample:-999,engineHealth:1,rcsHealth:1,gimbalJammed:false,chuteHealth:1,chuteFill:0,chuteDeployedAt:null,engineCommand:0,engineActual:0,engineReadyAt:Infinity,tpsHealth:1,navEstimate:null,navStamp:-999,navTargetX:null,navTargetY:null,hazardScanned:false,blackoutUntil:0,windShift:0,leakRate:0,failureTriggered:false,consecOverheat:0,consecChuteFail:0,reason:'',distAtLastSample:0,ground:0,agl:0};
 let s=state;s.ground=surfaceAt(s.x,s.y);s.agl=s.z-s.ground;const vAnti=norm3([-s.vx,-s.vy,-s.vz]);s.qRot=quatMul(qFromBasis(vAnti,[1,0,0]),qFromRotVec([cfg.initialRollOffset,cfg.initialPitchOffset,cfg.initialYawOffset].map(d=>d*Math.PI/180)));s.tilt=Math.acos(clamp(quatRotate(s.qRot,[0,0,1])[2],-1,1))*180/Math.PI;events=[];samples=[];particles=[];phaseReached=new Set(['entry']);running=false;ended=false;accum=0;lastFrame=0;lastUi=0;lastChart=0;lastSample=-1;customRuntimeError=false;commands={throttle:0,pitchDeg:0,yawDeg:0,bank:0};manual={throttle:0,pitchDeg:0,yawDeg:0,bank:0};
 if(forBatch){return;}
 replayActive=false;replayIndex=0;replayRecords=[];updateReplayControls();
 for(let id of ['manualThrottle','manualPitch','manualYaw','manualBank'])$(id).value=0;
 updateManual();$('eventLog').innerHTML='';addEvent('Atmospheric interface armed · '+scenarios[selectedScenario].name,'info');addEvent('Press Begin EDL to enter Mars atmosphere.','info');
 $('playBtn').textContent='▶ Begin EDL';$('outcomeTag').textContent='AWAITING ENTRY';$('scoreCard').className='scorecard';$('scoreCard').innerHTML='<strong>—</strong><b>MISSION IN PROGRESS</b><p>Safe touchdown, fuel margin, heat loading, and landing accuracy determine your score.</p>';
 ['assessG','assessVz','assessVx','assessError'].forEach(id=>$(id).textContent='—');
 sample(true);updateUI();renderScene(0);renderChart();renderMap();
}
function addEvent(message,type='info'){if(batchMode)return;const evt={t:state?state.t:0,message,type};events.push(evt);if(events.length>300)events.shift();const el=document.createElement('div');el.className='event '+type;const ts=document.createElement('span');ts.className='ts';ts.textContent='T+'+ftime(evt.t);const label=document.createElement('span');label.textContent=message;el.append(ts,label);const log=$('eventLog');log.prepend(el);while(log.children.length>45)log.lastElementChild.remove();}
function mass(s=state){return cfg.dryMass+s.fuel+(s.shield?cfg.shieldMass:0)+(s.backshell?cfg.backshellMass:0)+(s.chute?cfg.chuteMass:!s.backshell?0:cfg.chuteMass);}
// Coordinates: local ENU (x east/downrange, y north/crossrange, z up).
// Attitude quaternion qRot maps body coordinates to ENU; +body Z is main thrust axis.
const add3=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub3=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul3=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len3=a=>Math.hypot(...a), norm3=a=>mul3(a,1/Math.max(1e-12,len3(a)));
const quatNorm=q=>{const l=Math.max(1e-14,Math.hypot(...q));return q.map(v=>v/l)};
const quatConj=q=>[q[0],-q[1],-q[2],-q[3]];
function quatMul(a,b){return [a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];}
function quatRotate(q,v){const u=[q[1],q[2],q[3]],t=mul3(cross3(u,v),2);return add3(v,add3(mul3(t,q[0]),cross3(u,t)));}
function qFromRotVec(v){const a=len3(v);if(a<1e-12)return [1,0,0,0];return [Math.cos(a/2),...mul3(v,Math.sin(a/2)/a)];}
function qFromBasis(zInput,xRef){const z=norm3(zInput);let x=sub3(xRef,mul3(z,dot3(xRef,z)));if(len3(x)<.001)x=sub3([0,1,0],mul3(z,z[1]));x=norm3(x);const y=norm3(cross3(z,x));x=cross3(y,z);
 const t=x[0]+y[1]+z[2];let q;if(t>0){const r=Math.sqrt(t+1)*2;q=[r*.25,(y[2]-z[1])/r,(z[0]-x[2])/r,(x[1]-y[0])/r];}else if(x[0]>y[1]&&x[0]>z[2]){const r=Math.sqrt(1+x[0]-y[1]-z[2])*2;q=[(y[2]-z[1])/r,r*.25,(x[1]+y[0])/r,(z[0]+x[2])/r];}else if(y[1]>z[2]){const r=Math.sqrt(1+y[1]-x[0]-z[2])*2;q=[(z[0]-x[2])/r,(x[1]+y[0])/r,r*.25,(y[2]+z[1])/r];}else{const r=Math.sqrt(1+z[2]-x[0]-y[1])*2;q=[(x[1]-y[0])/r,(z[0]+x[2])/r,(y[2]+z[1])/r,r*.25];}return quatNorm(q);}
function surfaceAt(x,y){return terrainAt(x)+cfg.terrainRoughness*(13*Math.sin(y/2600+x/11000)+8*Math.cos(y/410+x/1700)+7*(noise(y/1100+31)-.5));}
function surfaceSlope(x,y){const dx=(surfaceAt(x+10,y)-surfaceAt(x-10,y))/20,dy=(surfaceAt(x,y+10)-surfaceAt(x,y-10))/20;return Math.atan(Math.hypot(dx,dy))*180/Math.PI;}
function surfaceHazard(x,y){return clamp(.75*terrainHazard(x)+cfg.hazardLevel*.30*noise(y/87+x/130+93),0,1);}
function inertia(s){const factor=clamp(mass(s)/(cfg.dryMass+cfg.fuelMass),.7,1.9);return [cfg.inertiaX*factor,cfg.inertiaY*factor,cfg.inertiaZ*factor];}
function desiredQuaternion(s,u){let zAxis=[0,0,1],xRef=[1,0,0];
 if(s.backshell){const atm=atmosphere(s.z,s.t),flow=[s.vx-atm.wind,s.vy-atm.northWind,s.vz],anti=norm3(mul3(flow,-1));
  const up=norm3(sub3([0,0,1],mul3(anti,anti[2]))),side=norm3(cross3(anti,up)),az=cfg.entryBankAzimuth*Math.PI/180;
  const dir=add3(mul3(up,Math.cos(az)),mul3(side,Math.sin(az)));
  const aoa=clamp(u.bank||0,-1,1)*cfg.entryTrimAoA*Math.PI/180;
  zAxis=norm3(add3(mul3(anti,Math.cos(aoa)),mul3(dir,Math.sin(aoa))));
 }else{
  const p=clamp(u.pitchDeg||0,-cfg.engineTiltMax,cfg.engineTiltMax)*Math.PI/180;
  const yaw=clamp(u.yawDeg||0,-cfg.engineTiltMax,cfg.engineTiltMax)*Math.PI/180;
  zAxis=norm3([Math.tan(p),Math.tan(yaw),1]);
 }
 return qFromBasis(zAxis,xRef);
}
function attitudeCommand(s,u){const qTarget=desiredQuaternion(s,u),qMeasured=cfg.navAttNoise?quatMul(s.qRot,qFromRotVec([0,1,2].map(i=>cfg.navAttNoise*sensorNoise(s.t,30+i)*Math.PI/180))):s.qRot,e=quatMul(quatConj(qMeasured),qTarget),sign=e[0]>=0?1:-1,err=mul3([e[1],e[2],e[3]],2*sign);
 const ang=2*Math.acos(clamp(Math.abs(e[0]),0,1));const rateLimit=cfg.rateMax*Math.PI/180, desiredRate=mul3(norm3(err),Math.min(rateLimit,ang*cfg.attitudeKp));
 const measuredW=s.omega.map((w,i)=>w+(cfg.navGyroBias+cfg.navGyroNoise*sensorNoise(s.t,24+i))*Math.PI/180);const aCmd=add3(mul3(err,cfg.attitudeKp),mul3(sub3(desiredRate,measuredW),cfg.attitudeKd));
 const I=inertia(s);return {qTarget,pointingError:ang*180/Math.PI,torque:aCmd.map((a,i)=>a*I[i])};
}
function getAero(s){const atm=atmosphere(s.z,s.t),rel=[s.vx-atm.wind,s.vy-atm.northWind,s.vz],vr=Math.max(.001,len3(rel)),anti=mul3(rel,-1/vr),q=.5*atm.rho*vr*vr;
 let area=Math.PI*cfg.diameter**2/4,cd=cfg.entryCd;if(!s.shield){area=Math.PI*(cfg.diameter*.48)**2/4;cd=1.2;}
 const inflation=clamp(s.chuteFill==null?(s.chute?1:0):s.chuteFill,0,1),chuteArea=s.chute?cfg.chuteArea*cfg.chuteCd*cfg.chuteEfficiency*inflation*(s.chuteHealth??1):0;
 const airBodyAxis=quatRotate(s.qRot||[1,0,0,0],[0,0,1]),along=dot3(airBodyAxis,anti),perp=sub3(airBodyAxis,mul3(anti,along)),sinAoA=len3(perp),alpha=Math.acos(clamp(along,-1,1));
 // Empirical orientation-dependent axial drag and lift, never a CFD or tabulated coefficient model.
 const faceFactor=s.shield?clamp(.6+.4*Math.max(0,along),.32,1):1;
 const dragBody=q*area*cd*faceFactor,dragChute=q*chuteArea;
 const liftMagnitude=(s.shield&&!s.chute)?q*area*cd*cfg.liftDrag*clamp(sinAoA/Math.max(.05,Math.sin(cfg.entryTrimAoA*Math.PI/180)),0,1.5):0;
 const dragVec=mul3(anti,dragBody),chuteVec=mul3(anti,dragChute),liftVec=sinAoA>1e-5?mul3(perp,liftMagnitude/sinAoA):[0,0,0];
 const heat=1.83e-4*Math.sqrt(atm.rho/Math.max(.2,cfg.diameter*.35))*vr**3;
 return {atm,rel,anti,vr,vrx:rel[0],vry:rel[1],vrz:rel[2],q,drag:dragBody+dragChute,lift:liftMagnitude,dragVec,chuteVec,liftVec,heat,mach:vr/atm.sound,alpha:alpha*180/Math.PI,faceFactor};
}
function acceleration(s,ctrl){const aero=getAero(s),m=Math.max(1,mass(s)),g=cfg.gravity*(3389500/(3389500+Math.max(-8000,s.z)))**2;
 const throttle=clamp(s.engineActual??ctrl.throttle??0,0,1),engineEnabled=s.engine&&s.fuel>0&&s.t>=s.engineReadyAt;
 const thrust=engineEnabled&&throttle>0?cfg.thrustKN*1000*clamp(throttle,cfg.minThrottle,1)*cfg.engineEfficiency*(s.engineHealth??1):0;
 const gimbal=s.gimbal||[0,0],fEngineBody=mul3(norm3([Math.tan(gimbal[0]),Math.tan(gimbal[1]),1]),thrust),fEngine=quatRotate(s.qRot,fEngineBody);
 const fAero=add3(add3(aero.dragVec,aero.liftVec),aero.chuteVec),fBodyAero=quatRotate(quatConj(s.qRot),fAero);
 const f=add3(fAero,fEngine),a=add3(mul3(f,1/m),[0,0,-g]);
 if(cfg.marsRotation){const lat=cfg.marsLatitude*Math.PI/180,omegaMars=[0,7.088e-5*Math.cos(lat),7.088e-5*Math.sin(lat)];const coriolis=mul3(cross3(omegaMars,[s.vx,s.vy,s.vz]),-2);for(let i=0;i<3;i++)a[i]+=coriolis[i];}
 const att=attitudeCommand(s,ctrl),I=inertia(s),w=s.omega;
 // Aerodynamic center/pressure torques plus rate damping in rotating body axes.
 const cp=[0,0,cfg.cpOffset],rChute=[0,0,cfg.chuteLever],aeroMoment=add3(cross3(cp,quatRotate(quatConj(s.qRot),add3(aero.dragVec,aero.liftVec))),cross3(rChute,quatRotate(quatConj(s.qRot),aero.chuteVec)));
 const damp=q=>aero.q*Math.PI*cfg.diameter**2/4*cfg.diameter**2/Math.max(30,aero.vr)*cfg.aeroDamping*q;
 const damping=mul3(w,-damp(1));
 const engineMoment=cross3([0,0,-cfg.engineArm],fEngineBody),maxR=cfg.rcsTorque*(s.rcsHealth??1),rcs=att.torque.map((v,i)=>clamp(v-engineMoment[i],-maxR,maxR));
 const totalTorque=add3(add3(aeroMoment,damping),add3(rcs,engineMoment));
 const gyro=cross3(w,[I[0]*w[0],I[1]*w[1],I[2]*w[2]]);
 const wDot=totalTorque.map((v,i)=>(v-gyro[i])/I[i]), qDot=quatMul(s.qRot,[0,...s.omega]).map(v=>v*.5);
 const nonGravG=len3(f)/m/9.80665;
 return {...aero,ax:a[0],ay:a[1],az:a[2],qDot,wDot,rcs,thrust,engineMoment,aeroMoment,pointingError:att.pointingError,nonGravG,torque:totalTorque};
}

function automaticGuidance(s){const agl=Math.max(0,s.agl),aero=getAero(s),m=mass(s);const aMax=cfg.thrustKN*1000/m*cfg.engineEfficiency*(s.engineHealth??1);const r=s.x-plannedLandingX(s);
 const isPower=s.engine&&!s.backshell||s.stage==='powered';
 if(!isPower){ // Bank helps regulate entry range, but cannot directly control hypersonic trajectory as precisely as powered descent.
  const closingRange=cfg.targetX-s.x;const stoppingRange=s.vx*s.vx/(2*Math.max(.15,aero.drag/m));
  const bias=clamp((closingRange-stoppingRange)/170000,-1,1);
  return {throttle:0,pitchDeg:0,bank:clamp(.34+bias*.48,-.7,.9)};
 }
 let desiredVz,lag,gain;
 if(cfg.guidance==='conservative'){desiredVz=-clamp(Math.sqrt(Math.max(0,agl-5)*4.8),1.1,34);lag=3.2;gain=.11;}
 else if(cfg.guidance==='predictive'){
  const netto=Math.max(.8,aMax*cfg.engineEfficiency*(s.engineHealth??1)-cfg.gravity);
  desiredVz=-clamp(Math.sqrt(2*netto*Math.max(0,agl-cfg.desiredMargin)),1.05,65);lag=3.2;gain=.14;
 }
 else if(cfg.guidance==='fuel'){
  // Use analytical required stopping acceleration plus floor to preserve controllability.
  const reserve=Math.max(3,cfg.desiredMargin*.3);const req= Math.max(0,s.vz*s.vz/(2*Math.max(1,agl-reserve)));
  desiredVz=-clamp(Math.sqrt(Math.max(0,agl-7)*9.5),1.35,90);
  lag=clamp(s.vz<0?(-s.vz)/(req+2):7,1.6,12);gain=.085;
 }else{desiredVz=-clamp(Math.sqrt(Math.max(0,agl-8)*8.6),1.15,55);lag=4.5;gain=.11;}
 const aggress=cfg.pdAggression;const profileAcceleration=(s.vz<0)?clamp((-s.vz)*Math.sqrt(cfg.guidance==='conservative'?2.4:cfg.guidance==='fuel'?4.75:4.3)/Math.max(3,Math.sqrt(Math.max(0,agl-8))),0,10):0;
 const aVert=(desiredVz-s.vz)*aggress/lag+profileAcceleration;
 const targetPosition=clamp(r,-12000,12000);const approachBlend=clamp(agl/1100,0,1);const velocityGain=lerp(.65,gain,approachBlend);const aHoriz=clamp((-velocityGain*s.vx -0.000075*cfg.aimWeight*targetPosition*approachBlend)*aggress,-aMax*.55,aMax*.55);
 const targetY=plannedLandingY(s),dy=clamp(s.y-targetY,-12000,12000),aSide=clamp((-velocityGain*s.vy-0.000075*cfg.aimWeight*dy*approachBlend)*aggress,-aMax*.5,aMax*.5);let yawDeg=Math.atan2(aSide,Math.max(1,cfg.gravity+aVert))*180/Math.PI; yawDeg=clamp(yawDeg,-cfg.engineTiltMax,cfg.engineTiltMax);
 let pitchDeg=Math.atan2(aHoriz,Math.max(1,cfg.gravity+aVert))*180/Math.PI;pitchDeg=clamp(pitchDeg,-cfg.engineTiltMax,cfg.engineTiltMax);
 // Estimated aero acceleration reduces commanded thrust in dense atmosphere.
 const aerodynamicUp= Math.max(-20,Math.min(20,(-aero.drag*aero.vrz/aero.vr)/m));
 let throttle=(cfg.gravity+aVert-aerodynamicUp)/Math.max(.1,aMax*Math.cos(pitchDeg*Math.PI/180));
 if(cfg.guidance==='fuel'){
  const fall=Math.max(0,-s.vz);const needed=(fall*fall)/(2*Math.max(4,agl-cfg.desiredMargin*.35));
  throttle=Math.max(throttle*.7,(cfg.gravity+needed-aerodynamicUp)/Math.max(.1,aMax*Math.cos(pitchDeg*Math.PI/180))*.92);
 }
 if(agl<35){const hardTarget=-.85;throttle=(cfg.gravity+clamp((hardTarget-s.vz)*1.15,-5,16)-aerodynamicUp)/Math.max(.1,aMax*Math.cos(pitchDeg*Math.PI/180));}
 return {throttle:clamp(throttle,0,1),pitchDeg,yawDeg,bank:0};
}
function currentGuidance(s){if(cfg.guidance==='manual')return {...manual};if(cfg.guidance==='custom'){
 if(!customFn)return {throttle:0,pitchDeg:0,bank:0};
 try{const aero=getAero(s);const safeState=Object.freeze({agl:s.agl,z:s.z,x:s.x,y:s.y,vx:s.vx,vy:s.vy,vz:s.vz,quaternion:[...s.qRot],omega:[...s.omega],tilt:s.tilt,pointingError:s.pointingError,fuel:s.fuel,mass:mass(s),mach:aero.mach,q:aero.q,heatFlux:aero.heat,rho:aero.atm.rho,gLoad:s.gLoad||0,stage:s.stage,targetX:plannedLandingX(s),targetY:plannedLandingY(s),wind:aero.atm.wind,windNorth:aero.atm.northWind,time:s.t,aMax:cfg.thrustKN*1000/mass(s)*cfg.engineEfficiency*(s.engineHealth??1),g:cfg.gravity,chute:s.chute,shield:s.shield,backshell:s.backshell,legs:s.legs,engine:s.engine});const u=customFn(safeState,Object.freeze({...cfg}));if(!u||typeof u!=='object')throw new Error('Controller must return a command object');return u;}
 catch(e){if(!customRuntimeError){addEvent('CUSTOM CONTROLLER ERROR: '+e.message,'bad');customRuntimeError=true;}return {throttle:0,pitchDeg:0,bank:0};}}
 return automaticGuidance(s);
}
function deployChute(force=false){const s=state;if(ended||s.chute||!s.backshell)return false;const a=getAero(s);if(!force&&(a.mach>cfg.chuteMaxMach||a.q>cfg.chuteMaxQ||s.agl>cfg.deployAt))return false;
 if(a.mach>cfg.chuteMaxMach*1.27||a.q>cfg.chuteMaxQ*1.55){finish(false,'Parachute failed: supersonic / high-q deployment');return false;}
 s.chute=true;s.chuteDeployedAt=s.t;s.chuteFill=0;s.stage='chute';phaseReached.add('chute');addEvent('Supersonic parachute deployed at '+fmt(s.agl)+' m AGL','good');return true;}
function releaseShield(){let s=state;if(ended||!s.shield)return false;s.shield=false;phaseReached.add('separate');addEvent('Heat shield separated at '+fmt(s.agl)+' m AGL','good');return true;}
function separateBackshell(){let s=state;if(ended||!s.backshell)return false;s.backshell=false;s.chute=false;s.stage='powered';s.engine=true;s.engineReadyAt=s.t+cfg.ignitionDelay;s.chuteFill=0;phaseReached.add('powered');addEvent('Backshell released · powered descent enabled','good');return true;}
function deployLegs(){let s=state;if(ended||s.legs)return false;s.legs=true;addEvent('Landing gear locked and deployed','good');return true;}
function autoStage(s){const a=getAero(s);if(s.stage==='entry'&&!s.chute&&s.agl<cfg.deployAt&&a.mach<=cfg.chuteMaxMach&&a.q<=cfg.chuteMaxQ)deployChute();
 if(s.chute&&s.shield&&s.agl<cfg.shieldAt&&a.mach<1.1)releaseShield();
 if(s.chute&&s.agl<cfg.separateAt&&(!s.shield||s.agl<Math.min(900,cfg.separateAt*.4)))separateBackshell();
 if(!s.backshell&&s.agl<cfg.legsAt)deployLegs();
 // If descent is still hypersonic very low, fail safely rather than silently changing stages.
}
function sanitizeCommand(u){return {throttle:clamp(Number(u?.throttle)||0,0,1),pitchDeg:clamp(Number(u?.pitchDeg)||0,-cfg.engineTiltMax,cfg.engineTiltMax),yawDeg:clamp(Number(u?.yawDeg)||0,-cfg.engineTiltMax,cfg.engineTiltMax),bank:clamp(Number(u?.bank)||0,-1,1)};}
function updateGuidance(s){if(s.t-s.lastCtrl<1/cfg.controllerHz-1e-8)return;s.lastCtrl=s.t;
 const u=currentGuidance(sensedState(s));if(!ended){if(u.deployChute)deployChute(false);if(u.jettisonShield)releaseShield();if(u.separateBackshell)separateBackshell();if(u.deployLegs)deployLegs();}
 commands=sanitizeCommand(u);
 if(cfg.guidance==='manual')commands=sanitizeCommand(manual);
 if(!s.engine||s.fuel<=0)commands.throttle=0;
}
function step(dt){let s=state;if(ended)return;
 s.ground=surfaceAt(s.x,s.y);s.agl=s.z-s.ground;
 if(!s.failureTriggered&&cfg.failureMode!=='none'&&s.t>=cfg.failureTime){s.failureTriggered=true;injectFailure(cfg.failureMode,true);}
 if(s.chute)s.chuteFill=clamp((s.t-(s.chuteDeployedAt??s.t)+dt)/Math.max(.1,cfg.chuteInflateTime),0,1);
 if(s.engine&&!s.hazardScanned&&s.agl<cfg.hazardScanAltitude&&(cfg.hazardAvoid||cfg.guidance==='hazard')){s.hazardScanned=true;pickSafeLanding(s);}
 if(cfg.autoStage)autoStage(s);
 sensedState(s);updateGuidance(s);
 const ctrl={...commands};s.bank=ctrl.bank;
 s.engineCommand=s.engine?ctrl.throttle:0;
 const response=cfg.throttleResponse>0?1-Math.exp(-dt/cfg.throttleResponse):1;
 s.engineActual=clamp(s.engineActual+(s.engineCommand-s.engineActual)*response,0,1);
 // Gimbal allocation: track required body-axis moment with finite lag and mechanical limit.
 const ac=attitudeCommand(s,ctrl),maxTilt=cfg.gimbalMax*Math.PI/180;
 const approxThrust=s.engine&&s.t>=s.engineReadyAt&&s.fuel>0?cfg.thrustKN*1000*cfg.engineEfficiency*s.engineHealth*s.engineActual:0;
 const armForce=approxThrust*cfg.engineArm;
 const desiredGimbal=armForce>100?[clamp(-ac.torque[1]/armForce,-Math.tan(maxTilt),Math.tan(maxTilt)),clamp(ac.torque[0]/armForce,-Math.tan(maxTilt),Math.tan(maxTilt))]:[0,0];
 const tau=Math.max(.01,cfg.gimbalLag),fr=1-Math.exp(-dt/tau);if(!s.gimbalJammed)s.gimbal=s.gimbal.map((g,i)=>clamp(g+(Math.atan(desiredGimbal[i])-g)*fr,-maxTilt,maxTilt));
 // Coupled RK4 state: r(3), v(3), q(4), omega(3), propellant(1).
 const p0={...s,qRot:[...s.qRot],omega:[...s.omega],gimbal:[...s.gimbal]};
 function deriv(p){const f=acceleration(p,ctrl),burn=f.thrust/(cfg.isp*9.80665)+cfg.coastFuelLeak+(s.leakRate||0)+cfg.rcsFuelRate*(len3(f.rcs)/Math.max(1,cfg.rcsTorque*Math.sqrt(3)));
  return {t:1,x:p.vx,y:p.vy,z:p.vz,vx:f.ax,vy:f.ay,vz:f.az,qRot:f.qDot,omega:f.wDot,fuel:-burn};}
 function plus(p,k,h){return {...p,t:p.t+h,x:p.x+h*k.x,y:p.y+h*k.y,z:p.z+h*k.z,vx:p.vx+h*k.vx,vy:p.vy+h*k.vy,vz:p.vz+h*k.vz,qRot:quatNorm(p.qRot.map((v,i)=>v+h*k.qRot[i])),omega:p.omega.map((v,i)=>v+h*k.omega[i]),fuel:Math.max(0,p.fuel+h*k.fuel)};}
 const k1=deriv(p0),k2=deriv(plus(p0,k1,dt/2)),k3=deriv(plus(p0,k2,dt/2)),k4=deriv(plus(p0,k3,dt));
 for(const key of ['t','x','y','z','vx','vy','vz','fuel'])s[key]+=dt*(k1[key]+2*k2[key]+2*k3[key]+k4[key])/6;
 s.qRot=quatNorm(s.qRot.map((v,i)=>v+dt*(k1.qRot[i]+2*k2.qRot[i]+2*k3.qRot[i]+k4.qRot[i])/6));
 s.omega=s.omega.map((v,i)=>v+dt*(k1.omega[i]+2*k2.omega[i]+2*k3.omega[i]+k4.omega[i])/6);
 s.fuel=Math.max(0,s.fuel);s.ground=surfaceAt(s.x,s.y);s.agl=s.z-s.ground;
 const a=acceleration(s,ctrl),zb=quatRotate(s.qRot,[0,0,1]);
 s.q=a.q;s.mach=a.mach;s.rho=a.atm.rho;s.wind=a.atm.wind;s.heatFlux=a.heat;s.gLoad=a.nonGravG;s.thrust=a.thrust;s.throttle=(a.thrust>0?a.thrust/(cfg.thrustKN*1000):0);
 s.pitchDeg=ctrl.pitchDeg;s.yawDeg=ctrl.yawDeg;s.pointingError=a.pointingError;s.tilt=Math.acos(clamp(zb[2],-1,1))*180/Math.PI;s.angularRate=len3(s.omega)*180/Math.PI;s.attitudeTorque=a.torque;
 s.peakHeat=Math.max(s.peakHeat,a.heat);s.peakQ=Math.max(s.peakQ,a.q);s.peakG=Math.max(s.peakG,a.nonGravG);s.peakMach=Math.max(s.peakMach,a.mach);
 if(s.shield)s.heatDose+=a.heat*dt;s.tpsHealth=clamp(1-s.heatDose/Math.max(1,cfg.shieldHeatCapacity*1e6),0,1);
 if(s.fuel===0&&s.engine&&!s.fuelOutLogged){s.thrust=0;s.throttle=0;s.fuelOutLogged=true;addEvent('Propellant depleted · engine cutoff','warn');}
 if(a.heat>cfg.maxFlux*1e6*1.2)s.consecOverheat+=dt;else s.consecOverheat=Math.max(0,s.consecOverheat-dt*.5);
 if(s.consecOverheat>4){finish(false,'Heat-flux limit violated for too long');return;}
 if(s.shield&&s.tpsHealth<=0){finish(false,'Thermal protection heat capacity exhausted');return;}
 if(a.q>cfg.entryQMax){finish(false,'Structural dynamic pressure limit exceeded');return;}
 if(!s.shield&&a.heat>85000){finish(false,'Exposed lander overheated after shield separation');return;}
 if(a.nonGravG>cfg.structuralGMax){finish(false,'Structural g-load limit exceeded ('+fmt(cfg.structuralGMax)+' g)');return;}
 if(![s.x,s.y,s.z,s.vx,s.vy,s.vz,...s.qRot,...s.omega].every(Number.isFinite)){finish(false,'Numerical state became invalid');return;}
 if(s.angularRate>850){finish(false,'Unrecoverable angular tumble (>850°/s)');return;}
 if(s.agl<=0){s.impact={x:s.x,y:s.y,vx:s.vx,vy:s.vy,vz:s.vz,t:s.t,fuel:s.fuel,tilt:s.tilt,angularRate:s.angularRate,qRot:[...s.qRot]};s.z=s.ground;s.agl=0;
  const safeSpeed=s.legs&&Math.abs(s.vz)<=cfg.tdVertical&&Math.hypot(s.vx,s.vy)<=cfg.tdHorizontal;
  const safeAttitude=s.tilt<=cfg.touchdownTiltMax&&s.angularRate<=cfg.touchdownRateMax;
  const slope=surfaceSlope(s.x,s.y),hazard=surfaceHazard(s.x,s.y),surfaceOk=slope<=cfg.landingSlopeMax&&hazard<.80;
  finish(safeSpeed&&safeAttitude&&surfaceOk,safeSpeed&&safeAttitude&&surfaceOk?'6-DOF safe touchdown achieved':!s.legs?'Landing gear not deployed':!safeSpeed?'Touchdown velocity outside safe envelope':!safeAttitude?'Touchdown attitude or body rate unsafe':slope>cfg.landingSlopeMax?'Landing slope exceeds allowable angle':'Touchdown in an unsafe boulder field');return;
 }
 if(s.t>4000){finish(false,'Maximum EDL time exceeded');return;}
 sample();
}
function finish(success,reason){let s=state;ended=true;running=false;s.reason=reason;s.stage=success?'landed':'crashed';phaseReached.add('touchdown');if(batchMode)return;$('playBtn').textContent=success?'✓ Landed':'↻ Try again';$('outcomeTag').textContent=success?'LANDED SAFELY':'MISSION FAILED';
 sample(true);addEvent(reason,success?'good':'bad');if(s.impact){addEvent('Impact: V/S '+signed(s.impact.vz,2)+' m/s · V/H '+fmt(Math.hypot(s.impact.vx,s.impact.vy),2)+' m/s · tilt '+fmt(s.impact.tilt,1)+'° · ω '+fmt(s.impact.angularRate,1)+'°/s','info');}
 let error=Math.hypot(s.x-cfg.targetX,s.y-cfg.targetY),fuelPct=cfg.fuelMass>0?s.fuel/cfg.fuelMass:0;
 let score=success?Math.round(clamp(42+25*clamp(1-error/Math.max(cfg.targetRadius*10,1000),0,1)+15*clamp(fuelPct/.35,0,1)+10*clamp(1-Math.abs(s.vz)/cfg.tdVertical,0,1)+8*clamp(1-s.peakHeat/(cfg.maxFlux*1e6),0,1),0,100)):0;
 if(success)score=clamp(score+Math.round(5*clamp(1-s.tilt/cfg.touchdownTiltMax,0,1)),0,100);let result=$('scoreCard');result.className='scorecard'+(success?'':' failure');result.innerHTML=`<strong>${success?score:0}<span style="font-size:17px">/100</span></strong><b>${success?'SUCCESSFUL TOUCHDOWN':'MISSION FAILURE'}</b><p>${escapeHtml(reason)}</p>`;
 $('assessG').textContent=fmt(s.peakG,2)+' g';$('assessVz').textContent=s.impact?signed(s.impact.vz,2)+' m/s':'—';$('assessVx').textContent=s.impact?fmt(Math.hypot(s.impact.vx,s.impact.vy),2)+' m/s':'—';$('assessError').textContent=fmt(error/1000,2)+' km'+(error<=cfg.targetRadius?' ✓':' · outside zone');
 updateUI();renderChart();renderMap();}
function sample(force=false){if(batchMode)return;let s=state;if(!force&&s.t-s.lastSample<.7)return;s.lastSample=s.t;const a=getAero(s);
 const snap={t:s.t,x:s.x,y:s.y,z:s.z,agl:s.agl,vx:s.vx,vy:s.vy,vz:s.vz,qRot:[...s.qRot],omega:[...s.omega],attitudeTorque:[...(s.attitudeTorque||[0,0,0])],gimbal:[...s.gimbal],tilt:s.tilt,angularRate:s.angularRate,pointingError:s.pointingError,speed:Math.hypot(s.vx-a.atm.wind,s.vy-a.atm.northWind,s.vz),q:a.q,heat:a.heat,fuel:s.fuel,g:s.gLoad||0,stage:s.stage,throttle:s.throttle||0,chuteFill:s.chuteFill,engineHealth:s.engineHealth,tpsHealth:s.tpsHealth,ground:s.ground,gLoad:s.gLoad,thrust:s.thrust,peakG:s.peakG,peakQ:s.peakQ,peakHeat:s.peakHeat,blackoutUntil:s.blackoutUntil,engineReadyAt:s.engineReadyAt,engineActual:s.engineActual,windShift:s.windShift,reason:s.reason,shield:s.shield,chute:s.chute,backshell:s.backshell,legs:s.legs,engine:s.engine,bank:s.bank,pitchDeg:s.pitchDeg,yawDeg:s.yawDeg,heatFlux:s.heatFlux||0,navTargetX:s.navTargetX,navTargetY:s.navTargetY};
 samples.push(snap);if(samples.length>7000)samples.shift();replayRecords.push({...snap});if(replayRecords.length>7000)replayRecords.shift();
 if(!batchMode)updateReplayControls();}
function validate(c){const errs=[],warn=[];for(const [tab,defs] of Object.entries(bodyPresets))for(const [key,label,type,min,max] of defs){if(type==='text'){if(!String(c[key]||'').trim())errs.push(label+' cannot be blank');}else{if(!Number.isFinite(Number(c[key])))errs.push(label+' must be a number');else if(Number(c[key])<min||Number(c[key])>max)errs.push(label+' outside ['+min+', '+max+']');}}
 if(c.initialAltitude<=c.terrainElevation)errs.push('Initial altitude must exceed local terrain elevation');if(c.rcsTorque===0&&c.gimbalMax===0)warn.push('No attitude control: RCS and gimbal both disabled');if(c.touchdownTiltMax>30)warn.push('Very permissive touchdown tilt may allow a topple');if(c.deployAt<=c.separateAt)errs.push('Parachute ceiling must exceed backshell separation altitude');if(c.shieldAt<=c.separateAt)warn.push('Shield release below backshell separation (may reduce safety)');if(c.initialAltitude<c.deployAt)warn.push('Entry begins below parachute deployment ceiling');
 if(c.legsAt>c.separateAt)warn.push('Landing legs deploy soon after separation');
 if(c.thrustKN*1000<=(c.dryMass+c.fuelMass)*c.gravity)warn.push('Thrust-to-weight ratio <= 1 at initial landing-stage mass');
 if(c.fuelMass<30)warn.push('Small propellant reserve');if(c.minThrottle>.4)warn.push('High minimum throttle may prevent soft touchdown');if(c.targetRadius<1000)warn.push('Sub-kilometre landing ellipse is very difficult');
 if(!extrasSelect.failureMode.some(v=>v[0]===c.failureMode))errs.push('Invalid scheduled failure type');
 if(c.chuteInflateTime>10)warn.push('Slow canopy inflation may make deployment ineffective');
 if(c.navSmoothing<.2)warn.push('Heavy navigation smoothing can introduce substantial latency');
 if(c.ignitionDelay>5)warn.push('Long engine ignition delay reduces landing margin');
 if(c.hazardLevel>.5&&!c.hazardAvoid&&c.guidance!=='hazard')warn.push('Severe landing hazards without hazard avoidance');
 return {errs,warn};}
function setScenario(id){selectedScenario=id;draft={...defaultConfig,...scenarios[id].values,guidance:$('guidance').value,autoStage:$('autostage').checked};$('scenario').value=id;selectedProfile=id==='heavy'?'cargo':'rover';$('vehicleProfile').value=selectedProfile;$('craftName').textContent=draft.vehicleName;$('craftDescription').textContent=scenarios[id].desc;renderSettings();toast(scenarios[id].name+' loaded · click Apply & reset');}
function renderSettings(){let body=$('settingsBody');document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===currentTab));
 if(currentTab==='systems'||currentTab==='hazards'||currentTab==='nav'){
  const extra=currentTab==='systems'?`<div class="setting-group"><h3>Scheduled fault campaign</h3><label class="label" for="scheduledFailure">Fault type at selected elapsed time</label><select id="scheduledFailure">${extrasSelect.failureMode.map(([v,l])=>`<option value="${v}" ${draft.failureMode===v?'selected':''}>${l}</option>`).join('')}</select><p class="smallnote">Faults apply once when mission elapsed time reaches the configured trigger. Live injection works independently.</p></div>`:
  currentTab==='hazards'?`<div class="togglebar"><label><input type="checkbox" id="hazardToggle" ${draft.hazardAvoid?'checked':''}>Enable terrain-relative landing-site hazard avoidance</label></div><div class="help">The optional terrain scanner evaluates 121 candidate sites in a 2D terrain grid and selects lower simulated slope/boulder risk. This is a simplified 2D procedural terrain scanner, not imagery-based navigation.</div>`:
  `<div class="help">Navigation errors affect autopilot and custom guidance estimates. Telemetry displays true simulated state, whereas custom guidance receives noisy/biased navigation fields. Radar blackout freezes the last measurement.</div>`;
  body.innerHTML=`${extra}<div class="settings-columns" id="fieldGrid"></div><div class="config-warning" id="settingWarn"></div>`;
  renderFields('fieldGrid',bodyPresets[currentTab]);
  if(currentTab==='systems')$('scheduledFailure').onchange=e=>{draft.failureMode=e.target.value;showWarnings()};
  if(currentTab==='hazards')$('hazardToggle').onchange=e=>{draft.hazardAvoid=e.target.checked;showWarnings()};
  showWarnings();return;}
 if(currentTab==='analysis'){
 body.innerHTML=`<div class="setting-group"><h3>Monte Carlo landing reliability lab</h3><p class="smallnote">Launch repeated deterministic simulated descents with independent variations in density, wind, entry mass, and engine thrust. Uses the current <b>applied</b> spacecraft configuration. Atmospheric and control errors are represented in the same simplified 2D flight model.</p>
 <div class="batch-controls"><label for="batchCount" class="label">Runs</label><select id="batchCount"><option value="10">10</option><option value="25" selected>25</option><option value="50">50</option><option value="100">100</option></select><button class="btn primary" id="batchRun">▶ Run landing campaign</button><button class="btn" id="batchExport" ${batchRecords.length?'':'disabled'}>↓ Results CSV</button></div>
 <div class="settings-columns" style="margin:12px 0"><div class="setting-field"><label for="variationDensity">Density variation ±%</label><input type="number" id="variationDensity" value="15" min="0" max="75"></div><div class="setting-field"><label for="variationWind">Wind variation ±m/s</label><input type="number" id="variationWind" value="30" min="0" max="180"></div><div class="setting-field"><label for="variationMass">Lander mass variation ±%</label><input type="number" id="variationMass" value="5" min="0" max="40"></div><div class="setting-field"><label for="variationThrust">Thrust variation ±%</label><input type="number" id="variationThrust" value="8" min="0" max="50"></div></div>
 <div class="batch-progress"><div id="batchProgress"></div></div><div id="batchResult" class="batch-results">${batchRecords.length?'Previous campaign retained. Run another set or export its results.':'No campaign yet. Use the controls above to assess dispersion and landing success.'}</div><canvas id="batchPlot" class="batch-plot"></canvas><p class="smallnote">Batch runs temporarily suspend the live scene, preserve your current flight, and use RK4 with a 0.2 s integration step. Running a campaign can take a moment on slower phones.</p></div>
 <div class="setting-group"><h3>Mission telemetry and reports</h3><p class="smallnote">Trajectory samples: <b>${samples.length}</b> · Events: <b>${events.length}</b> · Live elapsed time: <b>${fmt(state.t,1)} s</b>. Exports include current flight configuration and engineering telemetry.</p><div class="footer-actions"><button class="btn" id="exportCsv">↓ Trajectory CSV</button><button class="btn" id="exportJson">↓ Flight log JSON</button><button class="btn" id="report2">↓ Standalone HTML report</button></div></div>
 <div class="setting-group"><h3>Physics limits</h3><div class="help">Planar 2-DOF point-mass RK4 model with density gradients, thermal and dynamic-pressure failure limits, evolving parachute inflation, thrust lag, guidance/measurement imperfections, and touchdown hazard checks. Not a 6-DOF spacecraft flight simulator: it omits attitude dynamics, detailed atmospheric reanalysis, flexible structures, ablation thermochemistry, and certified terrain-relative navigation.</div></div>`;
 $('exportCsv').onclick=exportCsv;$('exportJson').onclick=exportJson;$('report2').onclick=exportReport;
 $('batchRun').onclick=runMonteCarlo;$('batchExport').onclick=exportMonteCarlo;drawBatch();return;}
 if(currentTab==='guidance'){body.innerHTML=`<div class="setting-group"><h3>Autopilot gains & control update</h3><div class="settings-columns" id="guidanceFields"></div></div><div class="setting-group"><h3>Programmable guidance computer</h3><p class="smallnote">Choose <b>Custom JavaScript guidance</b> in Mission control, then compile this controller. Code executes locally in your browser and can return optional stage events. The editor uses your own code; only run scripts you trust.</p><div class="code-doc"><span>s.agl</span><span>s.vx, s.vz</span><span>s.x, s.y</span><span>s.vy, s.targetY</span><span>s.quaternion[4]</span><span>s.omega[3]</span><span>s.tilt</span><span>s.mass, s.fuel</span><span>s.wind</span><span>s.legs</span><span>s.stage</span><span>s.mach, s.q</span><span>s.aMax, s.g</span><span>cfg</span></div><textarea id="codeEditor" class="editor" spellcheck="false" aria-label="Custom JavaScript guidance algorithm"></textarea><div class="example-controls"><button class="btn small" data-example="default">Adaptive example</button><button class="btn small" data-example="gentle">Gentle example</button><button class="btn small" data-example="experimental">Late-burn example</button><button class="btn primary small" id="compileBtn">▶ Compile controller</button><span id="compileStatus" class="smallnote">Not yet compiled</span></div><div class="help">Tip: <code>return { throttle: 0.55, pitchDeg: -5, yawDeg: 2, bank: 0.2 };</code> Braking requires sufficient thrust, fuel, and altitude. Set automatic staging on unless you want your code to handle it.</div></div>`;
 renderFields('guidanceFields',bodyPresets.guidance);$('codeEditor').value=codeDraft;$('codeEditor').addEventListener('input',e=>codeDraft=e.target.value);
 document.querySelectorAll('[data-example]').forEach(btn=>btn.onclick=()=>{codeDraft=samplesOfCode[btn.dataset.example];$('codeEditor').value=codeDraft;});$('compileBtn').onclick=compileController;return;}
 body.innerHTML='<div class="settings-columns" id="fieldGrid"></div><div class="config-warning" id="settingWarn"></div>';
 renderFields('fieldGrid',bodyPresets[currentTab]);showWarnings();}
function renderFields(containerId,definitions){let el=$(containerId);if(!el)return;el.innerHTML='';for(let [key,label,unit,min,max,step] of definitions){const group=document.createElement('div');group.className='setting-field';const id='cfg_'+key;let input;if(unit==='text'){input=document.createElement('input');input.type='text';input.value=draft[key];}else{input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step=step||'any';input.value=draft[key];}input.id=id;
 const lbl=document.createElement('label');lbl.htmlFor=id;lbl.textContent=label;let un=document.createElement('span');un.style.color='#eeb789';un.textContent=unit==='text'?'':' '+unit;lbl.appendChild(un);group.append(lbl,input);if(helpText[key]){const sm=document.createElement('small');sm.textContent=helpText[key];group.append(sm);}
 input.addEventListener('change',()=>{draft[key]=unit==='text'?input.value:input.value.trim()===''?NaN:Number(input.value);showWarnings();});el.appendChild(group);}}
function showWarnings(){const v=validate(draft);$('validationMessage').textContent=v.errs.length?`${v.errs.length} input issue(s) need correction`:v.warn.length?`${v.warn.length} engineering caution(s); configuration can still run`:'Configuration ready. Changes apply after reset.';let t=$('settingWarn');if(t)t.innerHTML=v.errs.concat(v.warn).map(x=>'<span>⚠ '+escapeHtml(x)+'</span>').join('');}
function applyDraft(){const v=validate(draft);if(v.errs.length){toast('Invalid settings: '+v.errs[0]);showWarnings();return false;}cfg={...draft};$('guidance').value=cfg.guidance;$('autostage').checked=cfg.autoStage;init();toast('Mission reset with current engineering configuration');return true;}
function makeRng(seed){let v=(seed>>>0)||1;return ()=>{v=(1664525*v+1013904223)>>>0;return v/4294967296;};}
function exportMonteCarlo(){if(!batchRecords.length){toast('No batch results yet');return;}let keys=['run','success','time_s','error_m','touchdown_y','touchdown_vy','touchdown_tilt_deg','touchdown_rate_deg_s','touchdown_vx','touchdown_vz','remaining_fuel_kg','peak_q_pa','peak_g','peak_heat_mw_m2','density_factor','wind_delta_m_s','dry_mass_factor','thrust_factor','failure'];downloadBlob('ares_edl_monte_carlo.csv',[keys.join(','),...batchRecords.map(r=>keys.map(k=>JSON.stringify(r[k]??'')).join(','))].join('\n'),'text/csv');}
function drawBatch(){const host=$('batchResult'),can=$('batchPlot');if(!host||!can)return;const c=can.getContext('2d'),{w,h}=resizeCanvas(can,c);c.clearRect(0,0,w,h);c.fillStyle='#0b1826';c.fillRect(0,0,w,h);
 if(!batchRecords.length){c.font='12px system-ui';c.fillStyle='#90aabd';c.fillText('Landing error dispersion appears here after a batch run',15,h*.53);return;}
 const good=batchRecords.filter(r=>r.success),errors=good.map(r=>r.error_m).sort((a,b)=>a-b),mean=errors.length?errors.reduce((a,b)=>a+b,0)/errors.length:0;
 const pct=(p)=>errors.length?errors[Math.min(errors.length-1,Math.floor((errors.length-1)*p))]:null;
 host.innerHTML=`<div class="batch-kpis"><article><b>${fmt(good.length/batchRecords.length*100,1)}%</b><small>Successful landings</small></article><article><b>${errors.length?fmt(mean/1000,2)+' km':'—'}</b><small>Mean successful-site error</small></article><article><b>${errors.length?fmt(pct(.90)/1000,2)+' km':'—'}</b><small>P90 successful-site error</small></article><article><b>${batchRecords.length}</b><small>Simulated missions</small></article></div><div class="batch-summary">${good.length} landed safely · ${batchRecords.length-good.length} failed · site error measured against original target. Failed-run impacts are plotted in red.</div>`;
 let vals=batchRecords.map(x=>x.error_m/1000),hi=Math.max(.4,...vals)*1.08;hi=Math.max(hi,1);const bins=16,counts=Array.from({length:bins},()=>({ok:0,failed:0}));for(const r of batchRecords){let ix=clamp(Math.floor(r.error_m/1000/hi*bins),0,bins-1);counts[ix][r.success?'ok':'failed']++;}
 const peak=Math.max(1,...counts.map(v=>v.ok+v.failed)),l=45,r=12,t=10,b=29,pw=w-l-r,ph=h-t-b;
 c.strokeStyle='#365069';c.fillStyle='#a1b8c7';c.font='10px ui-monospace,monospace';c.textAlign='right';for(let i=0;i<=3;i++){let yy=t+ph*i/3;c.beginPath();c.moveTo(l,yy);c.lineTo(w-r,yy);c.stroke();c.fillText(fmt(peak*(1-i/3)),l-6,yy+3)}
 for(let i=0;i<bins;i++){const col=counts[i],x=l+i*pw/bins+2,bw=Math.max(1,pw/bins-4),bar=ph/peak;let base=t+ph;
 if(col.ok){let bh=col.ok*bar;c.fillStyle='#6fdbba';c.fillRect(x,base-bh,bw,bh);base-=bh;}
 if(col.failed){let bh=col.failed*bar;c.fillStyle='#e77e74';c.fillRect(x,base-bh,bw,bh);}}
 c.fillStyle='#a2bdcd';c.textAlign='center';for(let i=0;i<=4;i++)c.fillText(fmt(hi*i/4,1),l+pw*i/4,h-12);c.fillText('Landing error (km)',l+pw*.5,h-1);}
async function runMonteCarlo(){if(batchBusy||!state)return;const count=Number($('batchCount').value),vary={rho:clamp(Number($('variationDensity').value)||0,0,75)/100,wind:clamp(Number($('variationWind').value)||0,0,180),mass:clamp(Number($('variationMass').value)||0,0,40)/100,thrust:clamp(Number($('variationThrust').value)||0,0,50)/100};
 const keep={cfg,draft,state,running,ended,accum,lastFrame,events,samples,replayRecords,replayActive,replayIndex,commands,manual,terrainSeed,phaseReached,selectedScenario};
 const out=[],rng=makeRng(cfg.seed+77741);batchBusy=true;batchMode=true;running=false;replayActive=false;
 const runBtn=$('batchRun'),progress=$('batchProgress');if(runBtn){runBtn.disabled=true;runBtn.textContent='Simulating…';}
 try{for(let i=0;i<count;i++){
 const u=()=>2*rng()-1,rhoFactor=1+u()*vary.rho,windDelta=u()*vary.wind,massFactor=1+u()*vary.mass,thrustFactor=1+u()*vary.thrust;
 draft={...keep.cfg,densityMultiplier:keep.cfg.densityMultiplier*rhoFactor,wind:keep.cfg.wind+windDelta,dryMass:keep.cfg.dryMass*massFactor,thrustKN:keep.cfg.thrustKN*thrustFactor,seed:keep.cfg.seed+i*23+17};
 init(true);while(!ended&&state.t<4000){step(.20);}let si=state,impact=si.impact||si;
 out.push({run:i+1,success:si.stage==='landed',time_s:Number(si.t.toFixed(2)),error_m:Math.hypot(si.x-cfg.targetX,si.y-cfg.targetY),touchdown_y:si.y,touchdown_vy:si.vy,touchdown_tilt_deg:si.tilt,touchdown_rate_deg_s:si.angularRate,touchdown_vx:Number(impact.vx.toFixed(2)),touchdown_vz:Number(impact.vz.toFixed(2)),remaining_fuel_kg:Number(si.fuel.toFixed(2)),peak_q_pa:Math.round(si.peakQ),peak_g:Number(si.peakG.toFixed(2)),peak_heat_mw_m2:Number((si.peakHeat/1e6).toFixed(3)),density_factor:Number(rhoFactor.toFixed(4)),wind_delta_m_s:Number(windDelta.toFixed(2)),dry_mass_factor:Number(massFactor.toFixed(4)),thrust_factor:Number(thrustFactor.toFixed(4)),failure:si.reason||'Unknown'});
 if(progress)progress.style.width=fmt((i+1)/count*100)+'%';
 if(i%2===1)await new Promise(resolve=>setTimeout(resolve,0));
 }}catch(e){batchMode=false;toast('Campaign interrupted: '+e.message);}finally{
 Object.assign({},{ });cfg=keep.cfg;draft=keep.draft;state=keep.state;running=keep.running;ended=keep.ended;accum=keep.accum;lastFrame=performance.now();events=keep.events;samples=keep.samples;replayRecords=keep.replayRecords;replayActive=keep.replayActive;replayIndex=keep.replayIndex;commands=keep.commands;manual=keep.manual;terrainSeed=keep.terrainSeed;phaseReached=keep.phaseReached;selectedScenario=keep.selectedScenario;batchMode=false;batchBusy=false;
 batchRecords=out;if(runBtn){runBtn.disabled=false;runBtn.textContent='▶ Run landing campaign';}if($('batchExport'))$('batchExport').disabled=!out.length;drawBatch();updateUI();renderChart();renderMap();toast('Batch finished · '+out.filter(r=>r.success).length+'/'+out.length+' successful touchdowns');
 }}
function compileController(){try{const fn=new Function('s','cfg',`'use strict';\n${codeDraft}`);const st=Object.freeze({agl:1200,z:1200,x:-1000,y:0,vx:0,vy:0,vz:-60,quaternion:[1,0,0,0],omega:[0,0,0],tilt:0,fuel:250,mass:1200,mach:.25,q:45,heatFlux:0,rho:.01,gLoad:0,stage:'powered',targetX:0,targetY:0,wind:0,windNorth:0,time:10,aMax:25,g:3.711,chute:false,shield:false,backshell:false,legs:true,engine:true});const c=fn(st,Object.freeze({...cfg}));if(!c||typeof c!=='object')throw new Error('Return an object');customFn=fn;customRuntimeError=false;$('compileStatus').textContent='✓ Compiled successfully';$('compileStatus').style.color='#82dcb9';toast('Custom guidance compiled');}catch(e){customFn=null;$('compileStatus').textContent='✕ '+e.message;$('compileStatus').style.color='#ff9393';toast('Controller compile error: '+e.message);}}
function updateReplayControls(){
 const slider=$('replaySlider'),toggle=$('replayToggle'),last=Math.max(0,replayRecords.length-1);
 const index=replayActive?replayIndex:last;
 slider.max=String(last);
 slider.value=String(index);
 slider.disabled=replayRecords.length<2;
 toggle.disabled=replayRecords.length<2;
 toggle.textContent=replayActive?'Exit replay':'Inspect recording';
 toggle.setAttribute('aria-pressed',String(replayActive));
 $('replayPrevious').disabled=index===0;
 $('replayNext').disabled=!replayActive||index>=last;
 $('replayBadge').textContent=replayActive?'REPLAY':'LIVE';
}
function showReplay(index){
 if(!replayRecords.length||batchBusy)return;
 replayActive=index!==null;
 if(replayActive){
  running=false;
  replayIndex=clamp(index,0,replayRecords.length-1);
  if(!ended)$('playBtn').textContent='Resume entry';
 }
 updateReplayControls();
 renderScene(performance.now()/1000);
 updateUI();
}
function triggerEndFlight(){if(batchBusy)return;if(replayActive){replayActive=false;updateReplayControls();}if(ended){init();return;}running=!running;$('playBtn').textContent=running?'Pause':'Resume entry';lastFrame=performance.now();}
function updateManual(){manual.throttle=Number($('manualThrottle').value)/100;manual.pitchDeg=Number($('manualPitch').value);manual.yawDeg=Number($('manualYaw').value);manual.bank=Number($('manualBank').value)/100;$('manualThrottleVal').textContent=fmt(manual.throttle*100)+'%';$('manualPitchVal').textContent=signed(manual.pitchDeg)+'°';$('manualYawVal').textContent=signed(manual.yawDeg)+'°';$('manualBankVal').textContent=signed(manual.bank*100)+'%';$('mobileThrottleLabel').textContent='THRUST '+fmt(manual.throttle*100)+'%';}
function pctWidth(v){return clamp(v,0,100).toFixed(2)+'%'}
function updateUI(){const s=replayActive?(replayRecords[replayIndex]||state):state,a=getAero(s),agl=Math.max(0,s.agl),speed=Math.hypot(s.vx-a.atm.wind,s.vy-a.atm.northWind,s.vz),ff=cfg.fuelMass>0?s.fuel/cfg.fuelMass:0;
 $('missionTime').textContent='T+ '+ftime(s.t);$('stageBadge').textContent=({entry:'ATMOSPHERIC ENTRY',chute:'PARACHUTE DESCENT',powered:'POWERED DESCENT',landed:'TOUCHDOWN',crashed:'MISSION FAILED'})[s.stage];$('stageBadge').className='tag '+(replayActive?'warn':ended?(s.stage==='landed'?'good':'fail'):s.stage==='powered'?'warn':'');
 $('hudAlt').innerHTML=agl>=1000?`${fmt(agl/1000,2)} <small>km</small>`:`${fmt(agl,1)} <small>m</small>`;
 $('hudVertical').textContent='V/S '+signed(s.vz,1)+' m/s';$('hudSpeed').innerHTML=`${fmt(Math.hypot(s.vx,s.vy))} <small>m/s</small>`;$('hudMach').textContent='MACH '+fmt(a.mach,2);
 $('hudQ').textContent=a.q>=1000?fmt(a.q/1000,2)+' kPa':fmt(a.q)+' Pa';$('hudHeat').textContent=a.heat>=1e6?fmt(a.heat/1e6,2)+' MW/m²':fmt(a.heat/1000)+' kW/m²';$('hudRange').textContent=signed((s.x-cfg.targetX)/1000,1)+' km';$('hudFuel').textContent=fmt(ff*100)+'%';
 $('metricMass').textContent=fmt(mass(s));$('metricVx').textContent=signed(s.vx);$('metricVz').textContent=signed(s.vz);$('metricMach').textContent=fmt(a.mach,2);$('metricRho').textContent=a.atm.rho<.001?a.atm.rho.toExponential(2):fmt(a.atm.rho,4);$('metricG').textContent=fmt(s.gLoad||0,2);$('metricThrust').textContent=fmt((s.thrust||0)/1000,1);$('metricTarget').textContent=fmt((cfg.targetX-s.x)/1000,1);
 const twr=cfg.thrustKN*1000*cfg.engineEfficiency*s.engineHealth/(Math.max(1,mass(s))*cfg.gravity),aBrake=cfg.thrustKN*1000*cfg.engineEfficiency*s.engineHealth/Math.max(1,mass(s))-cfg.gravity;
 $('metricTwr').textContent=fmt(twr,2);$('metricStop').textContent=aBrake>0?fmt(Math.max(0,-s.vz)**2/(2*aBrake)): '∞';
 const qAtt=s.qRot||[1,0,0,0],qw=qAtt[0],qx=qAtt[1],qy=qAtt[2],qz=qAtt[3];
 const eulerRoll=Math.atan2(2*(qw*qx+qy*qz),1-2*(qx*qx+qy*qy))*180/Math.PI;
 const eulerPitch=Math.asin(clamp(2*(qw*qy-qz*qx),-1,1))*180/Math.PI;
 const eulerYaw=Math.atan2(2*(qw*qz+qx*qy),1-2*(qy*qy+qz*qz))*180/Math.PI;
 const values3=[['stateX',s.x],['stateY',s.y],['stateZ',s.z],['stateVx',s.vx],['stateVy',s.vy],['stateVz',s.vz],['stateQ0',qw],['stateQ1',qx],['stateQ2',qy],['stateQ3',qz],['stateRoll',eulerRoll],['statePitch',eulerPitch],['stateYaw',eulerYaw],['stateP',s.omega?.[0]*180/Math.PI],['stateQ',s.omega?.[1]*180/Math.PI],['stateR',s.omega?.[2]*180/Math.PI],['stateMx',s.attitudeTorque?.[0]],['stateMy',s.attitudeTorque?.[1]],['stateMz',s.attitudeTorque?.[2]]];
 for(const [id,v] of values3){const el=$(id);if(el)el.textContent=fmt(v,id.startsWith('stateQ')&&!['stateQ'].includes(id)?4:(id==='stateX'||id==='stateY'||id==='stateZ'?0:1));}
 $('metricCrossrange').textContent=signed(s.y-cfg.targetY,0);$('metricVy').textContent=signed(s.vy,1);$('metricAttitude').textContent=fmt(s.tilt??0,1);$('metricOmega').textContent=fmt(s.angularRate??0,2);$('metricPointing').textContent=fmt(s.pointingError??0,1);$('metricGimbal').textContent=fmt(Math.hypot(...(s.gimbal||[0,0]))*180/Math.PI,1);
  $('metricBeta').textContent=fmt(mass(s)/(Math.PI*cfg.diameter**2/4*cfg.entryCd));$('metricSlope').textContent=fmt(surfaceSlope(s.x,s.y),1);
 $('fuelPct').textContent=fmt(ff*100,1)+'%';$('fuelMeter').style.width=pctWidth(ff*100);$('peakHeatValue').textContent=fmt(s.peakHeat/1e6,2)+' MW/m²';$('heatMeter').style.width=pctWidth(s.peakHeat/(cfg.maxFlux*1e6)*100);$('peakQValue').textContent=fmt(s.peakQ)+' Pa';$('qMeter').style.width=pctWidth(s.peakQ/Math.max(cfg.chuteMaxQ,500)*100);
 $('shieldStatus').textContent=s.shield?'Attached':'Jettisoned';$('chuteStatus').textContent=s.chute?'Deployed':s.backshell?'Packed':'Released';$('backshellStatus').textContent=s.backshell?'Attached':'Separated';$('legsStatus').textContent=s.legs?'Deployed':'Stowed';$('engineStatus').textContent=s.engine?(s.fuel>0?(s.t<s.engineReadyAt?'Ignition delay':fmt(s.throttle*100)+'% thrust'):'OUT OF FUEL'):'Standby';$('controlMode').textContent=cfg.guidance==='manual'?'MANUAL':cfg.guidance==='custom'?'CUSTOM':'AUTO';
 $('healthEngine').textContent=fmt(s.engineHealth*100)+'%';$('healthShield').textContent=fmt(s.tpsHealth*100)+'%';$('healthChute').textContent=fmt((s.chuteFill||0)*100)+'%';$('healthNav').textContent=s.blackoutUntil>s.t?'BLACKOUT':cfg.navAltNoise||cfg.navVelNoise||cfg.navPosNoise||cfg.navAltBias?'NOISY':'Healthy';
 if(!replayActive){$('replayTime').textContent='T+ '+ftime(s.t);}else {$('replayTime').textContent='T+ '+ftime(replayRecords[replayIndex]?.t||0);}

 const advisory=$('flightAdvisory');let risk='',kind='ok';if(replayActive){risk='FLIGHT REPLAY · recorded state at T+ '+ftime(s.t);kind='ok';}else if(ended){risk=s.reason;kind=s.stage==='landed'?'ok':'bad';}else if(s.blackoutUntil>s.t){risk='Radar blackout · guidance on frozen navigation estimate';kind='bad';}else if(s.engineHealth<.72){risk='Engine-out anomaly · effective thrust '+fmt(s.engineHealth*100)+'%';kind='bad';}else if(s.tpsHealth<.16){risk='TPS reserve very low';kind='bad';}else if(s.agl<5000&&s.stage==='entry'){risk='WARNING · No parachute and low altitude';kind='bad';}else if(s.stage==='powered'&&s.fuel<cfg.fuelMass*.14){risk='Fuel reserve critical · monitor descent rate';kind='bad';}else if(a.heat>cfg.maxFlux*1e6){risk='Heat-shield thermal limit exceeded';kind='bad';}else if(s.angularRate>cfg.touchdownRateMax*2&&s.stage==='powered'){risk='High body rate '+fmt(s.angularRate,1)+'°/s · touchdown stability risk';kind='bad';}else if(s.peakG>12){risk='High deceleration · structural risk';kind='bad';}else if(s.stage==='powered'){risk='Powered descent: V/S '+signed(s.vz,1)+' m/s · throttle '+fmt(s.throttle*100)+'%';kind='ok';}else if(s.stage==='chute'){risk='Parachute descent · q '+fmt(a.q)+' Pa · Mach '+fmt(a.mach,2);kind='ok';}else{risk='Entry interface · peak heating '+fmt(s.peakHeat/1e6,2)+' MW/m²';kind='ok';}advisory.className='risk '+kind;advisory.textContent=risk;
 let idx=s.stage==='entry'?0:s.stage==='chute'?(s.shield?1:2):s.stage==='powered'?3:4;
 document.querySelectorAll('.phase').forEach((el,i)=>{el.className='phase'+(i===idx?' active':i<idx?' done':'');});
 $('sensorBadge').textContent=ended?(s.stage==='landed'?'LANDING SAFE':'LOSS OF VEHICLE'):(kind==='bad'?'ALERT':'NOMINAL');$('sensorBadge').className='tag '+(kind==='bad'?'fail':'good');$('guidanceDesc').textContent=doc[cfg.guidance];$('craftName').textContent=cfg.vehicleName;
 $('chuteBtn').disabled=s.chute||!s.backshell||ended;$('shieldBtn').disabled=!s.shield||ended;$('backshellBtn').disabled=!s.backshell||ended;$('legsBtn').disabled=s.legs||ended;
}
function toast(msg){let el=$('toast');el.textContent=msg;el.className='toast show';clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.className='toast',2600)}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function downloadBlob(filename,content,type='application/octet-stream'){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportCsv(){const keys=['t','x','y','z','agl','vx','vy','vz','tilt','angularRate','pointingError','omegaX','omegaY','omegaZ','quatW','quatX','quatY','quatZ','gimbalX','gimbalY','speed','q','heat','fuel','g','stage','throttle','chuteFill','engineHealth','tpsHealth','navTargetX','navTargetY'];const lines=[keys.join(','),...samples.map(s=>keys.map(k=>typeof (k.startsWith('omega')?s.omega?.[{omegaX:0,omegaY:1,omegaZ:2}[k]]:k.startsWith('quat')?s.qRot?.[{quatW:0,quatX:1,quatY:2,quatZ:3}[k]]:k.startsWith('gimbal')?s.gimbal?.[{gimbalX:0,gimbalY:1}[k]]:s[k])==='number'?Number(k.startsWith('omega')?s.omega?.[{omegaX:0,omegaY:1,omegaZ:2}[k]]:k.startsWith('quat')?s.qRot?.[{quatW:0,quatX:1,quatY:2,quatZ:3}[k]]:k.startsWith('gimbal')?s.gimbal?.[{gimbalX:0,gimbalY:1}[k]]:s[k]).toFixed(7):(s[k]??'')).join(','))];downloadBlob('ares_edl_trajectory.csv',lines.join('\n'),'text/csv');}
function exportJson(){downloadBlob('ares_edl_flightlog.json',JSON.stringify({mission:scenarios[selectedScenario].name,configuration:cfg,outcome:state.reason||'In progress',peakHeatFlux:state.peakHeat,peakQ:state.peakQ,peakG:state.peakG,events,samples,monteCarlo:batchRecords},null,2),'application/json');}
function exportReport(){const s=state,err=Math.hypot(s.x-cfg.targetX,s.y-cfg.targetY),impact=s.impact;const rows=[['Mission',scenarios[selectedScenario].name],['Outcome',s.reason||'Mission in progress'],['Time since entry',fmt(s.t,1)+' s'],['Peak deceleration',fmt(s.peakG,2)+' g'],['Peak dynamic pressure',fmt(s.peakQ)+' Pa'],['Peak heating rate',fmt(s.peakHeat/1e6,3)+' MW/m²'],['Remaining propellant',fmt(s.fuel,2)+' kg'],['Target landing error',fmt(err/1000,3)+' km'],['Impact vertical velocity',impact?fmt(impact.vz,2)+' m/s':'Not yet landed'],['Impact horizontal velocity',impact?fmt(Math.hypot(impact.vx,impact.vy),2)+' m/s':'Not yet landed'],['Impact attitude tilt',impact?fmt(impact.tilt,2)+'°':'Not yet landed'],['Impact body angular rate',impact?fmt(impact.angularRate,2)+'°/s':'Not yet landed']];let html=`<!doctype html><html lang="en"><meta charset="utf-8"><title>ARES EDL Mission Report</title><style>body{font:15px system-ui;max-width:950px;margin:40px auto;padding:0 20px;color:#25364a}h1{border-bottom:3px solid #d17140;padding-bottom:16px}h2{color:#974e30}table{width:100%;border-collapse:collapse}td,th{padding:10px;text-align:left;border-bottom:1px solid #ddd}th{background:#f6e9db}small{color:#6f7b87}
/* Real-time 3D renderer and responsive cinematic controls */
#scene3d{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0;pointer-events:none;background:#322825}
#scene{position:relative;z-index:1} .scene-hud{z-index:2}
.visual-toolbar{display:flex;gap:9px;align-items:center;flex-wrap:wrap;padding:9px 11px;margin:7px 0 11px;background:#162335;border:1px solid #35475a;border-radius:9px;font-size:10px;color:#adbdc9}
.visual-toolbar .render-status{font:800 10px ui-monospace,monospace;color:#a5edcf;letter-spacing:.3px;margin-right:auto}
.visual-toolbar label{display:flex;align-items:center;gap:6px;font-size:10px;font-weight:800;white-space:nowrap}
.visual-toolbar select{max-width:156px;font-size:10px;padding:5px;border-radius:6px}
.visual-toolbar .visual-check input{accent-color:#f59562}
.visual-toolbar .btn.small{padding:5px 8px;font-size:10px}
.visual-toolbar .visual-hint{font-size:9px;color:#8296a9}
#scenePanel:fullscreen,#scenePanel:-webkit-full-screen{width:100vw;height:100dvh;border-radius:0}
#scenePanel:fullscreen #scene,#scenePanel:-webkit-full-screen #scene{width:100%;height:100dvh;max-height:unset}
@media(max-width:620px){.visual-toolbar{gap:7px}.visual-toolbar .render-status{flex-basis:100%}.visual-toolbar .visual-hint{display:none}.visual-toolbar label{font-size:9px}}
</style><h1>ARES EDL · Mission analysis report</h1><p>Generated ${new Date().toLocaleString()} · Educational point-mass EDL simulator</p><h2>Summary</h2><table>${rows.map(r=>`<tr><th>${escapeHtml(r[0])}</th><td>${escapeHtml(r[1])}</td></tr>`).join('')}</table><h2>Timeline</h2><table><tr><th>Time</th><th>Event</th></tr>${events.map(e=>`<tr><td>${escapeHtml(ftime(e.t))}</td><td>${escapeHtml(e.message)}</td></tr>`).join('')}</table><h2>Flight configuration</h2><table>${Object.entries(cfg).map(([k,v])=>`<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</table><p><small>Model limitations: 2-DOF point-mass; approximate aero/thermal environment. Not flight-qualified.</small></p></html>`;downloadBlob('ares_edl_mission_report.html',html,'text/html');}
function compileAndSave(){const v=validate(draft);if(v.errs.length){toast(v.errs[0]);return;}try{localStorage.setItem('ARES_EDL_v3',JSON.stringify({draft,selectedScenario,codeDraft}));toast('Configuration saved in this browser');}catch{toast('Browser storage not available');}}
function loadStored(){
 for(const key of ['ARES_EDL_v3','ARES_EDL_v2']){
  try{
   const data=JSON.parse(localStorage.getItem(key));
   if(!data?.draft)continue;
   const saved={...defaultConfig,...data.draft};
   if(validate(saved).errs.length)continue;
   draft=saved;
   if(Object.hasOwn(scenarios,data.selectedScenario))selectedScenario=data.selectedScenario;
   codeDraft=typeof data.codeDraft==='string'?data.codeDraft:codeDraft;
   $('scenario').value=selectedScenario;
   $('guidance').value=draft.guidance;
   $('autostage').checked=draft.autoStage;
   return true;
  }catch{}
 }
 return false;
}
function resizeCanvas(c,context){const box=c.getBoundingClientRect();if(!box.width||!box.height)return{w:1,h:1};const dpr=Math.min(window.devicePixelRatio||1,2);const w=Math.max(1,Math.round(box.width)),h=Math.max(1,Math.round(box.height));if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}context.setTransform(dpr,0,0,dpr,0,0);return {w,h};}
function poly(c,pts){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();}
function rgba(r,g,b,a){return `rgba(${r|0},${g|0},${b|0},${a})`}
function mix(a,b,t){return [lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];}
function backdrop(c,w,h,s,time){let hgt=Math.max(0,s.agl),density=clamp((95000-hgt)/95000,0,1),day=clamp((60000-hgt)/80000,0,1);let dust=cfg.dust,skyTop=mix([4,10,24],[63+65*dust,81-8*dust,96-36*dust],day),skyMid=mix([9,17,36],[143+52*dust,104+18*dust,92-20*dust],day),skyBot=mix([39,33,43],[201+38*dust,133+30*dust,95+9*dust],day);
 if(currentView==='map')return;
 const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,rgba(...skyTop,1));grad.addColorStop(.57,rgba(...skyMid,1));grad.addColorStop(1,rgba(...skyBot,1));c.fillStyle=grad;c.fillRect(0,0,w,h);
 if(hgt>40000){for(let st of stars){let alpha=clamp((hgt-25000)/65000,0,.92)*st.a;c.fillStyle=`rgba(230,240,255,${alpha})`;c.beginPath();c.arc(st.x*w,st.y*h,st.r,0,Math.PI*2);c.fill();}}
 let sunX=w*.81,sunY=h*.24;let glow=c.createRadialGradient(sunX,sunY,5,sunX,sunY,w*.53);glow.addColorStop(0,rgba(255,205,143,.22+day*.12));glow.addColorStop(.18,rgba(242,164,102,.08));glow.addColorStop(1,'rgba(255,150,90,0)');c.fillStyle=glow;c.fillRect(0,0,w,h);
 c.save();c.globalAlpha=.2+.4*day;c.fillStyle='#ffe9c5';c.shadowColor='#ffcf92';c.shadowBlur=29;c.beginPath();c.arc(sunX,sunY,Math.min(18,w*.019),0,Math.PI*2);c.fill();c.restore();
 const haze=c.createLinearGradient(0,h*.45,0,h);haze.addColorStop(0,'rgba(224,133,88,0)');haze.addColorStop(.8,rgba(234,143,94,.06+dust*.15));haze.addColorStop(1,rgba(210,117,70,.15+dust*.23));c.fillStyle=haze;c.fillRect(0,h*.4,w,h*.6);
 if(hgt>50000){c.save();c.globalAlpha=clamp((hgt-50000)/80000,0,.75);let grd=c.createRadialGradient(w*.55,h*2.8,h*.2,w*.55,h*2.8,h*2.5);grd.addColorStop(0,'#a86442');grd.addColorStop(.89,'#743722');grd.addColorStop(.99,'#d38b61');grd.addColorStop(1,'#8d6e78');c.fillStyle=grd;c.beginPath();c.arc(w*.55,h*2.8,h*2.5,0,Math.PI*2);c.fill();c.restore();}
}
function land(c,w,h,s,time){let hgt=Math.max(0,s.agl),low=clamp((23000-hgt)/20000,0,1),horY=lerp(h*.86,h*.60,low),drift=s.x/1700;
 // A layered, depth-ordered desert panorama with dynamic parallax.
 for(let layer=0;layer<4;layer++){let depth=layer/3,baseY=horY+depth*h*.09,amp=(12+27*depth)*(0.3+cfg.terrainRoughness);const pts=[[0,h]];
 pts.length=0;pts.push([0,h]);for(let x=-30;x<=w+50;x+=12){let world=(x-w*.5)*(1.1-depth*.23)+(s.x/(6000*(1+depth*1.7)))*30;let n=.5*Math.sin(world*.018+layer*1.2)+.27*Math.sin(world*.041+layer*5.4)+.26*(noise(world*.02+layer*30)-.5);let y=baseY-n*amp;pts.push([x,y]);}pts.push([w,h]);poly(c,pts);c.fillStyle=[rgba(85,55,60,.38),rgba(111,62,56,.7),rgba(152,80,61,.93),rgba(163,78,50,1)][layer];c.fill();}
 const gg=c.createLinearGradient(0,horY,0,h);gg.addColorStop(0,rgba(177,93,61,.0));gg.addColorStop(.45,rgba(165,84,52,.75));gg.addColorStop(1,rgba(64,38,38,.92));c.fillStyle=gg;c.fillRect(0,horY,w,h-horY);
 // Perspective terrain rays and surface scree. The pattern flows with downrange motion.
 let groundY=Math.min(h*1.18,h*.49+(Math.max(1,Math.log10(hgt+1))*h*.21));if(hgt<2000)groundY=lerp(h*.74,h*.99,clamp(hgt/2000,0,1));
 const nRows=12;for(let i=0;i<nRows;i++){let z=i/(nRows-1),y=horY+(h-horY)*Math.pow(z,1.65);let alpha=.035+z*.12;c.strokeStyle=rgba(246,169,112,alpha);c.lineWidth=1+z*.7;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
 const rockAlpha=clamp((27000-hgt)/25000,0,1);for(let i=0;i<100;i++){let p=(seeded(i*7+19)),distance=(p*.96+.02),y=horY+(h-horY)*Math.pow(distance,1.45);let shift=(s.x*.002*(.1+distance*2)+(i*97))% (w+140);if(shift<0)shift+=w+140;const x=shift-70,sz=(1+distance*7)*(0.2+seeded(i+13));c.fillStyle=rgba(59+60*distance,37+21*distance,35,rockAlpha*(.16+distance*.43));c.beginPath();c.ellipse(x,y,sz*1.7,sz*.47,0,0,Math.PI*2);c.fill();c.fillStyle=rgba(226,151,102,rockAlpha*distance*.26);c.beginPath();c.moveTo(x-sz,y);c.lineTo(x+sz*.3,y-sz*.52);c.lineTo(x+sz,y);c.fill();}
 // Sand gusts intensify near ground and in dusty weather.
 for(let j=0;j<20;j++){let u=seeded(j*13+2),v=seeded(j*27+29),yy=horY+(h-horY)*v,x=((u*w+time*(25+cfg.wind*.8)*(1+v))%(w+200)+w+200)%(w+200)-100;c.strokeStyle=rgba(244,195,140,.025+cfg.dust*.09*v);c.lineWidth=1+v*1.8;c.beginPath();c.moveTo(x,yy);c.lineTo(x+25+v*65,yy-6*v);c.stroke();}
 return {horizon:horY,groundY};}
function drawReticle(c,x,y,scale=1){c.save();c.strokeStyle='rgba(236,245,241,.55)';c.lineWidth=1.2;c.setLineDash([4,4]);c.beginPath();c.ellipse(x,y,24*scale,8*scale,0,0,Math.PI*2);c.stroke();c.setLineDash([]);c.beginPath();c.moveTo(x-36*scale,y);c.lineTo(x+36*scale,y);c.moveTo(x,y-16*scale);c.lineTo(x,y+16*scale);c.stroke();c.restore();}
function drawParachute(c,x,y,scale,time){c.save();c.translate(x,y);c.scale(scale,scale);const sway=Math.sin(time*.38)*4;c.translate(sway,0);
 const g=c.createLinearGradient(-90,-150,80,-40);g.addColorStop(0,'#f8d7a4');g.addColorStop(.3,'#dc9d73');g.addColorStop(.75,'#edc9a8');g.addColorStop(1,'#a95f4a');c.fillStyle=g;c.beginPath();c.moveTo(-87,-60);c.bezierCurveTo(-87,-160,-37,-193,0,-192);c.bezierCurveTo(44,-194,95,-154,91,-60);c.bezierCurveTo(53,-75,37,-73,0,-62);c.bezierCurveTo(-42,-75,-60,-78,-87,-60);c.fill();c.strokeStyle='#ffe8ca';c.lineWidth=1.8;c.stroke();
 for(let i=-3;i<=3;i++){let xx=i*23;c.beginPath();c.moveTo(xx*.94,-60-Math.abs(i)*3);c.bezierCurveTo(xx*1.25,-109,xx*.85,-164,0,-192);c.strokeStyle=i%2?'rgba(117,58,46,.5)':'rgba(255,241,210,.5)';c.lineWidth=1.5;c.stroke();}
 for(let i=-3;i<=3;i++){c.strokeStyle='rgba(228,215,203,.7)';c.lineWidth=.8;c.beginPath();c.moveTo(i*28,-67);c.lineTo(i*4,48);c.stroke();}c.restore();}
function drawCraft(c,x,y,scale,s,time,view){c.save();c.translate(x,y);c.scale(scale,scale);const isEntry=s.shield,bank=s.bank||0,heatNorm=clamp((s.heatFlux||0)/1.2e6,0,1.2),thr=s.throttle||0;const axis=quatRotate(s.qRot||[1,0,0,0],[0,0,1]);const pitch=Math.atan2(axis[0],Math.max(.001,axis[2]))*180/Math.PI;c.rotate(-pitch*Math.PI/180*.65);
 if(s.chute)drawParachute(c,0,-62,1,time);
 if(s.engine&&thr>.01){const length=50+thr*105;const g=c.createRadialGradient(0,56,3,0,65,65);g.addColorStop(0,'rgba(160,225,255,.9)');g.addColorStop(.34,'rgba(89,179,255,.65)');g.addColorStop(.75,'rgba(252,159,85,.22)');g.addColorStop(1,'rgba(248,113,51,0)');c.save();c.globalAlpha=.8;c.fillStyle=g;c.beginPath();c.ellipse(0,55+length*.45,49,55+length*.45,0,0,Math.PI*2);c.fill();c.restore();
 for(let i=-2;i<=2;i++){const len=length*(.67+seeded(i+Math.floor(time*20))*.4);const gx=i*13;let flame=c.createLinearGradient(gx,35,gx,40+len);flame.addColorStop(0,'#d9f7ff');flame.addColorStop(.25,'#70d5f7');flame.addColorStop(.65,'#ec9e62');flame.addColorStop(1,'rgba(237,119,54,0)');c.fillStyle=flame;c.beginPath();c.moveTo(gx-9,39);c.quadraticCurveTo(gx-10,70+len*.5,gx+(seeded(i+22)-.5)*16,39+len);c.quadraticCurveTo(gx+10,70+len*.5,gx+9,39);c.fill();}}
 if(s.legs){c.strokeStyle='#d3ddd9';c.lineWidth=5;c.lineCap='round';for(let sign of [-1,1]){c.beginPath();c.moveTo(sign*32,16);c.lineTo(sign*72,60);c.lineTo(sign*92,64);c.stroke();c.strokeStyle='#455f70';c.lineWidth=7;c.beginPath();c.moveTo(sign*69,62);c.lineTo(sign*97,62);c.stroke();c.strokeStyle='#a3aeb2';c.lineWidth=4;}}
 if(isEntry){ // blunt body heatshield + aeroshell, layered rim, thermal tiles and plasma shock
 if(heatNorm>.04){c.save();let rad=c.createRadialGradient(0,42,6,0,42,80+heatNorm*30);rad.addColorStop(0,rgba(255,242,177,.56*heatNorm));rad.addColorStop(.48,rgba(255,111,57,.43*heatNorm));rad.addColorStop(1,'rgba(226,74,23,0)');c.fillStyle=rad;c.beginPath();c.arc(0,40,110+heatNorm*25,0,Math.PI*2);c.fill();c.strokeStyle=rgba(255,194,114,heatNorm*.7);c.lineWidth=6+heatNorm*6;c.beginPath();c.ellipse(0,29,78,57,0,0,Math.PI);c.stroke();c.restore();}
 let bodyGrad=c.createLinearGradient(-60,-35,62,48);bodyGrad.addColorStop(0,'#f1e3cf');bodyGrad.addColorStop(.4,'#b9aca0');bodyGrad.addColorStop(.82,'#7d8a94');bodyGrad.addColorStop(1,'#364454');c.fillStyle=bodyGrad;c.beginPath();c.moveTo(-47,-36);c.quadraticCurveTo(0,-52,47,-36);c.lineTo(66,20);c.quadraticCurveTo(0,50,-66,20);c.closePath();c.fill();c.strokeStyle='#f4dfcb';c.lineWidth=2;c.stroke();
 const shieldGrad=c.createLinearGradient(-67,15,64,51);shieldGrad.addColorStop(0,'#ad6548');shieldGrad.addColorStop(.45,heatNorm>.3?'#ffbf77':'#915d48');shieldGrad.addColorStop(1,'#563d40');c.fillStyle=shieldGrad;c.beginPath();c.ellipse(0,27,68,18,0,0,Math.PI*2);c.fill();c.strokeStyle='#eeb48d';c.lineWidth=3;c.stroke();
 for(let i=-4;i<=4;i++){c.strokeStyle='rgba(54,37,40,.4)';c.lineWidth=1;c.beginPath();c.moveTo(i*12,14);c.lineTo(i*13,36);c.stroke();}
 c.fillStyle='#343f4b';c.fillRect(-15,-39,30,12);c.fillStyle='#a5d5e8';c.fillRect(-8,-38,16,7);
 }else{ // mechanical landing vehicle with foil layers, thruster bells, avionics, camera and panels
 const g=c.createLinearGradient(-44,-24,57,31);g.addColorStop(0,'#f9eee0');g.addColorStop(.28,'#e0b78c');g.addColorStop(.6,'#b6b6ac');g.addColorStop(1,'#455a67');c.fillStyle=g;poly(c,[[-36,-36],[34,-36],[45,20],[23,40],[-22,40],[-45,20]]);c.fill();c.strokeStyle='#f9dabb';c.lineWidth=2;c.stroke();
 c.fillStyle='#20364b';c.fillRect(-29,-29,58,32);c.fillStyle='#d8cab5';c.fillRect(-25,-26,19,26);c.fillRect(6,-26,19,26);for(let i=0;i<4;i++){c.strokeStyle='rgba(39,56,62,.7)';c.lineWidth=1;c.beginPath();c.moveTo(-25+i*6,-26);c.lineTo(-25+i*6,0);c.moveTo(6+i*6,-26);c.lineTo(6+i*6,0);c.stroke();}
 c.fillStyle='#697888';c.fillRect(-23,6,46,19);c.fillStyle='#e3c68c';c.fillRect(-18,9,36,11);c.strokeStyle='#8293a0';c.lineWidth=2;c.strokeRect(-18,9,36,11);
 c.fillStyle='#a1aebc';c.fillRect(-55,-17,12,22);c.fillRect(43,-17,12,22);c.fillStyle='#1b2635';c.fillRect(-53,-14,8,8);c.fillRect(45,-14,8,8);c.fillStyle='#bfdbea';c.beginPath();c.arc(0,-41,12,0,Math.PI*2);c.fill();c.fillStyle='#3c607b';c.beginPath();c.arc(0,-41,7,0,Math.PI*2);c.fill();
 for(let dx of [-25,0,25]){c.fillStyle='#182737';c.beginPath();c.ellipse(dx,41,9,7,0,0,Math.PI*2);c.fill();c.strokeStyle='#8dabb5';c.lineWidth=1.5;c.stroke();}
 }
 c.restore();}
function drawParticles(c,w,h,s,time,cx,cy,scale){const heat=clamp((s.heatFlux||0)/1e6,0,1.6),thr=s.throttle||0;if(s.shield&&heat>.06){for(let i=0;i<55;i++){let t=(i*1.37+time*(.6+heat))%1,rx=(seeded(i*7+3)-.5)*160*(1+t),ry=65+ t*(75+heat*135);c.fillStyle=i%3?rgba(255,124,63,heat*(1-t)*.47):rgba(255,221,121,heat*(1-t)*.8);c.beginPath();c.ellipse(cx+rx*scale,cy+ry*scale,1+3*t,7+12*t,.2,0,Math.PI*2);c.fill();}}
 if(s.engine&&s.agl<900&&thr>.08){let intensity=(1-s.agl/900)*thr;for(let i=0;i<75;i++){let angle=seeded(i*11)*Math.PI*2,dist=(seeded(i*51)+time*.24)%1,size=1+5*dist;let x=cx+Math.cos(angle)*dist*230,y=h*.87+(seeded(i*17)-.5)*20-Math.sin(dist*Math.PI)*45;c.fillStyle=rgba(231,176,123,intensity*(1-dist)*.22);c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();}}
}
function drawMapView(c,w,h,s){c.fillStyle='#101d2b';c.fillRect(0,0,w,h);c.save();c.strokeStyle='#294158';c.lineWidth=1;for(let i=0;i<=16;i++){let x=i*w/16;c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke();}for(let i=0;i<=10;i++){let y=i*h/10;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}c.restore();
 const minX=Math.min(cfg.targetX-cfg.initialRange-35000,...samples.map(p=>p.x))-50000,maxX=Math.max(cfg.targetX+150000,...samples.map(p=>p.x))+30000;const xmin=Math.min(minX,s.x-25000),xmax=Math.max(maxX,s.x+25000);const zmax=Math.max(cfg.initialAltitude*.98,s.z*1.2,10000);const xx=x=>45+(x-xmin)/(xmax-xmin)*(w-90),yy=z=>h-45-clamp(z/zmax,0,1)*(h-90);
 c.fillStyle='#df9b67';c.beginPath();for(let i=0;i<=100;i++){const x=lerp(xmin,xmax,i/100),y=yy(terrainAt(x));if(!i)c.moveTo(xx(x),y);else c.lineTo(xx(x),y);}c.lineTo(w,h);c.lineTo(0,h);c.fill();c.strokeStyle='#f5c490';c.lineWidth=1.5;c.stroke();
 c.strokeStyle='#74d4c5';c.lineWidth=2.5;c.beginPath();samples.forEach((p,i)=>{if(!i)c.moveTo(xx(p.x),yy(p.z));else c.lineTo(xx(p.x),yy(p.z));});c.stroke();
 c.fillStyle='#fdbd78';c.beginPath();c.arc(xx(cfg.targetX),yy(terrainAt(cfg.targetX)),5,0,Math.PI*2);c.fill();c.strokeStyle='#ffdcaa';c.setLineDash([5,6]);c.beginPath();c.moveTo(xx(cfg.targetX),20);c.lineTo(xx(cfg.targetX),h-38);c.stroke();c.setLineDash([]);c.fillStyle='#dff4fa';c.beginPath();c.arc(xx(s.x),yy(s.z),7,0,Math.PI*2);c.fill();c.font='bold 12px system-ui';c.fillStyle='#f1d6c5';c.fillText('TARGET',xx(cfg.targetX)+10,h-51);c.fillText('LIVE TRAJECTORY',30,38);c.fillText('ALTITUDE / DOWNRANGE',30,h-17);
}
let cameraAz=2.16,cameraEl=.28,cameraZoom=1;
function renderRigid3D(c,w,h,s,time){
 backdrop(c,w,h,s,time);
 const cx=w*.50,cy=h*.49,sca=Math.min(w,h)*.069*cameraZoom;
 const right=[-Math.sin(cameraAz),Math.cos(cameraAz),0],camUp=[-Math.sin(cameraEl)*Math.cos(cameraAz),-Math.sin(cameraEl)*Math.sin(cameraAz),Math.cos(cameraEl)],camF=[Math.cos(cameraEl)*Math.cos(cameraAz),Math.cos(cameraEl)*Math.sin(cameraAz),Math.sin(cameraEl)];
 const projected=v=>[cx+dot3(v,right)*sca,cy-dot3(v,camUp)*sca,dot3(v,camF)];
 const pr=p=>projected(quatRotate(s.qRot||[1,0,0,0],p));
 const line=(a,b,color,width=1)=>{const p=pr(a),r=pr(b);c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(p[0],p[1]);c.lineTo(r[0],r[1]);c.stroke();};
 // Illustrative surface grid at a capped distance; this visual deliberately does not imply a linear altitude scale.
 const g=Math.min(Math.max(0,s.agl),10);let gridY=h*.77;
 if(s.agl<60000){c.save();c.globalAlpha=clamp((60000-s.agl)/60000,0,.5)*.55;c.strokeStyle='#f7b587';c.lineWidth=.8;
 for(let j=-8;j<=8;j++){let x=cx+j*w*.064;c.beginPath();c.moveTo(x,gridY);c.lineTo(cx+(x-cx)*1.75,h*.99);c.stroke();}
 for(let j=1;j<=7;j++){let y=gridY+(h-gridY)*j*j/50;c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}c.restore();}
 // Stage-surface mesh: body coordinates measured in metres; +Z is the nozzle-to-nose axis.
 const r=s.shield?2.15:1.10,rBack=s.shield?1.35:.95,zLow=-1.25,zHigh=s.shield?1.35:1.6,N=14;
 let faces=[];for(let i=0;i<N;i++){let t=2*Math.PI*i/N,t2=2*Math.PI*(i+1)/N;
 const quad=[[rBack*Math.cos(t),rBack*Math.sin(t),zLow],[rBack*Math.cos(t2),rBack*Math.sin(t2),zLow],[r*Math.cos(t2),r*Math.sin(t2),zHigh],[r*Math.cos(t),r*Math.sin(t),zHigh]];
 let m=quad.map(pr),avg=m.reduce((a,p)=>a+p[2],0)/4;
 faces.push({avg,points:m,fill:s.shield?`hsl(${20+i%2*4} 34% ${25+Math.round(18*(.5+.5*Math.sin(t-cameraAz)))}%)`:`hsl(${204+i%2*5} 18% ${31+Math.round(14*(.5+.5*Math.sin(t-cameraAz)))}%)`});}
 // Parachute inflated canopy is tethered in body-space, and follows real attitude.
 if(s.chute){let can=pr([0,0,8]);let base=pr([0,0,4]);c.strokeStyle='#e2dbc6';c.lineWidth=1;for(let i=0;i<8;i++){let t=i*Math.PI/4;line([0,0,2.1],[2.8*Math.cos(t),2.8*Math.sin(t),7.4],'#ccbca9',.8);}
 const cap=[];for(let i=0;i<=24;i++){let a=i/24*2*Math.PI;cap.push(pr([3.25*Math.cos(a),3.25*Math.sin(a),7.8]));}faces.push({avg:can[2],points:cap,fill:'rgba(241,191,153,.93)'});}
 if(s.engine&&s.throttle>.01){const l=1+4*s.throttle;const flame0=pr([0,0,zLow]),flameEnd=pr([0,0,zLow-l]);c.strokeStyle='#ffb77f';c.lineWidth=10*s.throttle+2;c.shadowColor='#ff955c';c.shadowBlur=23;c.beginPath();c.moveTo(flame0[0],flame0[1]);c.lineTo(flameEnd[0],flameEnd[1]);c.stroke();c.shadowBlur=0;c.strokeStyle='#b9eeff';c.lineWidth=3;c.stroke();}
 if(s.legs&&!s.shield){for(let i=0;i<4;i++){let a=i*Math.PI/2;line([.9*Math.cos(a),.9*Math.sin(a),-.2],[2.2*Math.cos(a),2.2*Math.sin(a),-2],'#dbe2dd',3);line([1.7*Math.cos(a),1.7*Math.sin(a),-2],[2.7*Math.cos(a),2.7*Math.sin(a),-2.1],'#9eabb5',4);}}
 faces.sort((a,b)=>b.avg-a.avg);
 for(let f of faces){c.beginPath();for(let i=0;i<f.points.length;i++){if(!i)c.moveTo(f.points[i][0],f.points[i][1]);else c.lineTo(f.points[i][0],f.points[i][1]);}c.closePath();c.fillStyle=f.fill;c.fill();c.strokeStyle='#aeb8bf88';c.lineWidth=.85;c.stroke();}
 // Distinctive fore heatshield disk (actual orientation, depth sorted for external view).
 if(s.shield){let front=pr([0,0,zHigh]),normal=quatRotate(s.qRot,[0,0,1]);if(dot3(normal,camF)>0){const poly=[];for(let i=0;i<44;i++){let t=i*Math.PI*2/44;poly.push(pr([r*Math.cos(t),r*Math.sin(t),zHigh]));}c.beginPath();poly.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();let gr=c.createRadialGradient(front[0],front[1],4,front[0],front[1],r*sca);gr.addColorStop(0,'#b58c6f');gr.addColorStop(.75,'#795644');gr.addColorStop(1,'#df8e62');c.fillStyle=gr;c.fill();c.strokeStyle='#efc19b';c.stroke();}}
 // Visible body axes are tied to quaternion; arrows are physical axes, not an artificial HUD rotation.
 const axes=[[3.6,0,0],[0,3.6,0],[0,0,4.4]];['#ff7f71','#80f0b6','#77c8ff'].forEach((color,i)=>{line([0,0,0],axes[i],color,2);let pp=pr(axes[i]);c.fillStyle=color;c.font='bold 11px system-ui';c.fillText(['+X','+Y','+Z'][i],pp[0]+4,pp[1]-4);});
 c.fillStyle='#b8d0e0';c.font='11px ui-monospace,monospace';c.textAlign='left';c.fillText('BODY FRAME · X EAST / Y NORTH / Z THRUST',12,h*.20);c.fillText('ATTITUDE '+fmt(s.tilt??0,1)+'° TILT  ·  ω '+fmt(s.angularRate??0,1)+' °/s',12,h*.20+18);
 c.fillText('AOA '+fmt(getAero(s).alpha,1)+'°    ERROR '+fmt(s.pointingError||0,1)+'°',12,h*.20+36);
 c.fillText('DRAG TO ROTATE CAMERA · SCROLL TO ZOOM',12,h*.20+54);
 c.fillStyle='#f8c39e';c.fillText('3D RIGID BODY VIEW · geometry schematic, not to altitude scale',12,h-87);
}

function renderScene(time){if(!state)return;let {w,h}=resizeCanvas(canvas,ctx),s=replayActive?(replayRecords[replayIndex]||state):state;ctx.save();ctx.clearRect(0,0,w,h);const web3d=!!cine&&currentView!=='map';canvas.style.opacity=web3d?'0':'1';$('scene3d').style.display=web3d?'block':'none';if(web3d){let stamp=performance.now();if(stamp-lastGLFrame>=(window.innerWidth<820?28:15)){cine.render(s,cfg,{az:cameraAz,el:cameraEl,zoom:cameraZoom},time,currentView);lastGLFrame=stamp;}ctx.restore();return;}if(currentView==='map'){drawMapView(ctx,w,h,s);ctx.restore();return;}if(currentView==='orbit3d'){renderRigid3D(ctx,w,h,s,time);ctx.restore();return;}
 backdrop(ctx,w,h,s,time);let grd=land(ctx,w,h,s,time);
 // Subtle cinematic vignetting and camera dust.
 let vig=ctx.createRadialGradient(w*.49,h*.43,w*.12,w*.5,h*.5,w*.77);vig.addColorStop(0,'rgba(0,0,0,0)');vig.addColorStop(1,'rgba(5,8,17,.48)');ctx.fillStyle=vig;ctx.fillRect(0,0,w,h);
 let agl=Math.max(0,s.agl),cx=w*.52,cy=h*.44;let sc=clamp(w/900,.55,1.26);if(currentView==='surface'){cx=w*.56;cy=h*.6;sc*=1.5;}if(s.stage==='entry')sc*=1.05;
 if(agl<1900){let groundY=h*.91;const blur=clamp(agl/800,0,1);let shade=ctx.createRadialGradient(cx,groundY,0,cx,groundY,130+blur*40);shade.addColorStop(0,rgba(36,26,22,(1-blur)*.38));shade.addColorStop(1,'rgba(40,26,21,0)');ctx.fillStyle=shade;ctx.fillRect(cx-180,groundY-32,360,80);drawReticle(ctx,cx,groundY,1.05);ctx.strokeStyle='rgba(241,227,205,.35)';ctx.lineWidth=1;ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(cx+105,cy+32);ctx.lineTo(cx+105,groundY);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#f2d6b4';ctx.font='bold 11px monospace';ctx.fillText(fmt(agl)+' m',cx+116,(cy+groundY)/2);}
 if(agl<70){cy=lerp(h*.72,h*.82,1-clamp(agl/70,0,1));}
 drawParticles(ctx,w,h,s,time,cx,cy,sc);drawCraft(ctx,cx,cy,sc,s,time,currentView);
 // Moving wind and flight path vector indicators.
 ctx.save();ctx.strokeStyle='rgba(240,230,217,.24)';ctx.lineWidth=1;const vNorm=Math.hypot(s.vx,s.vz)||1;const ax=s.vx/vNorm,az=-s.vz/vNorm;ctx.beginPath();ctx.moveTo(cx-ax*25*sc,cy-az*25*sc);ctx.lineTo(cx+ax*88*sc,cy+az*88*sc);ctx.stroke();ctx.restore();
 if(ended&&!replayActive){ctx.fillStyle='rgba(4,11,20,.24)';ctx.fillRect(0,0,w,h);ctx.fillStyle=s.stage==='landed'?'#a0f0d1':'#ffc0b4';ctx.font=`800 ${clamp(w/28,21,35)}px system-ui`;ctx.textAlign='center';ctx.fillText(s.stage==='landed'?'TOUCHDOWN CONFIRMED':'MISSION TERMINATED',w*.5,h*.19);ctx.textAlign='start';}
 if(replayActive){ctx.fillStyle='rgba(4,11,20,.72)';ctx.fillRect(12,h*.14,124,26);ctx.fillStyle='#ffe0a7';ctx.font='bold 11px ui-monospace,monospace';ctx.fillText('REPLAY '+ftime(s.t),20,h*.14+18);}
 ctx.restore();}
function paintGraph(c,can,metric){const {w,h}=resizeCanvas(can,c);c.clearRect(0,0,w,h);let margin={l:44,r:12,t:15,b:28};let plotW=w-margin.l-margin.r,plotH=h-margin.t-margin.b;c.fillStyle='#0c1826';c.fillRect(0,0,w,h);
 const meta={alt:{key:'agl',label:'km',factor:1000},speed:{key:'speed',label:'m/s',factor:1},vz:{key:'vz',label:'m/s',factor:1},q:{key:'q',label:'Pa',factor:1},heat:{key:'heat',label:'MW/m²',factor:1e6},fuel:{key:'fuel',label:'kg',factor:1},g:{key:'g',label:'g',factor:1},throttle:{key:'throttle',label:'throttle %',factor:.01},chuteFill:{key:'chuteFill',label:'inflation %',factor:.01},tpsHealth:{key:'tpsHealth',label:'TPS %',factor:.01},engineHealth:{key:'engineHealth',label:'health %',factor:.01},tilt:{key:'tilt',label:'deg',factor:1},bodyRate:{key:'angularRate',label:'deg/s',factor:1},y:{key:'y',label:'m',factor:1},vy:{key:'vy',label:'m/s',factor:1},pointingError:{key:'pointingError',label:'deg',factor:1}}[metric];
 let data=samples,values=data.map(s=>(s[meta.key]||0)/meta.factor);let ymin=Math.min(0,...values),ymax=Math.max(...values,metric==='alt'?cfg.initialAltitude/1000:0);if(metric==='fuel')ymax=Math.max(1,cfg.fuelMass);if(Math.abs(ymax-ymin)<.1){ymax+=1;ymin-=.2;}let span=ymax-ymin;ymax+=span*.08;ymin-=span*.04;
 const xmax=Math.max(15,state.t*1.04),xs=x=>margin.l+x/xmax*plotW,ys=y=>margin.t+(ymax-y)/(ymax-ymin)*plotH;
 c.strokeStyle='rgba(86,114,137,.3)';c.lineWidth=1;c.font='10px ui-monospace,monospace';c.fillStyle='#89a2b9';for(let i=0;i<=4;i++){let y=margin.t+plotH*i/4;c.beginPath();c.moveTo(margin.l,y);c.lineTo(w-margin.r,y);c.stroke();c.textAlign='right';c.fillText(fmt(lerp(ymax,ymin,i/4),ymax-ymin<5?1:0),margin.l-6,y+3);}
 for(let i=0;i<=4;i++){let x=margin.l+plotW*i/4;c.beginPath();c.moveTo(x,margin.t);c.lineTo(x,h-margin.b);c.stroke();c.textAlign='center';c.fillText(fmt(xmax*i/4),x,h-9);}
 c.save();c.beginPath();c.rect(margin.l,margin.t,plotW,plotH);c.clip();if(data.length>1){c.beginPath();data.forEach((s,i)=>{const x=xs(s.t),y=ys((s[meta.key]||0)/meta.factor);if(i===0)c.moveTo(x,y);else c.lineTo(x,y);});c.strokeStyle='#77dccb';c.lineWidth=2;c.stroke();const last=data[data.length-1];c.fillStyle='#b4f0df';c.beginPath();c.arc(xs(last.t),ys((last[meta.key]||0)/meta.factor),3,0,Math.PI*2);c.fill();}c.restore();c.font='bold 10px system-ui';c.fillStyle='#a0b5ca';c.textAlign='left';c.fillText(meta.label,margin.l+4,11);}
function renderChart(){if(!state)return;paintGraph(cctx,chart,$('chartMetric').value);}
function renderMap(){if(!state)return;const {w,h}=resizeCanvas(map,mctx),c=mctx;c.fillStyle='#0c1826';c.fillRect(0,0,w,h);
 const xs=samples.map(v=>v.x),ys=samples.map(v=>v.y),x0=Math.min(cfg.targetX-cfg.initialRange-1000,cfg.targetX-50000,...xs),x1=Math.max(cfg.targetX+Math.max(50000,cfg.initialRange*.1),...xs);
 const yExtent=Math.max(12000,Math.abs(state.y-cfg.targetY)*1.5,cfg.targetRadius*4,Math.abs(cfg.initialCrossrange-cfg.targetY)*1.2, ...ys.map(y=>Math.abs(y-cfg.targetY)*1.1));
 const yy=y=>h*.5-(y-cfg.targetY)/yExtent*(h*.42),xx=x=>15+(x-x0)/Math.max(1,x1-x0)*(w-30);
 c.strokeStyle='#284258';c.lineWidth=1;for(let j=0;j<=8;j++){const px=15+(w-30)*j/8;c.beginPath();c.moveTo(px,8);c.lineTo(px,h-8);c.stroke();}for(let j=0;j<=4;j++){const py=8+(h-16)*j/4;c.beginPath();c.moveTo(0,py);c.lineTo(w,py);c.stroke();}
 c.fillStyle='rgba(236,167,95,.13)';c.strokeStyle='#f5ae76';c.beginPath();c.ellipse(xx(cfg.targetX),yy(cfg.targetY),Math.max(3,cfg.targetRadius/(x1-x0)*(w-30)),Math.max(3,cfg.targetRadius/yExtent*h*.42),0,0,Math.PI*2);c.fill();c.stroke();
 if(samples.length){c.strokeStyle='#78dfc9';c.lineWidth=2;c.beginPath();samples.forEach((p,i)=>i?c.lineTo(xx(p.x),yy(p.y)):c.moveTo(xx(p.x),yy(p.y)));c.stroke();}
 c.fillStyle='#fcbd81';c.beginPath();c.arc(xx(cfg.targetX),yy(cfg.targetY),5,0,Math.PI*2);c.fill();c.fillStyle='#94ffe3';c.beginPath();c.arc(xx(state.x),yy(state.y),6,0,Math.PI*2);c.fill();
 c.fillStyle='#b7ccdd';c.font='10px system-ui';c.fillText('X / DOWNRANGE →',12,16);c.fillText('Y / CROSSRANGE ↑',12,30);c.textAlign='right';c.fillText('NORTH '+fmt(yExtent/1000,1)+' km',w-8,16);c.textAlign='left';
}
function frame(now){if(batchMode||!state){requestAnimationFrame(frame);return;}if(!lastFrame)lastFrame=now;const elapsed=Math.min((now-lastFrame)/1000,.065);lastFrame=now;
 if(running&&!ended){accum+=elapsed*Number($('speedSelect').value);let n=0;const dt=clamp(1/Math.max(10,cfg.navHz,cfg.controllerHz),.025,.1);while(accum>=dt&&n<550&&!ended){step(dt);accum-=dt;n++;}if(n>=550)accum=0;}
 if(now-lastUi>85){updateUI();lastUi=now;}if(now-lastChart>200){renderChart();renderMap();lastChart=now;}
 renderScene(now/1000);requestAnimationFrame(frame);}
function bind(){
 $('visualStatus').textContent=cine?'● WEBGL · LIVE 3D':'⚠ WEBGL UNAVAILABLE · 2D FALLBACK';
 if(window.innerWidth<700){$('graphicsQuality').value='mobile';cine?.setQuality('mobile');}
 $('graphicsQuality').addEventListener('change',e=>{cine?.setQuality(e.target.value);toast('Graphics set to '+e.target.options[e.target.selectedIndex].text)});
 $('visualFX').addEventListener('change',e=>cine?.setEffects(e.target.checked));
 $('cameraReset').addEventListener('click',()=>{cameraAz=2.16;cameraEl=.28;cameraZoom=1;renderScene(performance.now()/1000)});
 $('zoomIn').addEventListener('click',()=>{cameraZoom=clamp(cameraZoom*1.2,.55,2.1);lastGLFrame=0;renderScene(performance.now()/1000)});
 $('zoomOut').addEventListener('click',()=>{cameraZoom=clamp(cameraZoom/1.2,.55,2.1);lastGLFrame=0;renderScene(performance.now()/1000)});
 $('fullscreenView').addEventListener('click',()=>{let panel=$('scenePanel');if(document.fullscreenElement)document.exitFullscreen?.();else if(panel.requestFullscreen)panel.requestFullscreen().catch(()=>toast('Fullscreen is not available in this browser'));else toast('Fullscreen unsupported on this browser');});
 $('playBtn').addEventListener('click',triggerEndFlight);$('restartBtn').addEventListener('click',init);
 $('guidance').addEventListener('change',()=>{cfg.guidance=$('guidance').value;draft.guidance=cfg.guidance;state.lastCtrl=-999;commands={throttle:0,pitchDeg:0,bank:0};if(cfg.guidance==='custom'&&!customFn){currentTab='guidance';renderSettings();toast('Compile the custom controller in Guidance Lab.');}updateUI();});
 $('autostage').addEventListener('change',()=>{cfg.autoStage=$('autostage').checked;draft.autoStage=cfg.autoStage;toast(cfg.autoStage?'Automatic staging enabled':'Manual / custom staging enabled');});
 $('scenario').addEventListener('change',()=>setScenario($('scenario').value));
 $('vehicleProfile').addEventListener('change',()=>{const p=$('vehicleProfile').value;selectedProfile=p;if(p!=='custom'){draft={...draft,...vehicleProfiles[p]};$('craftName').textContent=draft.vehicleName;renderSettings();toast('Vehicle preset staged · click Apply & reset');}});
 ['manualThrottle','manualPitch','manualYaw','manualBank'].forEach(id=>$(id).addEventListener('input',updateManual));
 $('chuteBtn').addEventListener('click',()=>{if(!deployChute(true))toast('Chute cannot be deployed now');});$('shieldBtn').addEventListener('click',releaseShield);$('backshellBtn').addEventListener('click',separateBackshell);$('legsBtn').addEventListener('click',deployLegs);
 $('settingsJump').addEventListener('click',()=>{$('settings').scrollIntoView({behavior:'smooth',block:'start'});});
 $('chartMetric').addEventListener('change',renderChart);
 $('injectFaultBtn').addEventListener('click',()=>{if(!running||ended){toast('Begin the EDL mission before injecting a fault');return;}injectFailure($('faultSelect').value);});
 $('replayToggle').addEventListener('click',()=>showReplay(replayActive?null:replayRecords.length-1));
 $('replaySlider').addEventListener('input',e=>showReplay(Number(e.target.value)));
 $('replayPrevious').addEventListener('click',()=>showReplay((replayActive?replayIndex:replayRecords.length-1)-1));
 $('replayNext').addEventListener('click',()=>showReplay(replayIndex+1));
 document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{currentView=b.dataset.view;document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active',el===b));$('sceneCaption').textContent=currentView==='orbit3d'?'CINEMATIC ORBIT · LIVE QUATERNION ATTITUDE':currentView==='chase'?'CINEMATIC FOLLOW · 6-DOF FLIGHT':currentView==='surface'?'SURFACE CAMERA · TERRAIN APPROACH':'FLIGHTPATH / ALTITUDE MAP';}));
 document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{currentTab=b.dataset.tab;renderSettings();}));
 $('applyBtn').addEventListener('click',applyDraft);$('restoreBtn').addEventListener('click',()=>setScenario(selectedScenario));$('saveConfigBtn').addEventListener('click',compileAndSave);
 $('downloadConfigBtn').addEventListener('click',()=>downloadBlob('ares_edl_config.json',JSON.stringify(draft,null,2),'application/json'));
 $('importConfigBtn').addEventListener('click',()=>$('configFile').click());$('configFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{let j=JSON.parse(await file.text()),v=validate({...defaultConfig,...j});if(v.errs.length)throw new Error(v.errs[0]);draft={...defaultConfig,...j};renderSettings();toast('Scenario imported · click Apply & reset');}catch(err){toast('Import rejected: '+err.message);}e.target.value='';});
 $('clearLogBtn').addEventListener('click',()=>$('eventLog').innerHTML='');$('reportBtn').addEventListener('click',exportReport);
 $('tiltLeft').addEventListener('click',()=>{$('manualPitch').value=clamp(Number($('manualPitch').value)-5,-35,35);updateManual();});$('tiltRight').addEventListener('click',()=>{$('manualPitch').value=clamp(Number($('manualPitch').value)+5,-35,35);updateManual();});
 $('mobileThrottleBtn').addEventListener('click',()=>{$('manualThrottle').value=clamp(Number($('manualThrottle').value)+10,0,100);updateManual();});
 window.addEventListener('keydown',e=>{if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,textarea,select,button,a,summary,[contenteditable]'))return;let handled=true;switch(e.key){case ' ':if(!e.repeat)triggerEndFlight();break;case 'r':case 'R':if(!e.repeat)init();break;case 'ArrowUp':$('manualThrottle').value=clamp(Number($('manualThrottle').value)+5,0,100);break;case 'ArrowDown':$('manualThrottle').value=clamp(Number($('manualThrottle').value)-5,0,100);break;case 'ArrowLeft':$('manualPitch').value=clamp(Number($('manualPitch').value)-2,-35,35);break;case 'ArrowRight':$('manualPitch').value=clamp(Number($('manualPitch').value)+2,-35,35);break;default:handled=false;}if(handled){e.preventDefault();updateManual();}});
 let orbitPointer=null;canvas.addEventListener('pointerdown',e=>{if(currentView==='map')return;orbitPointer={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});canvas.addEventListener('pointermove',e=>{if(!orbitPointer||e.pointerId!==orbitPointer.id)return;cameraAz+=(e.clientX-orbitPointer.x)*.009;cameraEl=clamp(cameraEl+(e.clientY-orbitPointer.y)*.008,-1.35,1.35);orbitPointer.x=e.clientX;orbitPointer.y=e.clientY;renderScene(performance.now()/1000);});canvas.addEventListener('pointerup',()=>orbitPointer=null);canvas.addEventListener('pointercancel',()=>orbitPointer=null);canvas.addEventListener('wheel',e=>{if(currentView==='map')return;e.preventDefault();cameraZoom=clamp(cameraZoom*Math.exp(-e.deltaY*.001),.55,2.1);renderScene(performance.now()/1000);},{passive:false});
 window.addEventListener('resize',()=>{renderScene(performance.now()/1000);renderChart();renderMap();});
}
function boot(){for(let i=0;i<100;i++)stars.push({x:seeded(i*47+3),y:seeded(i*13+7)*.77,r:seeded(i*67+1)*1.1+.25,a:.25+seeded(i*41+11)*.6});loadStored();bind();$('scenario').value=selectedScenario;$('vehicleProfile').value=selectedScenario==='heavy'?'cargo':'rover';renderSettings();init();requestAnimationFrame(frame);}
boot();
window.__ARES_TEST={run:(n=5000,dt=.05)=>{for(let i=0;i<n&&!ended;i++)step(dt);updateUI();renderChart();renderMap();return {ended,stage:state.stage,t:state.t,pos:[state.x,state.y,state.z],vel:[state.vx,state.vy,state.vz],qRot:[...state.qRot],omega:[...state.omega],tilt:state.tilt,rate:state.angularRate,reason:state.reason,fuel:state.fuel,peakQ:state.peakQ,peakHeat:state.peakHeat}},state:()=>state,config:()=>cfg,reset:()=>init()};
})();
