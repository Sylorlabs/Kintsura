// Reproduce llvmpipe's sample coverage and linear attribute planes.
// The camera and game share setup. All coordinates have homogeneous w = 1.
enum { BANDS = HEIGHT / 8, TRIS = MAX_VERTICES / 3 };
_Static_assert(BANDS == 100 && TRIS < 65536, "fixed grid");
static Row conservatory[HEIGHT];
typedef struct {
    float x, y;
    bool clipped;
    Float4 value;
} Vertex;
typedef struct { float x, y; } Point;
typedef struct {
    Point a, b, c;
    int lo, mid, hi;
    bool opaque, textured;
    Float4 origin, dx, dy;
} Facet;
static Facet facets[TRIS];
static unsigned short order[BANDS][TRIS];
static int used_in[BANDS], total;

static inline Vertex project_vertex(float x, float y, Float4 value) {
    return (Vertex){x / 640.f - 1.f, 1.f - y / 400.f, false, value};
}
static inline Vertex colored_vertex(SDL_Vertex p) {
    SDL_Color c = p.color;
    return project_vertex(p.position.x, p.position.y, (Float4){c.r,c.g,c.b,c.a} * (1.f / 255.f));
}
static inline Vertex window_vertex(Vertex v) {
    // Original vertices pass through the vector viewport transform. The
    // scalar clipping path rounds each product before adding the bias.
    v.x = v.clipped ? v.x * 640.f + 640.f : fmaf(v.x, 640.f, 640.f);
    v.y = v.clipped ? v.y * 400.f + 400.f : fmaf(v.y, 400.f, 400.f);
    return v;
}
static inline Point snap(Vertex p) {
    // Ties go to increasing GL coordinates. Reverse y only after snapping.
    float x = floorf((p.x - .5f) * 256.f + .5f);
    float y = floorf((p.y - .5f) * 256.f + .5f);
    return (Point){x / 256.f + .5f, 799.5f - y / 256.f};
}
static inline void sort_y(Point *a, Point *b) {
    if (a->y > b->y) {
        Point tmp = *a;
        *a = *b;
        *b = tmp;
    }
}
static void bin_triangle(Vertex p, Vertex q, Vertex r, bool textured) {
    p = window_vertex(p);
    q = window_vertex(q);
    r = window_vertex(r);
    Point a = snap(p), b = snap(q), c = snap(r);
    sort_y(&a, &b);
    sort_y(&b, &c);
    sort_y(&a, &b);
    int lo = SDL_max(0, (int)floorf(a.y + .5f)), hi = SDL_min(HEIGHT, (int)floorf(c.y + .5f));
    if (lo >= hi) return;
    // Interpolate from the original winding with the last vertex fixed.
    // Using the y-sorted vertices here would change half-unit color ties.
    if ((q.x-p.x)*(r.y-p.y) > (q.y-p.y)*(r.x-p.x)) {
        Vertex tmp = p;
        p = q;
        q = tmp;
    }
    float bx = q.x - p.x, by = q.y - p.y, cx = r.x - p.x, cy = r.y - p.y;
    float area = bx*cy - cx*by;
    if (area == 0) return;
    float inv = 1.f / area;
    Float4 db = q.value - p.value, dc = r.value - p.value;
    Float4 dx = db * (cy*inv) - dc * (by*inv), dy = dc * (bx*inv) - db * (cx*inv);
    Float4 origin = p.value - (dx * (p.x - .5f) + dy * (p.y - .5f));
    if (total == TRIS) abort();
    int id = total++;
    facets[id] = (Facet){a, b, c, lo, (int)floorf(b.y + .5f), hi,
        p.value[3] == 1 && q.value[3] == 1 && r.value[3] == 1, textured, origin, dx, dy};
    for (int k = lo / 8; k <= (hi-1) / 8; ++k)
        order[k][used_in[k]++] = id;
}
static inline float distance_to_edge(Vertex p, int k) {
    switch (k) {
    case 0: return 1 - p.x;
    case 1: return 1 + p.x;
    case 2: return 1 - p.y;
    default: return 1 + p.y;
    }
}
static void clip_triangle(Vertex a, Vertex b, Vertex c, bool textured) {
    // Each clipping plane adds at most one vertex to this convex polygon.
    Vertex in[8] = {a,b,c}, out[8];
    int n = 3;
    for (int k = 0; k < 4 && n; ++k) {
        int m = 0;
        for (int j = 0; j < n; ++j) {
            Vertex p = in[j], q = in[(j+1)%n];
            float dp = distance_to_edge(p, k), dq = distance_to_edge(q, k);
            if (dp >= 0) out[m++] = p;
            if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
                // Interpolate from the endpoint closer to the plane.
                if (fabsf(dp) > fabsf(dq)) {
                    Vertex tmp = p;
                    p = q;
                    q = tmp;
                    float d = dp;
                    dp = dq;
                    dq = d;
                }
                float t = dp / (dp - dq);
                out[m++] = (Vertex){p.x + (q.x-p.x)*t, p.y + (q.y-p.y)*t,
                                    true, p.value + (q.value-p.value)*t};
            }
        }
        n = m;
        memcpy(in, out, n * sizeof *out);
    }
    for (int j = 2; j < n; j++)
        bin_triangle(in[j-1], in[j], in[0], textured);
}
static inline bool outside(Vertex p) { return fabsf(p.x) > 1 || fabsf(p.y) > 1; }
static bool capture_geometry(void) {
    if (!raster) return false;
    for (int i = 0; i < vertices; i += 3) {
        Vertex a = colored_vertex(stream[i]), b = colored_vertex(stream[i+1]), c = colored_vertex(stream[i+2]);
        if (outside(a) || outside(b) || outside(c))
            clip_triangle(a, b, c, false);
        else
            bin_triangle(a, b, c, false);
    }
    vertices = 0;
    return true;
}
static inline Float4 shade(const Facet *t, int x, int y) {
    return vfmaq_n_f32(vfmaq_n_f32(t->origin, t->dx, x), t->dy, HEIGHT-1-y);
}
static inline uint16x4_t unorm(Float4 f) {
    return vqmovn_u32(vcvtnq_u32_f32(f * 255.f));
}
static inline uint8x8_t pair(Float4 a, Float4 b) {
    return vqmovn_u16(vcombine_u16(unorm(a), unorm(b)));
}
static inline void shade_line(RGBA4 *dst, int count, const Facet *t, int x, int y) {
    for (; count >= 4; count -= 4, dst += 4, x += 4) {
        uint8x16_t src = vcombine_u8(pair(shade(t,x,y), shade(t,x+1,y)),
                                    pair(shade(t,x+2,y), shade(t,x+3,y)));
        uint8_t *p = (uint8_t *)dst;
        vst1q_u8(p, t->opaque ? src : blend4(vld1q_u8(p), src, false));
    }
    for (; count; --count, ++dst, ++x) {
        Float4 color = shade(t,x,y);
        uint8x8_t src = pair(color, color);
        if (!t->opaque) {
            uint8x8_t a = vdup_lane_u8(src, 3), old = {0};
            memcpy(&old, dst, sizeof *dst);
            src = vqadd_u8(scale8(src, a), scale8(old, vmvn_u8(a)));
        }
        memcpy(dst, &src, sizeof *dst);
    }
}
#include "camera.inc"
static inline int crossing(Point a, Point b, float sample) {
    // Products of 1/256-grid coordinates are exact in double here. Float
    // slopes can shift a sample just across a half-open edge.
    return (int)ceil(a.x + (double)(b.x-a.x) * (sample-a.y) / (b.y-a.y) - .5);
}
static void paint(const Facet *t, int first) {
    int lo = SDL_max(first, t->lo), hi = SDL_min(first+8, t->hi);
    for (int y = lo; y < hi; y++) {
        int left = crossing(t->a, t->c, y+.5f);
        int right = y < t->mid ? crossing(t->a, t->b, y+.5f) : crossing(t->b, t->c, y+.5f);
        int x = SDL_max(0, SDL_min(left, right)), end = SDL_min(WIDTH, SDL_max(left, right));
        if (x >= end) continue;
        RGBA4 *dst = pixels[HEIGHT-1-y] + x;
        if (t->textured) texture_line(dst, end-x, t, x, y);
        else shade_line(dst, end-x, t, x, y);
    }
}
void camera(Layer source, Rect r) {
    raster = cv_option('r');
    cpu_camera = cv_option('a');
    total = 0;
    memset(used_in, 0, sizeof used_in);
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
        Vertex a = project_vertex(r.x, r.y, (Float4){0,1,0,1});
        Vertex b = project_vertex(r.x+r.w, r.y, (Float4){1,1,0,1});
        Vertex c = project_vertex(r.x+r.w, r.y+r.h, (Float4){1,0,0,1});
        Vertex d = project_vertex(r.x, r.y+r.h, (Float4){0,0,0,1});
        clip_triangle(a,b,c,true);
        clip_triangle(a,c,d,true);
    }
}
static void paint_band(int job) {
    for (int i = 0; i < used_in[job]; i++)
        paint(facets + order[job][i], job*8);
}
