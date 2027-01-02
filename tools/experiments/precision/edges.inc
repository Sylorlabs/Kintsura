// Partial coverage gets float storage until the last contributing blade.
// Keep all transparent texels in this list as well to initialize their low bits.
enum { EDGE_CAP = 512 };
static int edge_count, edge_slot[SW * SH], edge_pos[EDGE_CAP], edge_low[EDGE_CAP];
static _Thread_local Float4 edge_buf[EDGE_CAP];
static GLuint composite;

static void register_edge(int x, int y) {
    int u = SDL_min(x, SW - 1 - x), v = SDL_min(y, SH - 1 - y);
    if (edge_count == EDGE_CAP || (u && v && (u > 9 || v > 9)))
        abort();
    int k = y * SW + x;
    edge_slot[k] = edge_count;
    edge_pos[edge_count] = k;
    // In each quadrant assign slots to the top row, left column, then
    // a 9 x 9 corner square. Each slot needs four opaque alpha channels.
    int slot = !v ? u : !u ? 55 + v : 83 + 9 * (v - 1) + u - 1;
    int col = (x >= 56 ? 56 : 8) + 4 * (slot % 12);
    int row = (y >= 28 ? 28 : 12) + slot / 12;
    edge_low[edge_count++] = row * STRIP + col;
}

static void resolve_edges(RGBA4 *dst) {
    for (int i = 0; i < edge_count; i++) {
        int k = edge_pos[i], j = (k / SW) * STRIP + k % SW;
#if PACKED
        // Eight fractional bits in addition to the usual RGBA8 channels.
        Float4 x = edge_buf[i] * (255 * 256.f) + .5f;
        Int4 wide = __builtin_convertvector(x, Int4);
        Int4 limit = {65280, 65280, 65280, 65280};
        wide = __builtin_elementwise_min(wide, limit);
        // The decoder takes the opaque fast path for a saturated alpha byte.
        // Round these RGB channels here, since it will ignore their low bytes.
        if (wide[3] == 65280) {
            dst[j] = pack8(edge_buf[i] * 255.f + .5f);
            continue;
        }
        dst[j] = __builtin_convertvector(wide >> 8, RGBA4);
        for (int c = 0; c < 4; c++)
            dst[edge_low[i] + c][3] = (unsigned char)wide[c];
#else
        dst[j] = pack8(edge_buf[i] * 255.f + .5f);
#endif
    }
}

static void setup_composite(void) {
    for (int y = 12; y < 44; y++)
        for (int x = 8; x < 104; x++)
            if (coverage[y * SW + x] != 1)
                abort();
#if PACKED
    composite = canvas_program(
        "layout(location=0) in vec2 p; layout(location=2) in vec2 uv;"
        "out vec2 t; void main(){ t=uv; gl_Position=vec4(p.x/640.-1.,1.-p.y/400.,0.,1.); }",
        "in vec2 t; uniform sampler2D tex; out vec4 o;"
        "void main(){"
        "    ivec2 at=ivec2(t*vec2(textureSize(tex,0)));"
        "    ivec2 p=at%ivec2(112,56);"
        "    ivec2 m=min(p,ivec2(111,55)-p);"
        "    o=texelFetch(tex,at,0);"
        "    if(m.x>=8 && m.y>=12){o.a=1.;return;}"
        "    if(o.a==1.)return;"
        "    int slot=m.y==0?m.x:m.x==0?55+m.y:83+9*(m.y-1)+m.x-1;"
        "    ivec2 base=at-p+(p/ivec2(56,28))*ivec2(48,16)+ivec2(8+4*(slot%12),12+slot/12);"
        "    o+=vec4(texelFetch(tex,base,0).a,texelFetch(tex,base+ivec2(1,0),0).a,"
        "            texelFetch(tex,base+ivec2(2,0),0).a,texelFetch(tex,base+ivec2(3,0),0).a)/256.;"
        "}", NULL);
    if (!composite)
        abort();
#else
    composite = basic;
#endif
}
