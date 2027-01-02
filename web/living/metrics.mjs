// Fixed memory. Quantiles are computed on demand, outside the render loop.
export class Samples {
  constructor(size=360) { this.data=new Float64Array(size); this.n=0; }
  add(ms) { this.data[this.n++%this.data.length]=ms; }
  report() {
    const a = this.data.slice(0,Math.min(this.n,this.data.length)).sort();
    const q = p => a.length?a[Math.ceil(a.length*p)-1]:null;
    return {n:this.n,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
  }
}

export class Metrics {
  constructor() {
    this.tileCopies=0;
    this.turfTiles=this.turfErrors=0;
    this.sectionImages=this.sectionBatches=0;
    this.photoUploads=this.photoUploadBytes=this.photoErrors=0;
    this.rainUploads=this.rainUploadBytes=0;
    this.mapUploads=this.mapUploadBytes=this.mapErrors=0;
    this.coatingPatches=this.coatingBytesSaved=0;
    this.gpu=new Samples(); this.simulation=new Samples(); this.render=new Samples();
    this.interval=new Samples(); this.input=new Samples();
    this.drawInterval=new Samples(); this.uploadPerDraw=new Samples();
    this.sharedCopies=this.reusedPlanes=this.uploadBytes=this.uploads=this.cacheHits=this.blades=this.drawCalls=this.drawn=this.frames=0;
  }
  report(sim,layers) {
    const memory={physics:sim.bytes,atlas:0,staging:0,color:0,photos:0,maps:0};
    let pendingPhotos=0,pendingMaps=0,sectionBytes=0,imageBytes=0;
    const packing=[];
    let visible=0,software=false,hiddenCache=0,contexts=0,slots=0,tileBytes=0,sharedPlanes=0,sharedBytes=0;
    for (const layer of layers) {
      visible+=layer.drawable.length;
      if (!layer.renderer) continue;
      if (layer.tileCount) for (const item of layer.drawable) if (item.tile) {
        const c=item.tile.canvas;
        tileBytes+=c.width*c.height*4;
      }
      if (layer.sleeping) hiddenCache+=layer.discardableBytes;
      packing.push({id:layer.host.dataset.layer,...layer.trial.report()});
      if (layer.shared) {
        sharedBytes+=layer.canvas.width*layer.canvas.height*4;
        if (++sharedPlanes>1) continue;
        sectionBytes=layer.shared.batch?.bytes||0;
        imageBytes=layer.shared.image.bytes;
      }
      slots+=layer.renderer.capacity;
      if (layer.renderer.context) contexts++;
      const mem=layer.renderer.memory;
      memory.photos+=mem.photos;
      memory.maps+=mem.maps;
      pendingMaps+=layer.renderer.maps?.pending||0;
      pendingPhotos+=layer.renderer.photos?.pending||0;
      memory.atlas+=mem.atlas;memory.staging+=mem.staging;memory.color+=mem.color;
      software ||= !layer.renderer.context;
    }
    memory.color+=tileBytes+sharedBytes+sectionBytes+imageBytes;
    const values={...this};
    for(const k of ['gpu','simulation','render','interval','drawInterval','input','uploadPerDraw'])
      values[k]=this[k].report();
    const intervals=this.drawInterval;
    const samples=Math.min(intervals.n,intervals.data.length);
    const sum=intervals.data.reduce((t,v)=>t+v,0);
    const drawHz=samples>=30 && sum>0 ? 1000*samples/sum : null;
    const archived=sim.savedCount;
    // These counts break down the totals above, they are not extra bytes.
    const weather=sim.weather;
    const rainScratchBytes=weather?weather.params.byteLength+weather.drops.byteLength+weather.packet.byteLength:0;
    const residency={resident:sim.resident.size,highWater:sim.highWater,archived,rainScratchBytes,
      parkedPanes:sim.parkedWaterCount,parkedWaterBytes:sim.parkedWaterBytes,
      rainBytesSaved:sim.parkedWaterCount*28048*8-sim.parkedWaterBytes,
      empty:sim.instances.size-sim.resident.size-archived,savedBytes:sim.savedBytes,
      workingBytes:sim.bytes-sim.savedBytes-sim.parkedWaterBytes,bytesSaved:archived*sim.size*8-sim.savedBytes,slots,contexts,tileBytes,
      sharedPlanes,sharedBytes,sectionBytes,imageBytes};
    return {...values,visible,controls:sim.instances.size,steps:sim.steps,rainTicks:sim.rainTicks,rainStateBytes:sim.waterBytes,memory,residency,software,
      hiddenCache,packing,drawHz,pendingPhotos,pendingMaps};
  }
}
