// Use a short Taylor expansion after reducing by a nearby power of two.
// For nonpositive edge depths in this control the reduced |x| <= log(2)/2.
static inline Float4 exponential(Float4 x) {
    Float4 n = vrndnq_f32(x * 1.44269504088896f);
    Float4 t = vfmaq_n_f32(x,n,-.693147180559945f);
    Float4 p = vfmaq_n_f32(vdupq_n_f32(1.f/720),t,1.f/5040);
    p = vfmaq_f32(vdupq_n_f32(1.f/120),t,p);
    p = vfmaq_f32(vdupq_n_f32(1.f/24),t,p);
    p = vfmaq_f32(vdupq_n_f32(1.f/6),t,p);
    p = vfmaq_f32(vdupq_n_f32(.5f),t,p);
    p = vfmaq_f32(vdupq_n_f32(1.f),t,p);
    p = vfmaq_f32(vdupq_n_f32(1.f),t,p);
    return p * vreinterpretq_f32_s32(vshlq_n_s32(vcvtq_s32_f32(n) + 127,23));
}
static inline Float4 mask4(Float4 xx, Float4 yy, Float4 *light) {
    const float r = SH*.24f;
    Float4 zero = vdupq_n_f32(0);
    Float4 u = vabsq_f32(xx - 56.f) - (56.f - r), v = vabsq_f32(yy - 28.f) - (28.f - r);
    Float4 a = vmaxq_f32(u,zero), b = vmaxq_f32(v,zero);
    Float4 e = vsqrtq_f32(a*a+b*b)+vminq_f32(zero,vmaxq_f32(u,v))-r;
    *light = (.88f + .19f*(1.f-yy/56.f) + .046f*(.5f-xx/112.f)) *
             (1.f - .28f * exponential(.29f * vminq_f32(e,zero)));
    return 1.f - cubic4((e+.84f)*(1.f/.84f));
}
