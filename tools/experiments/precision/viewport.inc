// Empirical M5 viewport model for 1280 by 800. The two half sizes are
// (5 / 4) * 2^9 and (25 / 16) * 2^8. Round before normalizing a carry.
// Finite binary32 input only. A subnormal product vanishes on translation.
static inline float scaled_clip(float clip, unsigned numerator, unsigned shift, unsigned exponent) {
    uint32_t word;
    memcpy(&word, &clip, sizeof word);
    if (!(word & 0x7f800000u))
        return 0;
    unsigned significand = (word & 0x7fffffu) | 0x800000u;
    unsigned product = (significand * numerator + (1u << (shift - 1))) >> shift;
    unsigned carry = product >> 24;
    word = (word & 0xff800000u) + ((exponent + carry - 1) << 23) + (product >> carry);
    memcpy(&clip, &word, sizeof clip);
    return clip;
}
static inline float snap(float local, float origin, bool vertical) {
    float clip = fmaf(origin + local, vertical ? 2.f / HEIGHT : 2.f / WIDTH, -1.f);
    float screen = vertical ? scaled_clip(clip, 25, 4, 8) + .5f * HEIGHT
                            : scaled_clip(clip, 5, 2, 9) + .5f * WIDTH;
    return floorf((screen - origin) * 256.f + .5f) / 256.f;
}

// Evaluate the half-open scan interval in 1/256-pixel units. For a negative
// numerator either result clamps to zero. Only active edges have dy > 0.
// Use wide intermediates even for tips bending outside the clipped tile.
static inline int boundary(const Pt *v, const Pt *w, int y) {
    int dx = (int)((w->x - v->x) * 256), dy = (int)((w->y - v->y) * 256);
    int yp = y * 256 + 128 - (int)(v->y * 256);
    int x = (int)(v->x * 256) - 128;
    int d = 256 * dy;
    return (int)(((int64_t)x * dy + (int64_t)dx * yp + d - 1) / d);
}
static Rect tile[100];
