// Benchmark-only experiment.  No settings, windows, or production fallbacks.
int cv_live, cv_direct;
static bool cv_cull, cv_cache, cv_clip, cv_patch;
static GLuint cv_flat;
static const Batch *cv_batch;
static unsigned long long cv_kept, cv_input;
static const char *cv_flags;
static int cv_labels_drawn;
static void quad(Rect, float, float, float, float, Color, Color);

static bool cv_option(char feature) {
    return cv_flags && strchr(cv_flags, feature);
}
static void cv_report(void) {
    fprintf(stderr, "game triangles %llu / %llu, label rebuilds %d\n", cv_kept, cv_input, cv_labels_drawn);
}
void cv_init(void) {
    if (renderer || compatibility || !indices_enabled || !strstr(driver, "llvmpipe") ||
        viewport.w != WIDTH || viewport.h != HEIGHT)
        abort();
    cv_flags = getenv("CV_OPTIONS");
    cv_direct = cv_option('d');
    cv_cull = cv_option('c');
    cv_cache = cv_option('l');
    cv_clip = cv_option('x');
    cv_patch = cv_option('p');
    if (cv_option('f')) {
        cv_flat = canvas_program(
            "layout(location=0) in vec2 p; layout(location=1) in vec4 col; out vec4 c;"
            "void main(){c=col;gl_Position=vec4(p.x/640.-1.,1.-p.y/400.,0.,1.);}",
            "in vec4 c; out vec4 o; void main(){o=c;}", NULL);
        if (!cv_flat) abort();
    }
    GLint alpha = 0;
    glGetIntegerv(GL_ALPHA_BITS, &alpha);
    if ((getenv("CV_ALPHA") && alpha != 8) || glGetError())
        abort();
    fprintf(stderr, "alpha bits %d\n", alpha);
    atexit(cv_report);
}
void cv_frame(const Batch *b, int moving) {
    cv_live = moving;
    cv_batch = b;
    if (b->size != 100 && (cv_cull || cv_cache))
        abort();
    for (int i = 0; i < b->size; i++) {
        Rect r = b->rect[i];
        if (r.x != 35 + i % 10 * 122 || r.y != 57 + i / 10 * 70 ||
            r.w != 112 || r.h != 56 || (b->visible[i]->kind & 255))
            abort();
    }
}

// All three vertices inside one convex interior imply the whole primitive
// is hidden. 6 px inset at each corner exceeds the required opaque margin
// for a 13.44 px radius. Keep original positions and triangle order.
static inline bool cv_hidden(const SDL_Vertex *p) {
    int col = (int)((p[0].position.x - 35.f) * (1.f / 122.f));
    int row = (int)((p[0].position.y - 57.f) * (1.f / 70.f));
    if ((unsigned)col >= 10 || (unsigned)row >= 10)
        return false;
    float cx = 91 + col * 122, cy = 85 + row * 70;
    for (int j = 0; j < 3; j++) {
        float x = fabsf(p[j].position.x - cx), y = fabsf(p[j].position.y - cy);
        if (x > 54 || y > 26 || x + y > 72) return false;
    }
    return true;
}
// Keep 0.01 px beyond the sample centers for projection and subpixel snapping.
static bool cv_empty(const SDL_Vertex *p) {
    float ax = p[0].position.x, ay = p[0].position.y;
    float bx = p[1].position.x, by = p[1].position.y;
    float cx = p[2].position.x, cy = p[2].position.y;
    if ((ax == bx && ay == by) || (ax == cx && ay == cy) || (bx == cx && by == cy))
        return true;
    float left = fminf(fminf(ax, bx), cx), top = fminf(fminf(ay, by), cy);
    float right = fmaxf(fmaxf(ax, bx), cx), bottom = fmaxf(fmaxf(ay, by), cy);
    return left > WIDTH - .49f || right < .49f || top > HEIGHT - .49f || bottom < .49f ||
           ceilf(left - .51f) > right - .49f || ceilf(top - .51f) > bottom - .49f;
}
static void cv_filter(void) {
    int count = 0;
    cv_input += vertices / 3;
    for (int i = 0; i < vertices; i += 3) {
        if (cv_hidden(stream + i) || (cv_clip && cv_empty(stream + i))) continue;
        if (i != count) memcpy(stream + count, stream + i, 3 * sizeof *stream);
        count += 3;
    }
    vertices = count;
    cv_kept += count / 3;
}

