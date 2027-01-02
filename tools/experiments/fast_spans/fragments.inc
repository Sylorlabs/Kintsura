#include <arm_neon.h>

// Reserve at least one full scanline after the threshold. Keep the attributes
// in fragment order and use the spare fourth lanes for the two blade constants.
enum { LIMIT = 128, CAP = LIMIT + SW };
typedef struct {
    RGBA4 *dst;
    int used;
    Float4 attr[CAP], col[CAP];
    int offset[CAP];
} Pending;

static inline Float4 cubic4(Float4 x) {
    x = vmaxq_f32(vdupq_n_f32(0), vminq_f32(x, vdupq_n_f32(1)));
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
    // Round up the final batch by duplicating a valid fragment. Suppress all
    // padded writes, even if several real lanes address the same pixel.
    for (int i = p->used; i % 4; ++i) {
        p->attr[i] = p->attr[i-1];
        p->col[i] = p->col[i-1];
        p->offset[i] = p->offset[i-1];
    }
    for (int i = 0; i < p->used; i += 4) {
        const int *index = p->offset + i;
        float32x4x4_t a = vld4q_f32((const float *)(p->attr + i));
        float32x4x4_t c = vld4q_f32((const float *)(p->col + i));
        Float4 line = a.val[0], t = a.val[1], normal = a.val[2], k = a.val[3], dew = c.val[3];
        Float4 spec = vmaxq_f32(vdupq_n_f32(0), 1.f - vabsq_f32(normal + line * .28f - .1f));
        Float4 y = spec * spec;
        y = y * y;
        Float4 z = y * y;
        Float4 gloss = (z * z * y * spec) * k;
        gloss += dew * (1.f - cubic4(vabsq_f32(t - .78f) / .081f));
        Float4 light = (.96f - .16f * line + .1f * normal + .10f * (1.f - cubic4(vabsq_f32(line) / .22f))) *
                       (.76f + .24f * cubic4(t / .6f));
        Float4 alpha = lookup4(coverage, index) *
                       (1.f - .23f * cubic4((vabsq_f32(line) - .76f) / .24f));
        Float4 shade = lookup4(attenuation, index), scale = alpha * 255.f;
        c.val[0] = (c.val[0] * light + .89f * gloss) * shade * scale;
        c.val[1] = (c.val[1] * light + .97f * gloss) * shade * scale;
        c.val[2] = (c.val[2] * light + gloss) * shade * scale;
        c.val[3] = scale;
        Float4 src[4];
        vst4q_f32((float *)src, c);
        blend_lane(p->dst, index[0], src[0], alpha[0]);
        if (i + 1 < p->used) blend_lane(p->dst, index[1], src[1], alpha[1]);
        if (i + 2 < p->used) blend_lane(p->dst, index[2], src[2], alpha[2]);
        if (i + 3 < p->used) blend_lane(p->dst, index[3], src[3], alpha[3]);
    }
    p->used = 0;
}

