// Mesa packs premultiplied source to UNORM8 before blending, then scales
// the destination by the complement of the packed source alpha.
static inline uint8x8_t scale8(uint8x8_t a, uint8x8_t b);
static inline RGBA4 over(RGBA4 dst, RGBA4 src) {
    uint8x8_t a = {0}, b = {0};
    memcpy(&a, &src, sizeof src);
    memcpy(&b, &dst, sizeof dst);
    a = vqadd_u8(a, scale8(b, vmvn_u8(vdup_lane_u8(a, 3))));
    memcpy(&dst, &a, sizeof dst);
    return dst;
}
static inline void blend_lane(Pending *p, int i, RGBA4 src) {
    int y = i / SW, x = i % SW;
    RGBA4 *pixel = p->dst + y * STRIP + x;
    if ((*pixel)[3] == 255) {
        *pixel = over(*pixel, src);
    } else {
        uint32_t packed;
        memcpy(&packed, &src, sizeof packed);
        if (!packed) return;
        Rim *rim = p->rim;
        int n = ++rim->count;
        if (n >= MAX_HITS) abort();
        rim->hits[n].x = x;
        rim->hits[n].next = 0;
        rim->hits[n].color = src;
        if (rim->head[y]) rim->hits[rim->tail[y]].next = n;
        else rim->head[y] = n;
        rim->tail[y] = n;
    }
}
static inline void blend_rim(RGBA4 *dst, int owner, int y) {
    const Rim *r = rims + owner;
    for (int i = r->head[y]; i; i = r->hits[i].next) {
        int x = r->hits[i].x;
        dst[x] = over(dst[x], r->hits[i].color);
    }
}
