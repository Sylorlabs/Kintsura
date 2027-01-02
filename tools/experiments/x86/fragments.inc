// As in fast_spans, reserve space for a complete row after the last check.
// LIMIT + SW is a multiple of four, so the last padded group also fits.
enum { LIMIT = 128, CAP = LIMIT + SW };
_Static_assert(CAP % 4 == 0, "partial group can overrun pending buffer");
typedef struct {
    RGBA4 *dst;
    int used;
    Float4 attr[CAP], col[CAP];
    int offset[CAP];
} Pending;

static inline Float4 abs4(Float4 v) {
    return _mm_andnot_ps(_mm_set1_ps(-0.f), v);
}
static inline Float4 cubic4(Float4 x) {
    x = _mm_max_ps(_mm_setzero_ps(), _mm_min_ps(x, _mm_set1_ps(1.f)));
    return x * x * (3.f - 2.f * x);
}
static inline Float4 lookup4(const float *map, const int *i) {
    return (Float4){map[i[0]], map[i[1]], map[i[2]], map[i[3]]};
}
static inline void blend_lane(RGBA4 *dst, int i, Float4 src, float alpha) {
    RGBA4 *pixel = dst + i / SW * STRIP + i % SW;
    *pixel = pack8(src + colorf(*pixel) * (1.f - alpha) + .5f);
}

static void shade_pending(Pending *p) {
    // Copies have valid table indices and never commit a pixel.
    for (int i = p->used; i % 4; ++i) {
        p->attr[i] = p->attr[i-1];
        p->col[i] = p->col[i-1];
        p->offset[i] = p->offset[i-1];
    }
    for (int i = 0; i < p->used; i += 4) {
        const int *index = p->offset + i;
        Float4 line = p->attr[i], t = p->attr[i+1], normal = p->attr[i+2], k = p->attr[i+3];
        Float4 r = p->col[i], g = p->col[i+1], b = p->col[i+2], dew = p->col[i+3];
        _MM_TRANSPOSE4_PS(line, t, normal, k);
        _MM_TRANSPOSE4_PS(r, g, b, dew);

        Float4 spec = _mm_max_ps(_mm_setzero_ps(), 1.f - abs4(normal + line * .28f - .1f));
        Float4 y = spec * spec;
        y = y * y;
        Float4 z = y * y;
        Float4 gloss = (z * z * y * spec) * k;
        gloss += dew * (1.f - cubic4(abs4(t - .78f) / .081f));
        Float4 light = (.96f - .16f * line + .1f * normal + .10f * (1.f - cubic4(abs4(line) / .22f))) *
                       (.76f + .24f * cubic4(t / .6f));
        Float4 alpha = lookup4(coverage, index) * (1.f - .23f * cubic4((abs4(line) - .76f) / .24f));
        Float4 shade = lookup4(attenuation, index), scale = alpha * 255.f;
        r = (r * light + .89f * gloss) * shade * scale;
        g = (g * light + .97f * gloss) * shade * scale;
        b = (b * light + gloss) * shade * scale;
        _MM_TRANSPOSE4_PS(r, g, b, scale);

        // Now each register is RGBA for one fragment. Consecutive fragments
        // can land on the same pixel, so read the destination in draw order.
        blend_lane(p->dst, index[0], r, alpha[0]);
        if (i + 1 < p->used) blend_lane(p->dst, index[1], g, alpha[1]);
        if (i + 2 < p->used) blend_lane(p->dst, index[2], b, alpha[2]);
        if (i + 3 < p->used) blend_lane(p->dst, index[3], scale, alpha[3]);
    }
    p->used = 0;
}

