// Film atlas has 16 wrapped texels above and below each 480-line image.
// Explicit LOD avoids derivatives of the wrap selecting the wrong level.
vec2 filmAtlas(vec2 pos, float row) {
    return vec2(pos.x,mod(pos.y,480.)+16.+row)*(1./1024.);
}

// Area lights and paper flags in the direction of the specular ray.
// Broaden by a pixel footprint as well as by the surface roughness.
vec3 syrupRoom(vec3 n,float rough,float defocus,vec2 uv) {
    vec3 r=reflect(vec3(0.,0.,-1.),n);
    vec2 q=vec2(.97*r.x+.24*r.y,.97*r.y-.24*r.x);
    vec2 blur=.012+.017*defocus+.17*rough*rough+.65*fwidth(q);
    vec2 d=q+vec2(.02,.56)+(uv-.5)*vec2(.27,.13);
    vec2 box=1.-smoothstep(vec2(.34,.04)-blur,vec2(.34,.04)+blur,abs(d));
    float strip=1.-smoothstep(.001,.015+blur.y,abs(d.y-.073));
    float baffle=smoothstep(.002,.010+blur.x,abs(d.x+.136));
    float hot=exp(-23.*(d.x-.125)*(d.x-.125));
    float key=box.x*(box.y*(.33+.67*hot)*(.13+.87*baffle)+.31*strip);
    key*=.046/(.034+blur.y);
    float side=1.-smoothstep(.002,.025+blur.x,abs(q.x-.63));
    side*=exp(-17.*(q.y-.04)*(q.y-.04))*(.037/(.025+blur.x));
    float card=smoothstep(.56-blur.y,.56+blur.y,q.y)*exp(-24.*abs(q.y-.56)-4.*q.x*q.x);
    float fill=exp(-13.*dot(d,d));
    float sky=1.-smoothstep(-.79,-.19,q.y);
    float lamps=49.*key+21.*side+7.*card;
    return smoothstep(.01,.6,r.z)*(1.-.75*rough)*(vec3(1.,.968,.88)*(lamps*(1.-rough)+.68*fill)
        +vec3(.79,.88,1.)*(.003+.14*sky));
}
