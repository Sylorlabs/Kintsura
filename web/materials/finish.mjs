// Height and optical response come from Kintsura. Only scene reconstruction,
// camera, contact shadow and grading live here. The CPU fallback is in syrup.js.
export function finishRenderer(canvas,signal,wake){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
 if(!gl)return null;
 const vs=`#version 300 es
 void main(){
  vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  gl_Position=vec4(p,0.,1.);
 }`;
 const fs=`#version 300 es
 precision highp float;
 precision highp sampler2D;
 uniform sampler2D heights,specular,diffuse,transmit,bend;
 uniform vec2 size;
 uniform vec4 stream; // center in grid cells, radius, age
 uniform vec2 target;
 out vec4 color;
 vec4 weights(float t){
  float u=1.-t;
  return vec4(u*u*u,4.+t*t*(3.*t-6.),4.+u*u*(3.*u-6.),t*t*t)/6.;
 }
 vec4 deriv(float t){
  float u=1.-t;
  return vec4(-u*u,t*(3.*t-4.),u*(4.-3.*u),t*t)*.5;
 }
 vec3 surface(vec2 p){
  ivec2 origin=ivec2(floor(p))-1;
  vec2 f=fract(p);
  vec4 a=weights(f.x),b=weights(f.y),da=deriv(f.x),db=deriv(f.y);
  vec4 rows,dx;
  for(int i=0;i<4;i++){
   ivec2 j=origin+ivec2(0,i);
   vec4 r=vec4(texelFetch(heights,j,0).r,texelFetch(heights,j+ivec2(1,0),0).r,
               texelFetch(heights,j+ivec2(2,0),0).r,texelFetch(heights,j+ivec2(3,0),0).r);
   rows[i]=dot(r,a);dx[i]=dot(r,da);
  }
  return vec3(-dot(dx,b),-dot(rows,db),dot(rows,b));
 }
 float ground(vec2 uv){
  vec2 r=uv-vec2(.24,.28);
  float q=uv.x+.5*uv.y-1.14;
  return .3175+.87*exp(-6.*dot(r*r,vec2(1.,.47)))+.89*exp(-55.*q*q)+.09*sin(uv.x*17.+uv.y*10.);
 }
 float raised(vec2 p,float level){
  ivec2 j=ivec2(floor(p));
  vec2 f=fract(p);
  float a=mix(texelFetch(heights,j,0).r,texelFetch(heights,j+ivec2(1,0),0).r,f.x);
  float b=mix(texelFetch(heights,j+ivec2(0,1),0).r,texelFetch(heights,j+ivec2(1,1),0).r,f.x);
  return max(0.,mix(a,b,f.y)-level);
 }
 vec3 unpackLight(vec3 c){return 4.*c*c;}
 void main(){
  float scale=max(size.x/184.,size.y/100.);
  vec2 uv=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size;
  vec2 p=vec2(96.,55.)+(uv-.5)*size/scale;
  vec3 s=surface(p);
  float shade=1./(1.+.28*raised(max(p-3.2,vec2(1.)),s.z+.72)+.13*raised(max(p-8.8,vec2(1.)),s.z+2.23));
  float y=stream.y-p.y,w=stream.z,g=0.;
  if(w>.03&&y>-w){
   float blend=smoothstep(-w,1.6*w,y);
   float stem=mix(stream.x,target.x,1.-exp(-max(0.,y)*.07))+.45*sin(.1*y+stream.w*1.6);
   float radius=w*(.86+.46*max(0.,y)/70.+.51*exp(-max(0.,y)*.43));
   float side=(p.x-stem)/radius;
   float thick=sqrt(max(.001,1.-side*side));
   g=blend*clamp((1.-abs(side))*radius*scale+.5,0.,1.);
   s=mix(s,vec3(side/thick+.11*sin(.127*y+1.2),.093-.42*exp(-.18*max(0.,y))-.22*side,2.*radius*thick+.68),g);
   if(side>1.)shade*=1.-.49*blend*(1.-smoothstep(1.,4.,side));
   shade=mix(shade,1.,g);
  }
  vec3 n=normalize(vec3(s.xy,1.));
  vec2 st=(n.xy*127.5+128.)/256.;
  vec2 dt=(vec2(min(16.,s.z)*11.9375,63.*n.z)+.5)/vec2(192.,64.);
  float lens=texture(bend,vec2(dt.y,.5)).r*2.*scale*s.z/max(.01,length(n.xy));
  float bg=ground(clamp(uv-n.xy*lens/size,0.,1.))*(1.+.34*g);
  float key=.91+.09*ground(uv);
  float diff=clamp(.94-dot(n.xy,vec2(.34,.44)),.46,1.56);
  // Integrate across narrow highlights on the descending strand.
  vec2 stepX=dFdx(st)*.33;
  vec3 gloss=unpackLight(texture(specular,st).rgb);
  if(g>0.)gloss=(gloss+unpackLight(texture(specular,st-stepX).rgb)+unpackLight(texture(specular,st+stepX).rgb))/3.;
  vec3 light=shade*(gloss*key+unpackLight(texture(diffuse,dt).rgb)*diff+unpackLight(texture(transmit,dt).rgb)*bg);
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  color=vec4(sqrt(light/(.82+.71*light))+grain*.006,1.);
 }`;
 let program,textures,loc,last;
 const field=new Float32Array(192*110);
 function init(){
  program=gl.createProgram();
  for(const [kind,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
   const sh=gl.createShader(kind);gl.shaderSource(sh,code);gl.compileShader(sh);
   if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
   gl.attachShader(program,sh);gl.deleteShader(sh)
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);const locations=new Map();
  loc=name=>{if(!locations.has(name))locations.set(name,gl.getUniformLocation(program,name));return locations.get(name)};
  textures=['heights','specular','diffuse','transmit','bend'].map((name,i)=>{
   const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
   for(const prop of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,prop,gl.CLAMP_TO_EDGE);
   for(const prop of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,prop,i?gl.LINEAR:gl.NEAREST);
   gl.uniform1i(loc(name),i);return t
  });
  gl.activeTexture(gl.TEXTURE0);gl.texStorage2D(gl.TEXTURE_2D,1,gl.R32F,192,110);last=null
 }
 function upload(unit,w,h,data){
  gl.activeTexture(gl.TEXTURE0+unit);
  const format=unit===4?gl.RED:gl.RGB;
  gl.texImage2D(gl.TEXTURE_2D,0,unit===4?gl.R8:gl.RGB8,w,h,0,format,gl.UNSIGNED_BYTE,data)
 }
 function render(pool,finish){
  if(gl.isContextLost())return;
  if(finish!==last){
   const data=finish.bytes;
   upload(1,256,256,data.subarray(0,196608));
   const part=new Uint8Array(192*64*3);
   for(let c=0;c<2;c++){
    for(let i=0,j=196608+c*3;i<part.length;i+=3,j+=6){
     part[i]=data[j];part[i+1]=data[j+1];part[i+2]=data[j+2];
    }
    upload(2+c,192,64,part)
   }
   upload(4,64,1,data.subarray(270336,270400));last=finish
  }
  gl.activeTexture(gl.TEXTURE0);field.set(pool.field.depth);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,192,110,gl.RED,gl.FLOAT,field);
  gl.viewport(0,0,canvas.width,canvas.height);gl.uniform2f(loc('size'),canvas.width,canvas.height);
  const p=pool.rope;
  if(p){gl.uniform4f(loc('stream'),p.x,p.y,p.width,p.t);gl.uniform2f(loc('target'),p.tx,p.ty)}
  else gl.uniform4f(loc('stream'),0,0,0,0);
  gl.drawArrays(gl.TRIANGLES,0,3)
 }
 init();
 signal.addEventListener('abort',()=>{textures.forEach(t=>gl.deleteTexture(t));gl.deleteProgram(program)},{once:true});
 canvas.addEventListener('webglcontextlost',e=>e.preventDefault(),{signal});
 canvas.addEventListener('webglcontextrestored',()=>{init();wake()},{signal});
 return render
};
