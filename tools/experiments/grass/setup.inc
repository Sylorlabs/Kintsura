        count_samples = getenv("GRASS_COUNT")!=NULL;
        if (getenv("GRASS_ALL")) {
            original_z = canvas_program(tight_vs, tight_all, NULL);
            if(!original_z) abort();
            setup_material(original_z);
        }
        if (getenv("GRASS_TIGHT") || getenv("GRASS_SPLIT") || getenv("GRASS_DEPTH") || getenv("GRASS_PACK")) {
            bool z = getenv("GRASS_DEPTH")!=NULL;
            bool pack = getenv("GRASS_PACK")!=NULL;
            if(z && pack) abort();
            if(z) {
                int bits;
                SDL_GL_GetAttribute(SDL_GL_DEPTH_SIZE,&bits);
                if(bits<16) abort();
                mask = canvas_program(vert_z, mask_fs, NULL);
                if(!mask) abort();
                setup_material(mask);
            }
            if (getenv("GRASS_ORIGINAL")) {
                if(!z) abort();
                original_z = canvas_program(vert_z, turf ? living_turf : living_frag, NULL);
                if(!original_z) abort();
                setup_material(original_z);
            }
            ground_only = canvas_program(z ? vert_z : living_vert, floor_fs, NULL);
            blades_only = canvas_program(z ? vert_z : pack ? packed_vs : living_vert, pack ? packed_fs : blade_fs, NULL);
            if(getenv("GRASS_TIGHT")) blades_only = canvas_program(tight_vs, tight_fs, NULL);
            if(getenv("GRASS_BASEFLOOR")) ground_only = turf ? turf : grass;
            if(getenv("GRASS_BASEBLADE")) blades_only = turf ? turf : grass;
            if (!blades_only || !ground_only) abort();
            setup_material(ground_only);
            setup_material(blades_only);
        }

