// Keep all four channels of one pixel in the low dword. The caller has
// already added .5. Clamp before truncating to keep the conversion in range.
#include <emmintrin.h>
#if !defined(__x86_64__) || !defined(__SSE2__) || defined(__SSE3__)
#error Build this experiment with -march=x86-64
#endif

static inline RGBA4 pack8(Float4 v) {
    v = _mm_min_ps(_mm_max_ps(v, _mm_setzero_ps()), _mm_set1_ps(255.f));
    __m128i words = _mm_cvttps_epi32(v);
    __m128i halves = _mm_packs_epi32(words, words);
    int bits = _mm_cvtsi128_si32(_mm_packus_epi16(halves, halves));
    RGBA4 pixel;
    memcpy(&pixel, &bits, sizeof pixel);
    return pixel;
}

static inline Float4 rgb(const float *c) { return (Float4){c[0], c[1], c[2], 0}; }
static inline Float4 colorf(RGBA4 c) {
    int bits;
    memcpy(&bits, &c, sizeof bits);
    __m128i bytes = _mm_cvtsi32_si128(bits);
    __m128i halves = _mm_unpacklo_epi8(bytes, _mm_setzero_si128());
    return _mm_cvtepi32_ps(_mm_unpacklo_epi16(halves, _mm_setzero_si128()));
}

