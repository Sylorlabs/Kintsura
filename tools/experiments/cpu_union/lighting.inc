// Match the guest's exp2 and log2 on normalized inputs. Coefficients fit
// from a uniform FP32 probe, with separate even/odd FMA chains. No image,
// scene positions, material state or event history participate in the fit.
static inline Float4 power_two(Float4 z) {
    z = vmaxq_f32(z, vdupq_n_f32(-126.f));
    Float4 n = vrndmq_f32(z), t = z - n, q = t*t;
    Float4 p = vfmaq_n_f32(vdupq_n_f32(.05582631752f), q, .001877576695f);
    Float4 r = vfmaq_n_f32(vdupq_n_f32(.2401536107f), q, .008989339694f);
    p = vfmaq_f32(vdupq_n_f32(.6931530833f), q, p);
    r = vfmaq_f32(vdupq_n_f32(1.f), q, r);
    Int4 exponent = vshlq_n_s32(vcvtq_s32_f32(n) + 127, 23);
    return vfmaq_f32(r, t, p) * vreinterpretq_f32_s32(exponent);
}

static inline Float4 glint21(Float4 base) {
    // base lies in [0,1]. Write base as 2^k * (1 + x), 0 <= x < 1.
    Int4 bits = vreinterpretq_s32_f32(base);
    Float4 k = vcvtq_f32_s32(vshrq_n_s32(bits, 23) - 127);
    Float4 x = vreinterpretq_f32_s32((bits & 0x7fffff) | 0x3f800000) - 1.f;
    Float4 t = x / (2.f + x), q = t*t, q2 = q*q;
    Float4 p = vfmaq_n_f32(vdupq_n_f32(.961791575f), q2, .4033438563f);
    Float4 r = vfmaq_n_f32(vdupq_n_f32(.5774403214f), q2, .4067180455f);
    r = vfmaq_f32(vdupq_n_f32(2.885390043f), q2, r);
    Float4 log2base = vfmaq_f32(k, t, vfmaq_f32(r, q, p));
    return vbslq_f32(vcgtq_f32(base, vdupq_n_f32(0)), power_two(log2base * 21.f), vdupq_n_f32(0));
}
