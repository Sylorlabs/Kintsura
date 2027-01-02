    // @only 11
    if (k>10.5 && k<11.5) {
        // The glass and distant scene stay put. The displaced water collects
        // along the boundary of the wiped area, then settles as it dries.
        vec2 bits=mod(vec2(vMeta.z),vec2(1024.,1031.));
        vec2 phase=mod(bits*vec2(173.,283.),1024.)/1024.;
        float period=max(648.,max(vSize.x,vSize.y));
        vec2 st=vLocal/period+phase;
        float humidity=field(p*.016)+.26*field(p*.093)-.63;
        vec3 drop=rainData(st);
        float textureNoise=field(p*vec2(.15,.073));
        float trace=b.w*(1.+.34*humidity+.33*(textureNoise-.5));
        float wipe=smoothstep(.18,.43,trace);
        vec2 slopeWipe=vec2(dFdx(b.w),-dFdy(b.w))/max(fwidth(vLocal),vec2(.1));
        float softness=smoothstep(.0,.80,length((uv-vec2(.51,.46))*vec2(1.16,.86)));
        vec2 xy=(255.*drop.rg-128.)/127.;
        float line=(255.*drop.b-128.)/68.;
        float aa=.45+.6*softness+.78*max(fwidth(vLocal.x),fwidth(vLocal.y))*1024./period;
        float fill=smoothstep(-aa,aa,line);
        float wake=smoothstep(.0,.15,drop.b)*(1.-smoothstep(.15,.20,drop.b));
        wake*=1.-smoothstep(.0,.005,dot(xy,xy));
        float fog=(1.-.35*wake)*(1.-wipe);
        float wet=fill*(1.-wipe);
        // A thin contact line gathers fresh water at the edge of a stroke.
        // Restrict this lens to a few pixels and let it break into beads.
        float x=(trace-.31)/max(.031,(1.04+1.76*textureNoise)*length(slopeWipe));
        float ridge=(1.-smoothstep(.56,1.10,abs(x)))*smoothstep(.006,.026,length(slopeWipe));
        vec2 outward=slopeWipe/max(.003,length(slopeWipe));
        vec2 meniscus=outward*(.90*x+.18*humidity)+vec2(.23,.06)*(textureNoise-.5);
        xy=mix(xy,meniscus,ridge);
        wet=max(wet,ridge*(.04+.66*smoothstep(.15,.98,textureNoise)));
        float r2=min(dot(xy,xy),.98);
        vec3 n=normalize(vec3(-xy,sqrt(1.-r2)));
        // Looking out through the plane of glass, the last interface
        // is water to air. At steep angles there is no transmitted ray.
        vec3 ray=refract(vec3(0.,0.,-1.),n,1.333);
        vec2 bend=ray.xy/max(.51,-ray.z);
        float direct=1.-smoothstep(.39,.56,r2);
        float aperture=max(length(dFdx(xy)),length(dFdy(xy)));
        float blur=clamp(log2(.01+81.*aperture),1.45,4.4)+.7*roughness+.58*softness;
        vec2 screen=(uv-.5);
        vec2 world=.5+(.59*screen+bend*vec2(1.45,2.32))/(1.+1.10*length(bend));
        vec3 through=rainScene(.5+screen,(3.27+roughness+humidity*.53)*fog);
        vec3 view=rainScene(world,blur);
        float skylight=.0;
        vec3 sparkle=max(vec3(.0),view-vec3(.49,.29,.25));
        view+=sparkle*max(.0,view.r-view.b)*4.6;
        through+=max(.0,through.r-through.b)*through*1.3;
        // @only 15
        if (vTint.a<=-128.) {
            through=behind(vec3(0.,0.,1.),1.333,(3.65+roughness+.66*humidity)*fog,through);
            view=behind(n,1./1.333,clamp(blur-2.9,-.5,2.),view);
            // Treat the photograph as a proxy for distant illumination too.
            // The separate transmitted sample above obeys the real plane
            // separation, including the zero-depth case.
            vec2 distant=(world-uv)*vSize/max(16.,separation());
            vec4 lighting;
#ifdef KINTSURA_SECOND_IMAGE
            if (vTint.a<=-256.)
                lighting=photograph(uSceneSecond,uSceneSizeSecond,distant,blur+.57);
            else
#endif
                lighting=photograph(uScene,uSceneSize,distant,blur+.57);
            view=mix(view,lighting.rgb,.45*lighting.a);
            skylight=1.;
        }
        // @end
        // Sky light and a narrower reflection along the lower meniscus.
        vec3 sky=vec3(.84,.93,1.);
        float up=smoothstep(-.43,.54,xy.y);
        float edgeLight=smoothstep(.62,.90,r2)*up;
        float contact=1.-smoothstep(.0,max(1.42,aa),abs(line));
        vec2 source=xy-vec2(.14,.54)-screen*vec2(.44,.26);
        float radius=.002+.026*roughness+aperture*.03;
        float shine=exp(-dot(source,source)/radius);
        vec3 wall=.028*sky+.18*through+.085*up*sky;
        vec3 water=mix(wall,view*(.72+.42*up),direct);
        water+=sky*(.65*shine*highlight+.37*edgeLight+(.12+.12*skylight)*up);
        water+=skylight*sky*.14*smoothstep(.24,.47,xy.y-.29*xy.x)*direct;
        water=mix(water,through,.035+.28*softness+.11*roughness);
        water*=1.-.26*contact*(1.-ridge);
        through=mix(through,bodyRGB,.17*fog*(1.+.45*humidity))+.027*(speck-.5)*fog;
        vec3 glass=mix(through,water,wet);
        glass*=(1.-.13*contact*(1.-wipe)*(1.-ridge));
        return mix(glass,secondRGB,.77*a.w);
    }
    // @end
