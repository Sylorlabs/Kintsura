    // @only 3
    if (k<3.5) {
        // R directional grain radiance, G iron / pale fragments / glints,
        // B larger-scale directional slope. Two stationary beds. The brush
        // can expose the second bed but cannot advect either texture.
        vec2 seed=fract(vec2(.65339,.39373)*mod(vMeta.z,4093.));
        float basalt=1.-smoothstep(.23,.56,dot(bodyRGB,vec3(.3,.59,.11)));
        float roll=.21*(seed.x-.5);
        mat2 axis=mat2(1.,roll,-roll,1.);
        vec2 st=axis*vLocal*((1.+.09*basalt+.08*seed.y)/401.)+seed;
        vec3 top=sandData(st);
        vec3 lower=sandData(mat2(1.33,.20,-.20,1.33)*st+seed.yx+.49);
        vec3 clods=sandData(.215*st+.163);
        float variance=(top.g-.46)+.63*(lower.b-.5);
        float m=b.w+b.w*(1.-b.w)*(.76*variance+1.51*(clods.g-.45));
        float cut=smoothstep(.28,.75,m+.68*(lower.g-.45)+.42*(lower.r-.361));
        vec2 grains=mix(top.rg,lower.rg,cut);
        float hill=.38*(top.b-.5)+.44*(lower.b-.5);

        // A trough with displaced sand either side, H=m*(A*exp(-7m)-1).
        // Gate the bank by the slope so a fading mark does not turn into
        // a mound. b.xy is dm/d(local pixel), positive y down.
        vec2 grad=b.xy*min(48.,vSize.y*.123);
        float mass=smoothstep(.014,.24,dot(grad,grad));
        float ridge=7.5*exp(-7.*m)*mass;
        float bank=m*ridge;
        float dh=ridge*(1.-7.*m)-1.;
        vec2 slope=grad*dh*(1.+1.35*(grains.r-.361)+.60*variance);
        vec3 n=normalize(vec3(-slope,1.));
        float key=dot(n,vec3(-.62,-.78,.68));
        float light=sqrt(.20+1.18*max(0.,key+hill*(1.-.72*m)));
        float crest=mass*smoothstep(.014,.077,m)*(1.-smoothstep(.14,.30,m));
        light*=1.+crest*clamp(2.95*(clods.r-.43),-.64,.39);
        float shadow=1.-.20*m+.19*bank;
        vec3 tint=mix(bodyRGB,secondRGB,a.w);
        float pale=clamp(grains.g-.374,-.28,.39);
        float flake=smoothstep(.59,.94,grains.g);
        float value=.987+(2.42+1.13*basalt)*(grains.r-.361);
        value+=.72*(mix(lower.r,top.r,cut)-.361);
        value-=max(0.,value-1.06)*.69*(1.-basalt);
        vec3 mineral=vec3(1.-.45*pale,1.+.36*pale,1.+1.61*pale);
        vec3 color=tint*value*mix(mineral,vec3(.84,.89,.93),basalt);
        float gloss=.60+1.9*(1.-roughness)+.32*b.z;
        color+=vec3(1.,.99,.97)*(flake*gloss*(.123+.69*basalt));
        return color*shadow*light;
    }
    // @end
