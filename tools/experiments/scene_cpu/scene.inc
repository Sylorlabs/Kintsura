// Physical row zero in these buffers is the bottom of the GL framebuffer.
// Grass keeps the original top-down atlas layout.
typedef RGBA4 Row[WIDTH];
static Row pixels[HEIGHT], labels[2][HEIGHT];
static bool raster, cpu_camera;

static void cache_label(int k) {
    int x = 0, y = 0, w = WIDTH, h = HEIGHT;
    if (cv_changed != -1) {
        Rect r = cv_batch->rect[cv_changed];
        x = r.x;
        y = HEIGHT - r.y - r.h;
        w = r.w;
        h = r.h;
    }
    bind_fbo(GL_READ_FRAMEBUFFER, tiles[cv_layer[k].handle].fbo);
    glPixelStorei(GL_PACK_ROW_LENGTH, WIDTH);
    glReadPixels(x, y, w, h, GL_RGBA, GL_UNSIGNED_BYTE, &labels[k][y][x]);
    glPixelStorei(GL_PACK_ROW_LENGTH, 0);
    bind_fbo(GL_READ_FRAMEBUFFER, 0);
}

static inline uint8x8_t scale8(uint8x8_t a, uint8x8_t b) {
    uint16x8_t t = vmull_u8(a, b);
    return vrshrn_n_u16(vsraq_n_u16(t, t, 8), 8);
}
static inline uint8x16_t blend4(uint8x16_t dst, uint8x16_t src, bool premultiplied) {
    uint8x16_t a = vqtbl1q_u8(src, (uint8x16_t){3,3,3,3,7,7,7,7,11,11,11,11,15,15,15,15});
    if (!premultiplied)
        src = vcombine_u8(scale8(vget_low_u8(src), vget_low_u8(a)),
                          scale8(vget_high_u8(src), vget_high_u8(a)));
    a = vmvnq_u8(a);
    return vqaddq_u8(src, vcombine_u8(scale8(vget_low_u8(dst), vget_low_u8(a)),
                                     scale8(vget_high_u8(dst), vget_high_u8(a))));
}
static inline void overlay_row(RGBA4 *dst, const RGBA4 *src, int count, bool premultiplied) {
    for (int i = 0; i < count; i += 4) {
        uint8_t *p = (uint8_t *)(dst + i);
        vst1q_u8(p, blend4(vld1q_u8(p), vld1q_u8((const uint8_t *)(src + i)), premultiplied));
    }
}
static void controls_row(int y) {
    int gy = y - 57;
    if (gy < 0 || gy >= 700 || gy % 70 >= SH) return;
    int ty = gy % 70;
    int row = HEIGHT - 1 - y;
    RGBA4 *src = atlas_rgba + (gy / 70 * SH + ty) * STRIP;
    for (int x = 35; x < 1255; x += 122, src += SW) {
        RGBA4 *dst = pixels[row] + x;
        overlay_row(dst, src, SW, true);
        if (ty >= 15 && ty < 41)
            overlay_row(dst + 16, labels[0][row] + x + 16, 80, false);
        if (ty >= 18 && ty < 38)
            overlay_row(dst + 10, labels[1][row] + x + 10, 92, false);
    }
}
#include "raster.inc"
static void band(Surface *unused, int job) {
    if (raster) paint_band(job);
    for (int y = 8 * job; y < 8 * job + 8; y++)
        controls_row(y);
}
void compose(Batch *batch, Layer target) {
    if (!cpu_camera) {
        bind_fbo(GL_READ_FRAMEBUFFER, tiles[target.handle].fbo);
        glReadPixels(0, 0, WIDTH, HEIGHT, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
        bind_fbo(GL_READ_FRAMEBUFFER, 0);
    }
    if (profile_stages) stage_times[2] = now_ms();
    parallel_tiles(batch, band);
    if (profile_stages) stage_times[3] = now_ms();
    glBindTexture(GL_TEXTURE_2D, tiles[target.handle].tex);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, WIDTH, HEIGHT, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
    work.uploads += sizeof pixels;
    if (cv_option('t')) {
        static GLuint transfer;
        if (!transfer) {
            transfer = canvas_program(
                "void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);"
                "gl_Position=vec4(p*2.-1.,0.,1.);}",
                "uniform sampler2D tex; out vec4 o;"
                "void main(){o=texelFetch(tex,ivec2(gl_FragCoord.xy),0);}", NULL);
            if (!transfer) abort();
        }
        glDisable(GL_BLEND);
        glUseProgram(transfer);
        glBindVertexArray(vao);
        glDrawArrays(GL_TRIANGLES, 0, 3);
        glEnable(GL_BLEND);
        work.calls++;
    } else if (!cv_blit(target)) abort();
    if (glGetError()) abort();
}
