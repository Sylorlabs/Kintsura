const fs=require('fs')
module.exports=function(mode){
 let vertex=fs.readFileSync('render/living.vert','utf8'),fragment=fs.readFileSync('render/living.frag','utf8');
 if(mode.startsWith("quick"))vertex=vertex.replaceAll(" 15;"," 9;").replace("n == 14","n == 8").replace(" / 3.0;"," / 2.0;") 
 if(mode.startsWith("leaf"))return require("./leaf.cjs")(vertex,fragment)
 const msaa=!['off','coverage','fast'].includes(mode);
 if(['center','filtered','macro'].includes(mode)){
  vertex=vertex.replace(/out (vec[234] v(Local|Color|Shape);)/g,'centroid out $1')
  fragment=fragment.replace(/in (vec[234] v(Local|Color|Shape);)/g,'centroid in $1')
 }
 if(['filtered','coverage','fast','macro'].includes(mode)){
  const expand=msaa?'0.0':'0.65 * uPixel';
  vertex=vertex.replace('out vec4 vShape;', 'out vec4 vShape;\nout float vRadius;\nuniform float uPixel;')
     .replace('vShape = vec4(0.0);','vShape = vec4(0.0); vRadius=1.0;')
     .replace('vLocal = anchor',`vRadius = width * (1.0 - 0.87 * t * t) * abs(side);
        float offset = side * (vRadius + ${expand});
        vLocal = anchor`)
     .replace('side * normal * width * (1.0 - 0.87 * t * t)','normal * offset')
     .replace('vec4(side, t','vec4(offset, t')
  if(msaa) vertex=vertex.replace('out float vRadius;', 'centroid out float vRadius;')
  fragment=fragment.replace('in vec4 vShape;', 'in vec4 vShape;\n'+(msaa?'centroid ':'')+'in float vRadius;\nuniform float uPixel;')
     .replace('float line = vShape.x, t = vShape.y;',`float radiusPx = max(0.001, vRadius);
        float line = clamp(vShape.x / radiusPx, -1.0, 1.0), t = clamp(vShape.y,0.,1.);
        float halfFoot = 0.5 * uPixel / radiusPx;
        float band = 0.11 + halfFoot;
        float l = abs(line);
        ${msaa?'':'alpha *= clamp((radiusPx - abs(vShape.x)) / uPixel + .5,0.,1.) - clamp((-radiusPx - abs(vShape.x)) / uPixel + .5,0.,1.);'}`)
     .replace('.10 * (1.0 - smoothstep(0.0,.22,abs(line)))','.011 / band * (1.0-smoothstep(max(0.,halfFoot-.11), band,l))')
     .replace('pow(glint, 21.0)','(.16 / (.16 + halfFoot)) * pow(glint, 21.0 / (1.0 + 5.0 * halfFoot))')
 }
 return {vertex,fragment,msaa}
}
