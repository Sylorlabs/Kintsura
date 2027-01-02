// The X image is also the scene surface. Each worker converts its own rows
// in place once both labels have been applied. The RGB-only GL configuration
// always reads back alpha 255. The eight-bit configuration retains true alpha.
static uint8x16_t xmask;
static inline void to_xframe(int y) {
    uint8_t *row = (uint8_t *)pixels[y];
    for (int x = 0; x < WIDTH*4; x += 16) {
        uint8x16_t order = {2,1,0,3,6,5,4,7,10,9,8,11,14,13,12,15};
        vst1q_u8(row+x, vqtbl1q_u8(vld1q_u8(row+x), order) | xmask);
    }
}
