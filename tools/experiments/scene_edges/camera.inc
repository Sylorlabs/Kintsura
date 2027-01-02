static inline uint8x8_t lerp8(uint8x8_t a, uint8x8_t b, uint8x8_t weight) {
    uint16x8_t delta = vsubq_u16(vmull_u8(b, weight), vmull_u8(a, weight));
    return vadd_u8(a, vshrn_n_u16(delta, 8));
}
static inline uint8x16_t lerp16(uint8x16_t a, uint8x16_t b, uint8x16_t w) {
    return vcombine_u8(lerp8(vget_low_u8(a), vget_low_u8(b), vget_low_u8(w)),
                       lerp8(vget_high_u8(a), vget_high_u8(b), vget_high_u8(w)));
}
// Interpolate both UV components for all four lanes. Tiny cross-axis slopes
// introduced by clipping affect the last bit of some bilinear weights.
static inline int32x4_t coordinates(const Facet *t, int lane, int size, Float4 x, float y) {
    Float4 dx = vdupq_n_f32(t->dx[lane]), dy = vdupq_n_f32(t->dy[lane]);
    Float4 u = vfmaq_f32(vdupq_n_f32(t->origin[lane]), dx, x);
    u = vfmaq_n_f32(u, dy, y);
    return vcvtnq_s32_f32(u * (float)(size * 256)) - 128;
}
static inline uint8x16_t replicate_low_byte(int32x4_t v) {
    return vqtbl1q_u8(vreinterpretq_u8_s32(v), (uint8x16_t){0,0,0,0,4,4,4,4,8,8,8,8,12,12,12,12});
}
static inline uint8x16_t horizontal(const RGBA4 *p, uint8x16_t shuffle, uint8x16_t weight) {
    return lerp16(vqtbl1q_u8(vld1q_u8((const uint8_t *)p), shuffle),
                  vqtbl1q_u8(vld1q_u8((const uint8_t *)(p+1)), shuffle), weight);
}
static inline RGBA4 sample_one(int u, int v) {
    int col = u >> 8, row = v >> 8;
    if ((unsigned)col >= WIDTH-1 || (unsigned)row >= HEIGHT-1) abort();
    RGBA4 pixel;
    int wx = u & 255, wy = v & 255;
    for (int c = 0; c < 4; c++) {
        const RGBA4 *p = conservatory[row] + col, *q = conservatory[row+1] + col;
        int a = (p[0][c]*(256-wx) + p[1][c]*wx) >> 8;
        int b = (q[0][c]*(256-wx) + q[1][c]*wx) >> 8;
        pixel[c] = (a*(256-wy) + b*wy) >> 8;
    }
    return pixel;
}
static inline void texture_line(RGBA4 *dst, int count, const Facet *t, int x, int y) {
    Float4 xs = (Float4){0,1,2,3} + (float)x;
    for (; count >= 4; count -= 4, dst += 4, x += 4, xs += 4.f) {
        int32x4_t u = coordinates(t, 0, WIDTH, xs, HEIGHT-1-y);
        int32x4_t v = coordinates(t, 1, HEIGHT, xs, HEIGHT-1-y);
        int32x4_t rows = vshrq_n_s32(v, 8), cols = vshrq_n_s32(u, 8);
        int row = rows[0], col = cols[0];
        if (__builtin_expect(rows[3] != row || (unsigned)(cols[3]-col) > 3 ||
                             (unsigned)row >= HEIGHT-1 || (unsigned)col >= WIDTH-4, 0)) {
            for (int j = 0; j < 4; j++) dst[j] = sample_one(u[j], v[j]);
            continue;
        }
        // Each coordinate plane is monotone over this span. The endpoints
        // bound all accesses to one 5 by 2 source rectangle.
        uint8x16_t shuffle = replicate_low_byte((cols-col)*4) +
            (uint8x16_t){0,1,2,3,0,1,2,3,0,1,2,3,0,1,2,3};
        uint8x16_t wx = replicate_low_byte(u);
        uint8x16_t a = horizontal(conservatory[row]+col, shuffle, wx);
        uint8x16_t b = horizontal(conservatory[row+1]+col, shuffle, wx);
        vst1q_u8((uint8_t *)dst, lerp16(a, b, replicate_low_byte(v)));
    }
    for (; count; --count, ++dst, ++x) {
        Float4 uv = shade(t,x,y);
        int u = (int)nearbyintf(uv[0]*WIDTH*256) - 128;
        int v = (int)nearbyintf(uv[1]*HEIGHT*256) - 128;
        *dst = sample_one(u, v);
    }
}
