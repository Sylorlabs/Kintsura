// Included only in sites that declare a lens. The builder appends the
// project's validated path map. A standalone build changes URLs alone.
export class PhotoCache {
  static accepts(path) { return Object.hasOwn(sources,path); }
  constructor(renderer) {
    this.renderer=renderer;
    this.entries=new Map();
    this.bytes=0;
    this.limit=renderer.context.getParameter(renderer.context.MAX_TEXTURE_SIZE);
  }
  select(layer) {
    // The scratch context can serve several sections at once. Hold one
    // texture per distinct photo until its last visible consumer leaves.
    this.layers=layer.shared?.layers||[layer];
    this.retain();
  }
  retain() {
    for (const [name,pic] of this.entries)
      if (!this.consumers(name).length) this.drop(name,pic);
  }
  consumers(name) {
    const users=[];
    for(const l of this.layers) if(!l.sleeping && !l.trimmed &&
        l.drawable.some(i=>i.record.recipe.photo===name))users.push(l);
    return users;
  }
  drop(name,pic) {
    if (pic.image) {
      pic.image.onload=pic.image.onerror=null;
      pic.image.removeAttribute('src');
    }
    if (pic.texture) {
      const g=this.renderer.context;
      if (!g.isContextLost()) {
        // A program that references an unbound sampler is incomplete,
        // even on a draw which does not evaluate the photographic branch.
        if (this.program===this.renderer.program) g.uniform1i(this.sampler,0);
        g.deleteTexture(pic.texture);
      }
      this.bytes-=pic.bytes;
    }
    pic.notice?.remove();
    this.entries.delete(name);
  }
  clear() {
    for (const [name,pic] of this.entries) this.drop(name,pic);
  }
  get pending() {
    let count=0;
    for (const pic of this.entries.values()) if (pic.image) count++;
    return count;
  }
  problem(name,pic,reason) {
    const [layer]=this.consumers(name);
    if (!layer) { this.drop(name,pic); return; }
    pic.image=null;
    const msg=pic.notice=document.createElement('p');
    msg.className='k-software';
    msg.setAttribute('role','status');
    msg.textContent=name+' · '+reason+'. Showing the material without its photograph.';
    layer.host.before(msg);
    layer.owner.metrics.photoErrors++;
  }
  load(name) {
    const pic={},image=pic.image=new Image();
    this.entries.set(name,pic);
    image.decoding='async';
    image.onload=()=>{
      if (this.entries.get(name)!==pic) return;
      image.onload=image.onerror=null;
      const w=pic.width=image.naturalWidth,h=pic.height=image.naturalHeight;
      if (!w || !h || w>this.limit || h>this.limit) {
        this.problem(name,pic,'Image exceeds this graphics device’s limit');
        return;
      }
      // Never upload or step a hidden surface on an asynchronous callback.
      for (const layer of this.consumers(name)) {
        layer.invalid=true;
        layer.owner.wake();
      }
    };
    image.onerror=()=>{
      if (this.entries.get(name)!==pic) return;
      this.problem(name,pic,'Image unavailable');
    };
    image.src=sources[name];
    return pic;
  }
  bind(name) {
    const pic=this.entries.get(name)||this.load(name);
    if (!pic.width || (!pic.image && !pic.texture)) return false;
    const {context:g,program,stats}=this.renderer;
    if (program!==this.program) {
      this.program=program;
      this.sampler=g.getUniformLocation(program,'uScene');
      this.size=g.getUniformLocation(program,'uSceneSize');
    }
    g.activeTexture(g.TEXTURE2);
    try {
      if (!pic.texture) {
        const texture=g.createTexture();
        if (!texture) throw Error('Could not allocate the image');
        g.bindTexture(g.TEXTURE_2D,texture);
        try {
          g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.NONE);
          g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,pic.image);
          g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
          g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
          for (const dir of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])
            g.texParameteri(g.TEXTURE_2D,dir,g.CLAMP_TO_EDGE);
          g.generateMipmap(g.TEXTURE_2D);
          if (g.getError()!==g.NO_ERROR) throw Error('Image upload failed');
        } catch (error) {
          g.deleteTexture(texture);
          throw error;
        } finally {
          g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.BROWSER_DEFAULT_WEBGL);
        }
        pic.texture=texture;
        pic.image=null;
        pic.bytes=0;
        let w=pic.width,h=pic.height;
        for (;;) {
          pic.bytes+=4*w*h;
          if (w===1 && h===1) break;
          w=Math.max(1,w>>1);
          h=Math.max(1,h>>1);
        }
        this.bytes+=pic.bytes;
        stats.uploadBytes+=pic.width*pic.height*4;
        stats.photoUploads++;
        stats.photoUploadBytes+=pic.width*pic.height*4;
      } else g.bindTexture(g.TEXTURE_2D,pic.texture);
      g.uniform1i(this.sampler,2);
      g.uniform2f(this.size,pic.width,pic.height);
      return true;
    } catch (error) {
      this.problem(name,pic,error.message);
      return false;
    } finally {
      g.activeTexture(g.TEXTURE0);
    }
  }
}
