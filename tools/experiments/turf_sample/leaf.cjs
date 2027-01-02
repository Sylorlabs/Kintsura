module.exports=function leaf(vertex,fragment){
 vertex=vertex.replace('float lengthPx =',`float shelter = sin(anchor.x*.037 - anchor.y*.059 + q.z*.8);
        float lengthPx =`)
 .replace('0.14 * clump','0.11 * clump + .095 * shelter')
 .replace('0.26 * clump + 0.15','0.16 * clump + 0.15 + .09 * shelter')
 .replace('size - vec2(1.0, 1.5)','size + vec2(-1.0, reach*.21)')
 .replace('0.72 + r.w * 0.5 + q.z * 0.14','0.72 + r.w * 0.45 + q.z * 0.13 + .105 * shelter')
 .replace('0.90 + r.x * 0.27, 0.96 + q.y * 0.08, 0.78 + r.y * 0.56','0.78 + r.x * 0.38, 0.94 + q.y * 0.11, 1.12 + r.y * 0.80')
 .replace('0.27 + 0.93 * t','0.26 + 0.93 * t')
 .replace('0.17, 0.15, 0.006','0.22, 0.14, 0.052')
 fragment=fragment.replace('float line = vShape.x, t = vShape.y;',`float line = clamp(vShape.x, -1., 1.), t = clamp(vShape.y,0.,1.);`)
 .replace('.96 - .16 * line + .10 * vShape.z',`1.0 - (.18 + .10 * (vStrand.w - .5)) * line + .10 * vShape.z`)
 .replace('.10 * (1.0 - smoothstep(0.0,.22,abs(line)))',`.08 * (1.0 - smoothstep(0.0,.42,abs(line))) - .04 * smoothstep(.45,.94,abs(line))`)
 .replace('pow(glint, 21.0) * (.04 + .24*vStrand.y)','pow(glint, 12.0) * (.04 + .21*vStrand.y)')
 .replace('float dew = smoothstep(.957,1.0,vStrand.w) * (1.0-smoothstep(.0,.081,abs(t-.78)));',`float droplet = length(vec2(line*.82, (t - .59 - .29*vStrand.y)*14.));
        float dew = smoothstep(.937,1.0,vStrand.w) * (1.-smoothstep(.15,1.12,droplet));`)
 return {vertex,fragment,msaa:true}
}
