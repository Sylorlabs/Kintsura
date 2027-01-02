// Specialized scan conversion trial for the 100-control, 1280 x 800 benchmark.
// Same five triangles per blade. Once per-frame color transfer, no CPU readback.
typedef float Float4 __attribute__((vector_size(16)));
typedef int Int4 __attribute__((vector_size(16)));
typedef unsigned char RGBA4 __attribute__((vector_size(4)));
enum { SW = 112, SH = 56, GRID = 10, BLADES = 564, STRIP = SW * GRID };
static RGBA4 atlas_rgba[SH * GRID * STRIP];
static float attenuation[SW * SH], coverage[SW * SH];
typedef struct {
    float anchor_x, anchor_y, width, length, axis_x, curve_x, curve_y;
    unsigned a, b, c, d;
    float sx, sy, spec, dew;
    Float4 tissue;
    float warm;
} Root;
typedef struct {
    Root roots[BLADES];
    RGBA4 soil[SH * SW];
    float tint[4];
    int seed;
    bool valid;
} Stand;
static Stand stand[100];

static inline float sat(float x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
static inline float cubic(float x) {
    x = sat(x);
    return x * x * (3 - 2 * x);
}
static inline float sqr(float x) { return x * x; }
static inline float part(float x) { return x - floorf(x); }
static inline int lower(float x) { return (int)ceilf(x - .5f); }
static float noise(float x, float y) {
    float a = part(x * .1031f), b = part(y * .1030f), c = part(x * .0973f);
    float p = a * (b + 33.33f) + b * (c + 33.33f) + c * (a + 33.33f);
    return part((a + p + b + p) * (c + p));
}
static float field(float x, float y) {
    float u = cubic(part(x)), v = cubic(part(y));
    x = floorf(x);
    y = floorf(y);
    return mix(mix(noise(x, y), noise(x + 1, y), u), mix(noise(x, y + 1), noise(x + 1, y + 1), u), v);
}
static inline uint32_t bits(uint32_t x) {
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    return x ^ (x >> 16);
}
static inline Float4 vary(uint32_t h) {
    return (Float4){(float)(h & 255), (float)((h >> 8) & 255), (float)((h >> 16) & 255), (float)(h >> 24)} *
           (1.f / 255.f);
}
static inline RGBA4 pack8(Float4 v) {
#ifdef __clang__
    Float4 white = {255, 255, 255, 255}, black = {0, 0, 0, 0};
    v = __builtin_elementwise_max(black, __builtin_elementwise_min(v, white));
#else
    for (int i = 0; i < 4; i++)
        v[i] = v[i] < 0.f ? 0.f : v[i] > 255.f ? 255.f : v[i];
#endif
    return __builtin_convertvector(__builtin_convertvector(v, Int4), RGBA4);
}
static inline Float4 rgb(const float *c) { return (Float4){c[0], c[1], c[2], 0}; }
static inline Float4 colorf(RGBA4 c) {
    return __builtin_convertvector(__builtin_convertvector(c, Int4), Float4);
}
static void shade_grid(void) {
    for (int y = 0; y < SH; y++)
        for (int x = 0; x < SW; x++) {
            float xx = x + .5f, yy = y + .5f, r = SH * .24f;
            float u = fabsf(xx - SW * .5f) - (SW * .5f - r), v = fabsf(yy - SH * .5f) - (SH * .5f - r);
            float e = sqrtf(sqr(fmaxf(0, u)) + sqr(fmaxf(0, v))) + fminf(0, fmaxf(u, v)) - r;
            coverage[y * SW + x] = 1.f - cubic((e + .84f) / .84f);
            attenuation[y * SW + x] = (.88f + .19f * (1.f - yy / SH) + .046f * (.5f - xx / SW)) *
                                      (1.f - .28f * expf(-fmaxf(0, -e) * .29f));
        }
}
static void landscape(Stand *s, Surface *m) {
    int seed = (int)m->motion[SEED];
    if (s->valid && seed == s->seed && !memcmp(s->tint, m->tint, sizeof s->tint))
        return;
    const float reach = SH * .27f * m->tint[3];
    const Float4 green = rgb(m->tint);
    s->valid = true;
    s->seed = seed;
    memcpy(s->tint, m->tint, sizeof s->tint);
    for (int y = 0; y < SH; y++)
        for (int x = 0; x < SW; x++) {
            int k = y * SW + x;
            float a = x + .5f + (seed % 100), b = y + .5f + (seed % 100);
            float turf =
                field(a * .16f, b * .16f) * .27f + .30f * noise(floorf(a * 1.7f), floorf(b * 1.7f));
            Float4 c = green * ((turf + .23f) * attenuation[k]);
            c[3] = 1;
            s->soil[k] = pack8(c * (coverage[k] * 255.f) + .5f);
        }
    for (unsigned id = 0; id < BLADES; id++) {
        uint32_t h = bits(id + (uint32_t)seed * 8137u);
        Float4 r = vary(h), q = vary(bits(h ^ 0x35235dbdu));
        float u = part(fmaf(id, .61803398875f, (r[0] - .5f) * .023f) + q[1] * .003f);
        float v = (id + r[1]) / BLADES;
        Root *b = &s->roots[id];
        float top = fminf(reach * .46f, SH * .24f);
        float x = b->anchor_x = fmaf(u, SW - 2, 1.f);
        float y = b->anchor_y = fmaf(v, SH - 1.5f - top, top);
        float sx = fminf(NX - 1, fmaxf(0, x / SW * NX - .5f));
        float sy = fminf(NY - 1, fmaxf(0, (y - reach * .47f) / SH * NY - .5f));
        b->a = ((int)sy * NX + (int)sx) * 8;
        b->b = b->a + (sx < NX - 1 ? 8 : 0);
        b->c = b->a + (sy < NY - 1 ? 8 * NX : 0);
        b->d = b->c + (b->b - b->a);
        b->sx = part(sx);
        b->sy = part(sy);
        float clump = sinf(fmaf(seed, .01f, fmaf(x, .112f, y * .079f)));
        b->length = reach * (.51f + r[2] * .72f + .14f * clump);
        float lean = (r[1] - .52f) * 1.25f + .26f * clump + .15f;
        b->axis_x = lean * .5f;
        b->curve_x = lean * .65f;
        b->curve_y = fabsf(lean) * .28f;
        b->width = (.39f + .99f * q[0]) * .82f;
        b->spec = .04f + .24f * q[1];
        b->dew = cubic((q[2] - .957f) / .043f) * .83f;
        Float4 tint = green * (Float4){.9f + r[0] * .27f, .96f + q[1] * .08f, .78f + r[1] * .56f, 0};
        tint += ((Float4){.89f, .73f, .39f, 0} - tint) * (cubic((q[3] - .972f) / .028f) * .76f);
        b->tissue = tint * (.72f + r[3] * .5f + q[2] * .14f);
        b->warm = .38f + r[3];
    }
}
// Pixel centers use the same 1/256 subpixel coverage rule as the test GL
// rasterizer. Interpolate at the original vertices to retain color gradients.
typedef struct {
    float x, y, xx, yy;
    Float4 attr, base;
} Pt;
static inline float quant(float x) { return nearbyintf(x * 256.f) / 256.f; }
static inline float fast21(float x) {
    float y = sqr(x);
    y = sqr(y);
    return sqr(sqr(y)) * y * x;
}
static inline void fragment(RGBA4 *dst, int offset, Float4 a, Float4 col, float k, float dew) {
    float line = a[0], t = a[1], normal = a[2];
    float spec = fmaxf(0.f, 1.f - fabsf(normal + line * .28f - .1f));
    float gloss = fast21(spec) * k;
    if (dew > 0)
        gloss += dew * (1.f - cubic(fabsf(t - .78f) / .081f));
    float light = (.96f - .16f * line + .1f * normal + .10f * (1.f - cubic(fabsf(line) / .22f))) *
                  (.76f + .24f * cubic(t / .6f));
    float alpha = coverage[offset] * (1.f - .23f * cubic((fabsf(line) - .76f) / .24f));
    Float4 mixed = (col * light + (Float4){.89f, .97f, 1.f, 0} * gloss) * attenuation[offset];
    mixed[3] = 1;
    *dst = pack8(mixed * (alpha * 255.f) + colorf(*dst) * (1.f - alpha) + .5f);
}
static inline void span_tri(RGBA4 *dst, const Pt *a, const Pt *b, const Pt *c, float k, float dew) {
    const Pt *temp;
    if (a->yy > b->yy) {
        temp = a;
        a = b;
        b = temp;
    }
    if (b->yy > c->yy) {
        temp = b;
        b = c;
        c = temp;
    }
    if (a->yy > b->yy) {
        temp = a;
        a = b;
        b = temp;
    }
    int lo = lower(a->yy), hi = lower(c->yy);
    if (lo < 0)
        lo = 0;
    if (hi > SH)
        hi = SH;
    if (lo >= hi)
        return;
    float bx = b->x - a->x, by = b->y - a->y, cx = c->x - a->x, cy = c->y - a->y;
    float det = bx * cy - by * cx;
    if (fabsf(det) < .00001f)
        return;
    float inv = 1.f / det;
    float slope = (c->xx - a->xx) / (c->yy - a->yy);
    int mid = lower(b->yy);
    Float4 a1 = b->attr - a->attr, a2 = c->attr - a->attr;
    Float4 b1 = b->base - a->base, b2 = c->base - a->base;
    for (int top = 0; top < 2; top++) {
        int y = top ? SDL_max(mid, lo) : lo, stop = top ? hi : SDL_min(hi, mid);
        if (y >= stop)
            continue;
        const Pt *v = top ? b : a, *w = top ? c : b;
        float second = (w->xx - v->xx) / (w->yy - v->yy);
        for (; y < stop; y++) {
            float yp = y + .5f;
            int l = lower(a->xx + slope * (yp - a->yy)), r = lower(v->xx + second * (yp - v->yy));
            if (l > r) {
                int j = r;
                r = l;
                l = j;
            }
            if (l < 0)
                l = 0;
            if (r > SW)
                r = SW;
            for (int x = l; x < r; x++) {
                float yp0 = yp - a->y, xp0 = x + .5f - a->x;
                float p = (xp0 * cy - yp0 * cx) * inv, q = (yp0 * bx - xp0 * by) * inv;
                fragment(dst + y * STRIP + x, y * SW + x, a->attr + a1 * p + a2 * q,
                         a->base + b1 * p + b2 * q, k, dew);
            }
        }
    }
}
static Float4 gather(const double *lane) { return (Float4){lane[0], lane[1], lane[4], lane[5]}; }
static inline Float4 mixv(Float4 a, Float4 b, float weight) { return a * (1.f - weight) + b * weight; }
static void cpu_strip(Surface *m, int j) {
    RGBA4 *dst = &atlas_rgba[(j / GRID) * SH * STRIP + (j % GRID) * SW];
    Stand *s = &stand[m->slot];
    landscape(s, m);
    for (int y = 0; y < SH; y++)
        memcpy(dst + y * STRIP, s->soil + y * SW, sizeof(RGBA4) * SW);
    const double *field = m->now;
    Float4 paint = rgb(m->paint);
    for (int id = 0; id < BLADES; id++) {
        const Root *b = &s->roots[id];
        Float4 d = mixv(mixv(gather(field + b->a), gather(field + b->b), b->sx),
                        mixv(gather(field + b->c), gather(field + b->d), b->sx), b->sy);
        float wet = mix(mix(field[b->a + 6], field[b->b + 6], b->sx),
                        mix(field[b->c + 6], field[b->d + 6], b->sx), b->sy);
        float mem = mix(mix(field[b->a + 7], field[b->b + 7], b->sx),
                        mix(field[b->c + 7], field[b->d + 7], b->sx), b->sy);
        float x = d[0] * 1.52f;
        float ax = b->axis_x, ay = -.98f / sqrtf(1 + x * x * .59f);
        float cx = b->curve_x + x, cy = b->curve_y + d[1] * 1.13f;
        float spec = b->spec * sat(1 - m->paint[3] + wet * .39f);
        Pt pts[7];
        for (int segment = 0; segment < 4; segment++) {
            float t = segment / 3.f;
            float tx = ax + 2 * t * cx, ty = ay + 2 * t * cy,
                  inverse = 1.f / sqrtf(tx * tx + ty * ty + .001f);
            float px = b->anchor_x + b->length * (t * ax + t * t * cx);
            float py = b->anchor_y + b->length * (t * ay + t * t * cy);
            float scale = b->width * (1.f - .87f * t * t);
            float goop = mix(d[2], d[3], cubic((t - .14f) / .7f));
            Float4 tissue =
                b->tissue * (.27f + .93f * t) + (Float4){.17f, .15f, .006f, 0} * (t * t * b->warm);
            tissue = mixv(tissue, paint * (.61f + .55f * t), sat(goop * 1.27f));
            Float4 color =
                mixv(tissue, paint * (.91f + .62f * t), mem) + paint * (mem * mem * (.18f + .44f * t));
            for (int side = 0; side < (segment == 3 ? 1 : 2); side++) {
                float sign = segment == 3 ? 0 : side == 0 ? -1.f : 1.f;
                float xx = px - sign * ty * inverse * scale, yy = py + sign * tx * inverse * scale;
                pts[2 * segment + side] =
                    (Pt){xx, yy, quant(xx), quant(yy), {sign, t, tx * inverse, 0}, color};
            }
        }
        for (int t = 0; t < 5; t++)
            span_tri(dst, pts + t, pts + t + 1, pts + t + 2, spec, b->dew);
    }
}
static bool span_draw(Batch *batch, int blades) {
    if (compatibility || !canvas_indexed() || getenv("KINTSURA_REFERENCE") || !getenv("KINTSURA_SPANS") ||
        batch->size != 100 || blades != BLADES || viewport.w != WIDTH || viewport.h != HEIGHT)
        return false;
    for (int j = 0; j < 100; j++) {
        Rect r = batch->rect[j];
        if (r.w != SW || r.h != SH || r.x != floorf(r.x) || r.y != floorf(r.y) ||
            (batch->visible[j]->kind & 255))
            return false;
    }
    static GLuint field_tex;
    if (!field_tex) {
        shade_grid();
        glGenTextures(1, &field_tex);
        glBindTexture(GL_TEXTURE_2D, field_tex);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, STRIP, SH * GRID, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
        fprintf(stderr, "Using five-triangle CPU rasterizer, %zu host bytes, %zu texture bytes\n",
                sizeof stand + sizeof atlas_rgba + sizeof attenuation + sizeof coverage, sizeof atlas_rgba);
    }
    parallel_tiles(batch, cpu_strip);
    glBindTexture(GL_TEXTURE_2D, field_tex);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, STRIP, SH * GRID, GL_RGBA, GL_UNSIGNED_BYTE, atlas_rgba);
    work.uploads += sizeof atlas_rgba;
    for (int j = 0; j < 100; j++) {
        float x = (j % GRID) * .1f, y = (j / GRID) * .1f;
        quad(batch->rect[j], x, y, x + .1f, y + .1f, 0xffffffff, 0xffffffff);
    }
    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
    GLuint backup = tiles[current].tex;
    tiles[current].tex = field_tex;
    flush();
    tiles[current].tex = backup;
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    overlay_pending = overlay_vao != 0 && !compatibility;
    return true;
}
