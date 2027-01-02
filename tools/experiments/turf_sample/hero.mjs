// An optional 2x2 box resolve for a single detailed grass tile.
// Reuse the existing state texture and original geometry. Only a cropped
// rectangle is supersampled. Small controls keep the indexed batch path.
export class Hero {
  constructor(g) {
    this.g=g;
    this.bytes=0;
    this.samples=g.getParameter(g.SAMPLES);
    this.limit=Math.min(4096,g.getParameter(g.MAX_RENDERBUFFER_SIZE),g.getParameter(g.MAX_TEXTURE_SIZE));
  }
  link() {
    const g=this.g,p=this.program=g.createProgram();
    this.vao=g.createVertexArray();
    if(!p||!this.vao) throw Error('Tile program unavailable');
    for(const [type,src] of [[g.VERTEX_SHADER,
      'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}'],
      [g.FRAGMENT_SHADER,
      'precision highp float; uniform highp sampler2D tile; uniform vec4 rect; out vec4 color;'+
      'void main(){color=texture(tile,(gl_FragCoord.xy-rect.xy)*rect.zw);}']]){
      const s=g.createShader(type);
      if(!s) throw Error('Tile shader unavailable');
      g.shaderSource(s,'#version 300 es\n'+src);
      g.compileShader(s);g.attachShader(p,s);g.deleteShader(s);
    }
    g.linkProgram(p);
    if(!g.getProgramParameter(p,g.LINK_STATUS)) throw Error('Tile shader failed');
    g.useProgram(p);
    g.uniform1i(g.getUniformLocation(p,'tile'),3);
    this.rect=g.getUniformLocation(p,'rect');
  }
  setup(w,h){
    if(this.bytes && this.w>=w && this.h>=h && this.w*this.h<2*w*h) return;
    const g=this.g;
    this.release();
    if(!this.program)this.link();
    this.tex=g.createTexture();
    this.ms=g.createFramebuffer();
    this.resolved=g.createFramebuffer();
    this.color=g.createRenderbuffer();
    if(!this.tex||!this.ms||!this.resolved||!this.color)throw Error('Tile storage unavailable');
    g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,this.tex);
    g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,w,h);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
    g.bindRenderbuffer(g.RENDERBUFFER,this.color);
    g.renderbufferStorageMultisample(g.RENDERBUFFER,this.samples,g.RGBA8,w,h);
    g.bindFramebuffer(g.FRAMEBUFFER,this.ms);
    g.framebufferRenderbuffer(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.RENDERBUFFER,this.color);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Tile render failed');
    g.bindFramebuffer(g.FRAMEBUFFER,this.resolved);
    g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,this.tex,0);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Tile resolve failed');
    this.w=w;this.h=h;this.bytes=w*h*4*(this.samples+1);
  }
  draw(r,n,item,W,H,width,height) {
    if(this.failed||!this.samples)return false;
    const l=Math.max(0,Math.floor(item.x*W/width)),b=Math.max(0,H-Math.ceil((item.y+item.h)*H/height));
    const w=Math.min(W,Math.ceil((item.x+item.w)*W/width))-l,h=Math.min(H,H-Math.floor(item.y*H/height))-b;
    if(w<=0 || h<=0 || w*h>400000 || Math.max(w,h)*2>this.limit || Math.max(W,H)>4096)return false;
    const g=this.g;
    try {
      this.setup(2*w,2*h);
    } catch {
      this.destroy();this.failed=true;
      return false;
    } finally {
      g.useProgram(r.program);g.bindFramebuffer(g.FRAMEBUFFER,null);
      g.bindRenderbuffer(g.RENDERBUFFER,null);g.activeTexture(g.TEXTURE0);
    }
    g.bindFramebuffer(g.FRAMEBUFFER,this.ms);
    g.viewport(-2*l,-2*b,2*W,2*H);
    g.clear(g.COLOR_BUFFER_BIT);
    r.geometry(n,1,false);
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER,this.resolved);
    g.blitFramebuffer(0,0,2*w,2*h,0,0,2*w,2*h,g.COLOR_BUFFER_BIT,g.NEAREST);
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.viewport(l,b,w,h);
    g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D,this.tex);
    g.bindVertexArray(this.vao);g.useProgram(this.program);
    g.uniform4f(this.rect,l,b,2/this.w,2/this.h);
    g.drawArrays(g.TRIANGLES,0,3);
    g.bindVertexArray(null);g.useProgram(r.program);
    g.activeTexture(g.TEXTURE0);g.viewport(0,0,W,H);
    r.stats.drawCalls++;
    return true;
  }
  release(){
    const g=this.g;
    if(this.ms)g.deleteFramebuffer(this.ms);
    if(this.resolved)g.deleteFramebuffer(this.resolved);
    if(this.color)g.deleteRenderbuffer(this.color);
    if(this.tex)g.deleteTexture(this.tex);
    this.tex=this.color=this.resolved=this.ms=null;this.bytes=0;
  }
  destroy(){
    this.release();
    if(this.program)this.g.deleteProgram(this.program);
    if(this.vao)this.g.deleteVertexArray(this.vao);
    this.program=this.vao=null;
  }
}
