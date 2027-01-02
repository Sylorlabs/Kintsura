// Only blades on the partially covered rim need ordered blending over the scene.
// Record each hit on its owning worker. Reject overflow in this fixed fixture.
enum { MAX_POINTS = 1024 };
typedef struct {
    uint16_t x, y, rgba[4];
} Sample;
typedef struct {
    int count;
    Sample data[MAX_POINTS];
} Border;
static Border borders[100];
static Sample stream_points[100 * MAX_POINTS];
static _Thread_local int owner_id;
static GLuint border_prog, border_vao, border_vbo;

static void prepare_points(void) {
    border_prog = canvas_program(
        "layout(location=0) in vec2 pos;layout(location=1) in vec4 rgba;out vec4 c;"
        "void main(){c=rgba;gl_Position=vec4((pos+0.5)*vec2(1./640.,-1./400.)+vec2(-1.,1.),0.,1.);}",
        "in vec4 c; out vec4 o;void main(){o=c;}", NULL);
    if (!border_prog)
        abort();
    glGenVertexArrays(1, &border_vao);
    glBindVertexArray(border_vao);
    glGenBuffers(1, &border_vbo);
    glBindBuffer(GL_ARRAY_BUFFER, border_vbo);
    glEnableVertexAttribArray(0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(0, 2, GL_UNSIGNED_SHORT, GL_FALSE, sizeof(Sample), NULL);
    glVertexAttribPointer(1, 4, GL_UNSIGNED_SHORT, GL_TRUE, sizeof(Sample), (void *)offsetof(Sample, rgba));
}
static void finish_points(void) {
    int count = 0;
    for (int j = 0; j < 100; j++) {
        Border *b = &borders[j];
        memcpy(stream_points + count, b->data, b->count * sizeof(Sample));
        count += b->count;
    }
    glUseProgram(border_prog);
    glBindVertexArray(border_vao);
    glBindBuffer(GL_ARRAY_BUFFER, border_vbo);
    glBufferData(GL_ARRAY_BUFFER, count * sizeof(Sample), stream_points, GL_STREAM_DRAW);
    glDrawArrays(GL_POINTS, 0, count);
    work.uploads += count * sizeof(Sample);
    work.calls++;
}
static inline void add_point(int offset, Float4 rgba) {
    Border *b = &borders[owner_id];
    if (b->count >= MAX_POINTS)
        abort();
    Sample *p = &b->data[b->count++];
    p->x = tile[owner_id].x + offset % SW;
    p->y = tile[owner_id].y + offset / SW;
    vst1_u16(p->rgba, vqmovn_u32(vcvtq_u32_f32(rgba * 65535.f + .5f)));
}
