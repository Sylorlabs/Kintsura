// Four adjacent outputs span either four or five source samples per row.
// Widen before the two truncated lerps to retain full 8-bit texture weights.
typedef struct {
    int offset;
    uint8x16_t shuffle, weight;
} Columns;
static Columns columns[WIDTH / 4];
static void map_columns(void) {
    for (int x = 0; x < WIDTH; x += 4) {
        Columns *p = columns + x/4;
        for (int j = 0; j < 4; ++j) {
            int u = (int)nearbyintf(((x+j+.5f-view.x)*(WIDTH / view.w) - .5f)*256.f);
            if (!j) p->offset = u >> 8;
            for (int i = 0; i < 4; ++i) {
                p->shuffle[j*4+i] = ((u >> 8) - p->offset)*4 + i;
                p->weight[j*4+i] = u & 255;
            }
        }
        if (p->offset < 0 || p->offset + 4 >= WIDTH) abort();
    }
}
static inline uint8x8_t lerp8(uint8x8_t a, uint8x8_t b, uint8x8_t weight) {
    uint16x8_t delta = vsubq_u16(vmull_u8(b, weight), vmull_u8(a, weight));
    return vadd_u8(a, vshrn_n_u16(delta, 8));
}
static inline uint8x16_t lerp16(uint8x16_t a, uint8x16_t b, uint8x16_t w) {
    return vcombine_u8(lerp8(vget_low_u8(a), vget_low_u8(b), vget_low_u8(w)),
                       lerp8(vget_high_u8(a), vget_high_u8(b), vget_high_u8(w)));
}
static inline uint8x16_t sample4(const RGBA4 *row, const Columns *c) {
    const RGBA4 *p = row + c->offset;
    return lerp16(vqtbl1q_u8(vld1q_u8((const uint8_t *)p), c->shuffle),
                  vqtbl1q_u8(vld1q_u8((const uint8_t *)(p+1)), c->shuffle), c->weight);
}
static void sample_row(int y) {
    int v = (int)nearbyintf((HEIGHT - .5f - (y+.5f-view.y)*(HEIGHT / view.h))*256.f);
    int row = v >> 8;
    if (row < 0 || row+1 >= HEIGHT) abort();
    uint8x16_t w = vdupq_n_u8(v & 255);
    for (int x = 0; x < WIDTH; x += 4) {
        const Columns *c = columns + x/4;
        uint8x16_t a = sample4(conservatory[row], c);
        uint8x16_t b = sample4(conservatory[row+1], c);
        vst1q_u8((uint8_t *)&pixels[HEIGHT-1-y][x], lerp16(a, b, w));
    }
}
