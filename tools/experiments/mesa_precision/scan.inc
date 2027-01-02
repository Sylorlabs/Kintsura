// This driver flips y before rasterizing the default framebuffer. The
// game renders into a texture and uses the opposite y in raster.inc.
// Keep unsnapped window positions for the attribute planes.
typedef struct {
    float x,y,xx,yy;
    Float4 attr, base;
} Pt;
static inline void project_pair(Pt *pair, Float4 local, Float4 origin,
                                float t, float normal, Float4 color, bool tip) {
    const Float4 half = {640,400,640,400};
    Float4 win = vfmaq_f32(half,(local+origin)/half-1.f,half);
    Float4 snap = vrndmq_f32((win-.5f)*256.f+.5f)/256.f + .5f - origin;
    color[3] = local[1];
    pair[0] = (Pt){win[0],win[1],snap[0],snap[1],{tip ? 0 : -1.f,t,normal,local[0]},color};
    if (!tip) {
        color[3] = local[3];
        pair[1] = (Pt){win[2],win[3],snap[2],snap[3],{1.f,t,normal,local[2]},color};
    }
}

enum { LIMIT = 128, CAP = LIMIT + SW, MAX_HITS = 1536 };
typedef struct {
    // Preserve per-pixel order at the translucent rim. Interior pixels
    // start on opaque soil and never have to read the moving game.
    unsigned short head[SH], tail[SH], count;
    struct { RGBA4 color; unsigned short x, next; } hits[MAX_HITS];
} Rim;
static Rim rims[100];
typedef struct {
    RGBA4 *dst;
    Rim *rim;
    int used;
    float ox, oy;
    Float4 attr[CAP], col[CAP];
    int offset[CAP];
    float u[CAP],v[CAP];
} Pending;

static inline int boundary(const Pt *a, const Pt *b, int y) {
    return (int)ceil((a->xx - .5) + (double)(b->xx - a->xx) * (y + .5 - a->yy) / (b->yy - a->yy));
}
static inline void order_pt(const Pt **a, const Pt **b) {
    if ((*a)->yy > (*b)->yy) {
        const Pt *p = *a;
        *a = *b;
        *b = p;
    }
}
static void shade_pending(Pending *p);
static inline void span_tri(Pending *p, const Pt *a, const Pt *b, const Pt *c, float k, float dew) {
    const Pt *u = a, *v = b, *w = c;
    order_pt(&u,&v);
    order_pt(&v,&w);
    order_pt(&u,&v);
    int lo = SDL_max(0, (int)floorf(u->yy+.5f)), hi = SDL_min(SH, (int)floorf(w->yy+.5f));
    if (lo >= hi) return;
    int mid = (int)floorf(v->yy+.5f);
    // llvmpipe sets up planes after normalizing winding, with c fixed.
    if ((b->x-a->x)*(c->y-a->y) > (b->y-a->y)*(c->x-a->x)) {
        const Pt *tmp = a;
        a = b;
        b = tmp;
    }
    float bx = b->x - a->x, by = b->y - a->y, cx = c->x - a->x, cy = c->y - a->y;
    float det = bx*cy - by*cx;
    if (det == 0) return;
    float inv = 1.f / det;
    Float4 db = b->attr - a->attr, dc = c->attr - a->attr;
    Float4 dx = db*(cy*inv) - dc*(by*inv), dy = dc*(bx*inv) - db*(cx*inv);
    Float4 org = a->attr - (dx*(a->x-.5f) + dy*(a->y-.5f));
    db = b->base - a->base;
    dc = c->base - a->base;
    Float4 sx = db*(cy*inv) - dc*(by*inv), sy = dc*(bx*inv) - db*(cx*inv);
    Float4 clr = a->base - (sx*(a->x-.5f) + sy*(a->y-.5f));
    for (int y = lo; y < hi; ++y) {
        int j = boundary(u,w,y), h = y < mid ? boundary(u,v,y) : boundary(v,w,y);
        int x = SDL_max(0, SDL_min(j,h)), r = SDL_min(SW, SDL_max(j,h));
        if (p->used >= LIMIT) shade_pending(p);
        do {
            int i = p->used;
            float wx = p->ox + x, wy = p->oy + y;
            Float4 attr = vfmaq_n_f32(vfmaq_n_f32(org, dx, wx), dy, wy);
            Float4 col = vfmaq_n_f32(vfmaq_n_f32(clr, sx, wx), sy, wy);
            p->u[i] = attr[3];
            p->v[i] = col[3];
            attr[3] = k;
            col[3] = dew;
            p->attr[i] = attr;
            p->col[i] = col;
            p->offset[i] = y * SW + x;
            p->used = i + (x < r);
        } while (++x < r);
    }
}
