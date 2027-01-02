const fs=require('fs')
module.exports=renderer=>renderer
.replace('const glsl =',fs.readFileSync(__dirname+'/hero.mjs','utf8')+'\nconst glsl =')
.replace('this.pending = [];','this.pending = [];this.hero=null;')
.replace('color:this.canvas.width*this.canvas.height*4','color:this.canvas.width*this.canvas.height*4+(this.hero?.bytes||0)')
.replace('trim(keepImage=false) {','trim(keepImage=false) {\n    this.hero?.destroy();this.hero=null;')
.replace('this.geometry(n,group.length,policy.reference);',`const solo=n && !sections && !policy.reference && policy.density===1 &&
          group.length===1 && items.length<16 && group[0].record.recipe.kind===0 &&
          group[0].w*group[0].h>=30000 && scale<=2;
        if (!solo || !(this.hero??=new Hero(g)).draw(this,n,group[0],W,H,width,height))
          this.geometry(n,group.length,policy.reference);`)
