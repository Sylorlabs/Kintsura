// One 8-row job per slot. Never sort triangles within a band.
enum { BANDS = HEIGHT / 8, TRIS = MAX_VERTICES / 3 };
_Static_assert(BANDS == 100 && TRIS < 65536, "fixed grid");
static Row conservatory[HEIGHT];
static Rect view;
typedef struct {
    float x, y, xx, yy;
    Float4 color;
} Corner;
typedef struct {
    Corner a, b, c;
    Float4 dx, dy;
    int lo, mid, hi;
    float ac, ab, bc;
    bool opaque;
} Facet;
static Facet facets[TRIS];
static unsigned short order[BANDS][TRIS];
static int used_in[BANDS];

// Quantize ties toward larger GL window coordinates.
static Corner snap(float x, float y, Float4 color) {
    return (Corner){x, y, floorf(x*256.f+.5f)/256.f, ceilf(y*256.f-.5f)/256.f, color};
}
static Corner corner(SDL_Vertex p) {
    float x = fmaf(p.position.x / 640.f - 1, 640, 640);
    float y = fmaf(p.position.y / 400.f - 1, 400, 400);
    SDL_Color c = p.color;
    return snap(x, y, (Float4){c.r, c.g, c.b, c.a} * (1.f/255.f));
}
static inline void sort_y(Corner *a, Corner *b) {
    if (a->yy > b->yy) {
        Corner tmp = *a;
        *a = *b;
        *b = tmp;
    }
}
static int total;
static void bin_triangle(Corner a, Corner b, Corner c) {
    sort_y(&a, &b);
    sort_y(&b, &c);
    sort_y(&a, &b);
    int lo = SDL_max(0, (int)floorf(a.yy + .5f)), hi = SDL_min(HEIGHT, (int)floorf(c.yy + .5f));
    if (lo >= hi) return;
    float bx = b.x-a.x, by = b.y-a.y, cx = c.x-a.x, cy = c.y-a.y;
    float area = bx*cy - cx*by;
    if (area == 0) return;
    float inv = 1.f/area;
    Float4 db = b.color - a.color, dc = c.color - a.color;
    if (total == TRIS) abort();
    int id = total++;
    facets[id] = (Facet){
        a, b, c, (db*cy - dc*by)*inv, (dc*bx - db*cx)*inv,
        lo, (int)floorf(b.yy + .5f), hi,
        (c.xx-a.xx)/(c.yy-a.yy), b.yy == a.yy ? 0 : (b.xx-a.xx)/(b.yy-a.yy),
        b.yy == c.yy ? 0 : (c.xx-b.xx)/(c.yy-b.yy),
        a.color[3] == 1.f && b.color[3] == 1.f && c.color[3] == 1.f
    };
    for (int k = lo / 8; k <= (hi-1)/8; ++k)
        order[k][used_in[k]++] = id;
}
static float distance_to_edge(Corner p, int edge) {
    switch (edge) {
    case 0: return HEIGHT - p.y;
    case 1: return p.x;
    case 2: return WIDTH - p.x;
    default: return p.y;
    }
}
static void clip_triangle(Corner a, Corner b, Corner c) {
    // A convex triangle gains at most one vertex per viewport plane.
    Corner in[8] = {a, b, c}, out[8];
    int n = 3;
    for (int k = 0; k < 4 && n; ++k) {
        int m = 0;
        for (int j = 0; j < n; j++) {
            Corner p = in[j], q = in[(j+1)%n];
            float dp = distance_to_edge(p, k), dq = distance_to_edge(q, k);
            if (dp >= 0) out[m++] = p;
            if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
                float f = dp/(dp-dq);
                out[m++] = snap(p.x+(q.x-p.x)*f, p.y+(q.y-p.y)*f, p.color+(q.color-p.color)*f);
            }
        }
        n = m;
        memcpy(in, out, n*sizeof *out);
    }
    for (int j = 2; j < n; j++) bin_triangle(in[0], in[j-1], in[j]);
}
static inline bool outside(Corner p) {
    return p.x < 0 || p.y < 0 || p.x > WIDTH || p.y > HEIGHT;
}
static bool capture_geometry(void) {
    if (!raster) return false;
    for (int i = 0; i < vertices; i += 3) {
        Corner a = corner(stream[i]), b = corner(stream[i+1]), c = corner(stream[i+2]);
        if (outside(a) || outside(b) || outside(c))
            clip_triangle(a, b, c);
        else
            bin_triangle(a, b, c);
    }
    vertices = 0;
    return true;
}
static inline uint16x4_t unorm(Float4 f) {
    return vqmovn_u32(vcvtnq_u32_f32(f*255.f));
}
static inline uint8x8_t pair(Float4 a, Float4 b) {
    return vqmovn_u16(vcombine_u16(unorm(a), unorm(b)));
}
static inline void shade_line(RGBA4 *dst, int count, Float4 color, Float4 dx, bool opaque) {
    for (; count >= 4; count -= 4, dst += 4, color += dx * 4.f) {
        uint8x16_t src = vcombine_u8(pair(color, color+dx), pair(color+dx*2.f, color+dx*3.f));
        uint8_t *p = (uint8_t *)dst;
        vst1q_u8(p, opaque ? src : blend4(vld1q_u8(p), src, false));
    }
    for (; count; --count, ++dst, color += dx) {
        uint8x8_t src = pair(color, color);
        if (!opaque) {
            uint8x8_t a = vdup_lane_u8(src, 3);
            uint8x8_t old = {0};
            memcpy(&old, dst, sizeof *dst);
            src = vqadd_u8(scale8(src, a), scale8(old, vmvn_u8(a)));
        }
        memcpy(dst, &src, sizeof *dst);
    }
}
static inline void paint(const Facet *t, int first) {
    int lo = SDL_max(first, t->lo), hi = SDL_min(first+8, t->hi);
    for (int y = lo; y < hi; y++) {
        float y0 = y + .5f;
        const Corner *q = y < t->mid ? &t->a : &t->b;
        float slope = y < t->mid ? t->ab : t->bc;
        int start = lower(t->a.xx + t->ac * (y0-t->a.yy));
        int stop = lower(q->xx + slope * (y0-q->yy));
        int x = SDL_max(0, SDL_min(start, stop));
        int end = SDL_min(WIDTH, SDL_max(start, stop));
        if (x >= end) continue;
        Float4 origin = t->a.color + t->dy * (799.5f - t->a.y);
        origin += t->dy * (y-799.f);
        shade_line(pixels[HEIGHT-1-y]+x, end-x, origin + t->dx * (x+.5f-t->a.x), t->dx, t->opaque);
    }
}
#include "camera.inc"
void camera(Layer source, Rect r) {
    raster = cv_option('r');
    cpu_camera = cv_option('a');
    if (!cpu_camera) {
        layer_show(source, r);
    } else {
        static bool ready;
        if (!ready) {
            bind_fbo(GL_READ_FRAMEBUFFER, tiles[source.handle].fbo);
            glReadPixels(0, 0, WIDTH, HEIGHT, GL_RGBA, GL_UNSIGNED_BYTE, conservatory);
            bind_fbo(GL_READ_FRAMEBUFFER, 0);
            ready = true;
        }
        view = r;
        map_columns();
    }
    total = 0;
    memset(used_in, 0, sizeof used_in);
}
static void paint_band(int job) {
    if (cpu_camera)
        for (int y = job*8; y < job*8+8; ++y)
            sample_row(y);
    for (int i = 0; i < used_in[job]; i++)
        paint(facets + order[job][i], job*8);
}