// Preserve two independent RGBA8 blend operations at each text sample.
// Reuse only the rasterized sources, never the blended destination.
static Layer cv_layer[2];
static int cv_clicks[100];
static int cv_changed = -1;
enum { CV_LIMIT = 16384 };
static SDL_Vertex cv_source[2][CV_LIMIT];
static int cv_counts[2], cv_kind;
static void cv_replay(void) {
    for (int k = 0; k < 2; k++) {
        current = cv_layer[k].handle;
        for (int i = 0; i < cv_batch->size; i++) {
            Rect r = cv_batch->rect[i];
            int x = r.x + (k ? 10 : 16), y = r.y + (k ? 18 : 15);
            int w = k ? 92 : 80, h = k ? 20 : 26;
            quad((Rect){x, y, w, h}, x / (float)WIDTH, 1 - y / (float)HEIGHT,
                 (x + w) / (float)WIDTH, 1 - (y + h) / (float)HEIGHT, 0xffffffff, 0xffffffff);
        }
        flush();
        current = 0;
    }
}
bool cv_labels(const int *clicks) {
    if (!cv_cache) return false;
    if (cv_layer[0].handle && !memcmp(clicks, cv_clicks, sizeof cv_clicks)) {
        cv_replay();
        return true;
    }
    cv_changed = -1;
    if (cv_patch && cv_layer[0].handle) {
        for (int i = 0; i < 100; i++) {
            if (clicks[i] == cv_clicks[i]) continue;
            if (cv_changed != -1) {
                cv_changed = -1;
                break;
            }
            cv_changed = i;
        }
    }
    memcpy(cv_clicks, clicks, sizeof cv_clicks);
    return false;
}
static void cv_append(void) {
    if (cv_counts[cv_kind] + vertices > CV_LIMIT)
        abort();
    memcpy(cv_source[cv_kind] + cv_counts[cv_kind], stream, vertices * sizeof *stream);
    cv_counts[cv_kind] += vertices;
    vertices = 0;
}
bool cv_label_needed(int index) {
    return cv_changed == -1 || cv_changed == index;
}
void cv_label_begin(bool text) {
    if (!cv_cache) return;
    cv_append();
    cv_kind = text;
}
void cv_label_finish(void) {
    if (!cv_cache) return;
    cv_append();
    cv_labels_drawn++;
    glDisable(GL_BLEND);
    for (int k = 0; k < 2; k++) {
        if (cv_changed != -1 && !k) {
            cv_counts[k] = 0;
            continue;
        }
        if (!cv_layer[k].handle) {
            cv_layer[k] = layer_create();
            glBindTexture(GL_TEXTURE_2D, tiles[cv_layer[k].handle].tex);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
        }
        layer_begin(cv_layer[k]);
        if (cv_changed != -1) {
            Rect r = cv_batch->rect[cv_changed];
            glEnable(GL_SCISSOR_TEST);
            glScissor(r.x, HEIGHT - r.y - r.h, r.w, r.h);
        }
        glClearColor(0, 0, 0, 0);
        glClear(GL_COLOR_BUFFER_BIT);
        vertices = cv_counts[k];
        memcpy(stream, cv_source[k], vertices * sizeof *stream);
        cv_counts[k] = 0;
        // Glyph rectangles can overlap transparent padding in DejaVu.
        // Preserve a nonzero glyph when the adjacent quad samples zero.
        if (k) {
            glEnable(GL_BLEND);
            glBlendEquation(GL_MAX);
        }
        layer_end();
        if (k) glBlendEquation(GL_FUNC_ADD);
        if (cv_changed != -1) glDisable(GL_SCISSOR_TEST);
    }
    glEnable(GL_BLEND);
    cv_replay();
}

// glReadPixels here deliberately bypasses screenshot() forcing alpha to 255.
void cv_read(int tick, uint64_t state) {
    static uint32_t pixels[WIDTH * HEIGHT];
    glReadPixels(0, 0, WIDTH, HEIGHT, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
    if (glGetError()) abort();
    fprintf(stderr, "state %d %016llx\n", tick + 1, (unsigned long long)state);
    if (fwrite(pixels, sizeof pixels, 1, stdout) != 1)
        abort();
}

void cv_game_done(void) {
    cv_live = 0;
    if (cv_option('q')) glFlush();
}

bool cv_blit(Layer source) {
    if (!cv_option('b')) return false;
    bind_fbo(GL_READ_FRAMEBUFFER, tiles[source.handle].fbo);
    glBlitFramebuffer(0, 0, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT, GL_COLOR_BUFFER_BIT, GL_NEAREST);
    bind_fbo(GL_READ_FRAMEBUFFER, 0);
    work.calls++;
    return true;
}

// A persistent 8-bit stencil is valid only for the one fixed camera target.
// Keep an inset rectangle per button. The camera image underneath is not
// read anywhere except in the final same-size nearest framebuffer copy.
void cv_mask(bool begin) {
    static GLuint buffer;
    if (!cv_option('s')) return;
    if (!begin) {
        glDisable(GL_STENCIL_TEST);
        return;
    }
    if (!buffer) {
        if (!cv_option('b') || cv_direct || cv_batch->size != 100)
            abort();
        glGenRenderbuffers(1, &buffer);
        glBindRenderbuffer(GL_RENDERBUFFER, buffer);
        glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8, WIDTH, HEIGHT);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_STENCIL_ATTACHMENT, GL_RENDERBUFFER, buffer);
        if (check_fbo(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) abort();
        glClearStencil(0);
        glClear(GL_STENCIL_BUFFER_BIT);
        glClearStencil(1);
        glEnable(GL_SCISSOR_TEST);
        for (int i = 0; i < cv_batch->size; i++) {
            Rect r = cv_batch->rect[i];
            glScissor(r.x + 6, HEIGHT - r.y - r.h + 6, r.w - 12, r.h - 12);
            glClear(GL_STENCIL_BUFFER_BIT);
        }
        glDisable(GL_SCISSOR_TEST);
    }
    glEnable(GL_STENCIL_TEST);
    glStencilFunc(GL_EQUAL, 0, 255);
    glStencilOp(GL_KEEP, GL_KEEP, GL_KEEP);
}
