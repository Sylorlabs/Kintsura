// AArch64 FCVTZU truncates toward zero and saturates into unsigned 32 bits.
// Two further saturating narrows implement the original clamp to [0,255].
// Keep the four channels of one pixel together, preserving draw order.
static inline RGBA4 pack8(Float4 v) {
    uint16x4_t h = vqmovn_u32(vcvtq_u32_f32(v));
    uint8x8_t b = vqmovn_u16(vcombine_u16(h, h));
    RGBA4 pixel;
    memcpy(&pixel, &b, sizeof pixel);
    return pixel;
}
static inline Float4 rgb(const float *c) { return (Float4){c[0], c[1], c[2], 0}; }
static inline Float4 colorf(RGBA4 c) {
    uint32_t word;
    memcpy(&word, &c, sizeof word);
    uint8x8_t b = vreinterpret_u8_u32(vdup_n_u32(word));
    return vcvtq_f32_u32(vmovl_u16(vget_low_u16(vmovl_u8(b))));
}
