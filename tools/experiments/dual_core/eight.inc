// Table keyed by eight scanline lengths, two bits each. The low three bits
// of each byte choose the row. Bits 3 and 4 add the x offset within it.
// First byte also holds the fragment count, zero for large or empty cases.
static uint8x8_t rows8[65536];
static void make_rows8(void) {
    for (int key = 0; key < 65536; ++key) {
        int n = 0;
        uint8x8_t rows = {};
        for (int y = 0; y < 8; ++y) {
            int w = key >> (2*y) & 3;
            for (int x = 0; x < w; ++x)
                if (n < 8) rows[n++] = y + (x << 3);
        }
        if (n < 8) rows[0] |= n << 5;
        rows8[key] = rows;
    }
}

static inline int32x4_t crossing4(const Pt *a, float slope, Float4 y) {
    return vcvtpq_s32_f32(a->xx + slope * (y - a->yy) - .5f);
}
static inline uint8x8_t clamp_x(int32x4_t a, int32x4_t b) {
    return vmin_u8(vqmovn_u16(vcombine_u16(vqmovun_s32(a),vqmovun_s32(b))), vdup_n_u8(SW));
}

static void eight(Pending *pending, const Pt *a, const Pt *b, const Pt *c, float k, float dew) {
    // Sort as in the scalar path. A tie keeps the earlier vertex first.
    if (a->yy > b->yy) { const Pt *tmp = a; a=b; b=tmp; }
    if (b->yy > c->yy) { const Pt *tmp = b; b=c; c=tmp; }
    if (a->yy > b->yy) { const Pt *tmp = a; a=b; b=tmp; }
    int lo = SDL_max(0, lower(a->yy)), hi = SDL_min(SH, lower(c->yy));
    if (lo >= hi) return;
    if (__builtin_expect(hi-lo > 8, 0)) goto scalar;
    // A horizontal sub-edge is never selected. Its denominator can safely
    // be replaced by the smallest positive step of the quantized grid.
    float ac = (c->xx-a->xx) / (c->yy-a->yy);
    float ab = (b->xx-a->xx) / fmaxf(b->yy-a->yy, 1.f/256.f);
    float bc = (c->xx-b->xx) / fmaxf(c->yy-b->yy, 1.f/256.f);
    Float4 y0 = (Float4){.5f,1.5f,2.5f,3.5f} + (float)lo, y1 = y0+4.f;
    uint8x8_t e = clamp_x(crossing4(a,ac,y0), crossing4(a,ac,y1));
    uint8x8_t f = clamp_x(vbslq_s32(vcltq_f32(y0,vdupq_n_f32(b->yy)),crossing4(a,ab,y0),crossing4(b,bc,y0)),
                           vbslq_s32(vcltq_f32(y1,vdupq_n_f32(b->yy)),crossing4(a,ab,y1),crossing4(b,bc,y1)));
    uint8x8_t valid = vclt_u8((uint8x8_t){0,1,2,3,4,5,6,7},vdup_n_u8(hi-lo));
    uint8x8_t widths = vabd_u8(e,f) & valid;
    if (__builtin_expect(vmaxv_u8(widths) > 3, 0)) goto scalar;
    int key = vaddvq_u16(vmull_u8(widths,(uint8x8_t){1,4,16,64,1,4,16,64}) *
                         (uint16x8_t){1,1,1,1,256,256,256,256});
    uint8x8_t codes = rows8[key];
    int count = codes[0] >> 5;
    if (!count) {
        if (!key) return;
        goto scalar;
    }
    uint8x8_t rows = codes & vdup_n_u8(7);
    uint8x8_t xs = vtbl1_u8(vmin_u8(e,f),rows) + (vshr_n_u8(codes,3)&vdup_n_u8(3));
    uint8x8_t ys = rows + vdup_n_u8(lo);
    float bx = b->x-a->x, by = b->y-a->y, cx = c->x-a->x, cy = c->y-a->y;
    float det = bx*cy-by*cx;
    if (fabsf(det) < .00001f) return;
    float inv = 1.f/det;
    Float4 da = b->attr-a->attr, db = c->attr-a->attr;
    Float4 ca = b->base-a->base, cb = c->base-a->base;
    if (pending->used >= LIMIT) shade_pending(pending);
    for (int j = 0; j < count; j += 4) {
        uint32x4_t x = vmovl_u16(vget_low_u16(vmovl_u8(xs)));
        uint32x4_t y = vmovl_u16(vget_low_u16(vmovl_u8(ys)));
        Float4 dx = vcvtq_f32_u32(x) + .5f - a->x;
        Float4 dy = vcvtq_f32_u32(y) + .5f - a->y;
        Float4 p = (dx*cy - dy*cx)*inv, q = (dy*bx - dx*by)*inv;
        float32x4x4_t attr, col;
#pragma GCC unroll 3
        for (int i = 0; i < 3; ++i) {
            attr.val[i] = a->attr[i] + da[i]*p + db[i]*q;
            col.val[i] = a->base[i] + ca[i]*p + cb[i]*q;
        }
        attr.val[3] = vdupq_n_f32(k);
        col.val[3] = vdupq_n_f32(dew);
        int pos = pending->used + j;
        vst4q_f32((float *)(pending->attr + pos), attr);
        vst4q_f32((float *)(pending->col + pos), col);
        vst1q_s32(pending->offset + pos, vreinterpretq_s32_u32(y*SW+x));
        xs = vext_u8(xs,xs,4);
        ys = vext_u8(ys,ys,4);
    }
    pending->used += count;
    return;
scalar:
    span_tri(pending,a,b,c,k,dew);
}
