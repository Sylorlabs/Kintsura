// Pair the two sides of a blade in XYXY order. Both x and y round their
// viewport products before carry normalization. For clip zero the synthesized
// tiny number vanishes on adding the half-viewport, as in the scalar path.
static inline Float4 snap_pair(Float4 local, Float4 origin) {
    const Float4 factor = {2.f / WIDTH, 2.f / HEIGHT, 2.f / WIDTH, 2.f / HEIGHT};
    const Float4 half = {.5f * WIDTH, .5f * HEIGHT, .5f * WIDTH, .5f * HEIGHT};
    Float4 clip = vfmaq_f32(vdupq_n_f32(-1), local + origin, factor);
    uint32x4_t word = vreinterpretq_u32_f32(clip);
    uint32x4_t sig = (word & 0x7fffffu) | 0x800000u;
    const uint32x4_t scale = {20, 25, 20, 25}, bias = {8, 7, 8, 7};
    uint32x4_t product = vrshrq_n_u32(sig * scale, 4);
    uint32x4_t carry = product >> 24;
    word = (word & 0xff800000u) + ((bias + carry) << 23) +
           vshlq_u32(product, -vreinterpretq_s32_u32(carry));
    Float4 screen = vreinterpretq_f32_u32(word) + half;
    return vrndmq_f32((screen - origin) * 256.f + .5f) * (1.f / 256.f);
}
