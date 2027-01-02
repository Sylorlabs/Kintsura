// Positive angles from the benchmark's finite seed range. Reduce by a
// multiple of pi/2 in three parts and evaluate the Cephes polynomials.
// The last cosine term is added after the quadratic correction rounds.
static inline float clumping(float angle) {
    int j = ((int)(angle * 1.27323954473516f) + 1) & ~1;
    float x = fmaf(j, -.78515625f, angle);
    x = fmaf(j, -.00024187564849853515625f, x);
    x = fmaf(j, -3.77489497744594108e-8f, x);
    float z = x * x, p;
    if (j & 2) {
        p = fmaf(z, 2.443315711809948e-5f, -1.388731625493765e-3f);
        p = fmaf(z, p, 4.166664568298827e-2f);
        p = (p*z*z - .5f*z) + 1.f;
    } else {
        p = fmaf(z, -1.9515295891e-4f, 8.3321608736e-3f);
        p = fmaf(z, p, -1.6666654611e-1f);
        p = fmaf(x, p*z, x);
    }
    return (j & 4) ? -p : p;
}

static void landscape(Stand *s, Surface *m, int j) {
    int seed = (int)m->motion[SEED];
    if (s->valid && seed == s->seed && !memcmp(s->tint, m->tint, sizeof s->tint))
        return;
    const float reach = SH * .27f * m->tint[3];
    const Float4 green = rgb(m->tint);
    s->valid = true;
    s->seed = seed;
    memcpy(s->tint, m->tint, sizeof s->tint);
    soil(s, green, seed, cv_batch->rect[j]);
    // Fold the byte normalization only where this shader does. A one-bit
    // change in a root can move a triangle over a coverage boundary.
    for (unsigned id = 0; id < BLADES; id++) {
        uint32_t h = bits(id + (uint32_t)seed * 8137u);
        uint32_t h2 = bits(h ^ 0x35235dbdu);
        Float4 r = vary(h), q = vary(h2);
        float rx = h & 255, ry = (h >> 8) & 255;
        float rz = (h >> 16) & 255, qx = h2 & 255, qy = (h2 >> 8) & 255;
        float u = part(id * .61803398875f + (r[0] - .5f) * .023f + qy * (.003f * (1.f/255.f)));
        float v = (id + r[1]) / BLADES;
        Root *b = &s->roots[id];
        float top = fminf(reach * .46f, SH * .24f);
        float x = b->anchor_x = (1.f - u) + u * (SW - 1);
        float y = b->anchor_y = v * (SH - 1.5f - top) + top;
        float sx = fminf(NX - 1, fmaxf(0, x / SW * NX - .5f));
        float sy = fminf(NY - 1, fmaxf(0, (y - reach * .47f) / SH * NY - .5f));
        b->a = ((int)sy * NX + (int)sx) * 8;
        b->b = b->a + (sx < NX - 1 ? 8 : 0);
        b->c = b->a + (sy < NY - 1 ? 8 * NX : 0);
        b->d = b->c + (b->b - b->a);
        b->sx = part(sx);
        b->sy = part(sy);
        float clump = clumping(x * .112f + y * .079f + seed * .01f);
        b->length = reach * (.51f + rz * (.72f * (1.f/255.f)) + .14f * clump);
        float lean = (r[1] - .52f) * 1.25f + .15f + .26f * clump;
        b->axis_x = lean * .5f;
        b->curve_x = lean * .65f;
        b->curve_y = fabsf(lean) * .28f;
        b->width = (.39f + qx * (.99f * (1.f/255.f))) * .82f;
        b->spec = .04f + .24f * q[1];
        b->dew = cubic((q[2] - .957f) / (1.f - .957f)) * .83f;
        Float4 tint = green * (Float4){.9f + rx * (.27f * (1.f/255.f)),
                                       .96f + qy * (.08f * (1.f/255.f)),
                                       .78f + ry * (.56f * (1.f/255.f)), 0};
        tint += ((Float4){.89f, .73f, .39f, 0} - tint) * (cubic((q[3] - .972f) / (1.f - .972f)) * .76f);
        b->tissue = tint * (.72f + r[3] * .5f + ((h2 >> 16) & 255) * (.14f * (1.f/255.f)));
        b->warm = .38f + r[3];
    }
}
