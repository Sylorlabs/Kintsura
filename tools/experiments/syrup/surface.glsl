    if (k>8.5 && k<9.5) {
        vec2 delta=vLocal-.5*vSize;
        float zoom=clamp(max(vSize.x,vSize.y*1.87)*.00165,.52,1.18);
        float lod=clamp(log2(max(fwidth(vLocal.x),.01)/zoom),0.,3.);
        vec2 seed=fract(vMeta.z*vec2(.1107,.3863));
        vec2 pos=(delta-15.*a.xy)/zoom+vec2(512.,240.)+vec2(1024.,480.)*(seed-vec2(.239,.935));
        vec2 xy=(honeyData(filmAtlas(pos,0.),max(lod,1.1)).gb*255.-128.)/140.;
        float height=honeyData(filmAtlas(pos,512.),lod).g*(255./118.);
        vec2 walls=exp(.15*(abs(delta)-.5*vSize));
        float wall=exp(min(edge,0.)*.15);
        vec2 rim=walls*sign(delta)*(wall/max(.001,length(walls)));
        float ridge=b.w*(1.32*b.w-.32);
        vec2 drag=-15.*(2.64*b.w-.32)*b.xy-.22*a.xy;
        vec2 grad=xy*inversesqrt(max(.07,1.-dot(xy,xy)));
        vec3 n=normalize(vec3(grad+drag+rim*1.19,1.));
        vec3 ray=refract(vec3(0.,0.,-1.),n,1./1.48);
        float path=max(.27,(height+.54*ridge+.26*wall)/(-ray.z));
        vec2 offset=59.*path*ray.xy;
        float flux=honeyData(filmAtlas(pos+offset,512.),lod).b;
        float focus=exp2((flux*255.-112.)/55.);
        // Specular return at the bed exits at a second point. Beyond
        // the critical angle the light stays trapped in the pool.
        vec2 dest=(honeyData(filmAtlas(pos+2.*offset,0.),max(lod,1.2)).gb*255.-128.)/140.;
        vec3 n2=normalize(vec3(dest,sqrt(max(.07,1.-dot(dest,dest)))));
        vec3 up=vec3(ray.xy,-ray.z);
        vec3 exitRay=refract(up,-n2,1.48);
        float escape=smoothstep(.738,.904,dot(up,n2));
        float stripRay=exitRay.y-.24*exitRay.x+.422;
        float bounce=escape*(.35+.67*exitRay.z+2.71*exp(-830.*stripRay*stripRay));
        vec2 air=pos+vec2(43.,-85.);
        float defocus=1.8*smoothstep(.19,.60,abs(uv.y+.30*uv.x-.68));
        float bead1=honeyData((air+.10*offset)/1024.,max(defocus,lod)).r;
        float bead2=honeyData((air+vec2(283.,74.)+.61*offset)/769.,max(1.33+.54*defocus,lod+.49)).r;
        float mote=honeyData((air+vec2(94.,31.)+.41*offset)/279.,max(defocus,lod+1.4)).r;
        float bubbles=(bead1+.60*bead2+.48*mote-2.08*(96./255.))*(255./97.);
        vec3 pigment=mix(bodyRGB,secondRGB,.81*a.w);
        vec3 trans=pow(max(pigment,vec3(.008)),vec3(.815*path));
        vec2 back=uv+offset*zoom/vSize;
        float strip=back.x+.33*back.y-.835;
        float soft=back.x-.50*back.y-.094;
        float key=.28+1.22*exp(-21.*soft*soft)+1.35*exp(-54.*strip*strip);
        float light=(.10+1.09*focus)*key*(1.-.35*wall);
        light*=.34+.82*bounce;
        vec3 radiance=trans*trans*light*vec3(1.56,1.41,.72);
        float fresnel=.03746+.96254*pow(1.-n.z,5.);
        // @only 15
        if (vTint.a<=-128.) {
            vec3 seen=behind(n,1.48,.89*roughness,trans);
            vec3 dye=pow(max(trans,vec3(.006)),vec3(.27+separation()*.006));
            radiance=mix(seen*seen*dye*dye*(.86+.14*focus),radiance,.11+.67*a.w);
        }
        // @end
        radiance*=exp2(2.9*bubbles)*(1.-fresnel);
        radiance+=max(0.,bubbles-.31)*vec3(1.02,.87,.60);
        vec3 spill=max(radiance-.62,vec3(0.));
        radiance-=spill*spill/(.56+spill);
        radiance+=syrupRoom(n,roughness*(1.-.56*b.z),defocus,uv)*fresnel;
        return sqrt(max(radiance,vec3(0.)))+.013*(speck-.5);
    }
