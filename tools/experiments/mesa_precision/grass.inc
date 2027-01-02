static void shade_pending(Pending *p) {
    // Round up the final batch by duplicating a valid fragment. Suppress all
    // padded writes, even if several real lanes address the same pixel.
    for (int i = p->used; i % 4; ++i) {
        p->attr[i] = p->attr[i-1];
        p->col[i] = p->col[i-1];
        p->offset[i] = p->offset[i-1];
        p->u[i] = p->u[i-1];
        p->v[i] = p->v[i-1];
    }
    for (int i = 0; i < p->used; i += 4) {
        const int *index = p->offset + i;
        float32x4x4_t a = vld4q_f32((const float *)(p->attr + i));
        float32x4x4_t c = vld4q_f32((const float *)(p->col + i));
        Float4 line = a.val[0], t = a.val[1], normal = a.val[2], k = a.val[3], dew = c.val[3];
        Float4 spec = vmaxq_f32(vdupq_n_f32(0), 1.f - vabsq_f32(normal + line * .28f - .1f));
        Float4 y = spec * spec;
        y = y * y;
        Float4 z = y * y;
        Float4 gloss = (z * z * y * spec) * k;
        gloss += dew * (1.f - cubic4(vabsq_f32(t - .78f) / .081f));
        Float4 face = (.96f - .16f * line + .1f * normal + .10f * (1.f - cubic4(vabsq_f32(line) / .22f)));
        Float4 ao = .76f + .24f * cubic4(t / .6f);
        Float4 shade;
        Float4 alpha = mask4(vld1q_f32(p->u+i), vld1q_f32(p->v+i), &shade) *
                       (1.f - .23f * cubic4((vabsq_f32(line) - .76f) / (1.f - .76f)));
        Float4 scale = alpha * 255.f;
        c.val[0] = (c.val[0] * face * ao + .89f * gloss) * shade * alpha * 255.f;
        c.val[1] = (c.val[1] * face * ao + .97f * gloss) * shade * alpha * 255.f;
        c.val[2] = (c.val[2] * face * ao + gloss) * shade * alpha * 255.f;
        c.val[3] = scale;
        Float4 src[4];
        vst4q_f32((float *)src, c);
        blend_lane(p, index[0], pack8(src[0]));
        if (i + 1 < p->used) blend_lane(p, index[1], pack8(src[1]));
        if (i + 2 < p->used) blend_lane(p, index[2], pack8(src[2]));
        if (i + 3 < p->used) blend_lane(p, index[3], pack8(src[3]));
    }
    p->used = 0;
}

static Float4 gather(const double *lane) { return (Float4){lane[0], lane[1], lane[4], lane[5]}; }
static inline Float4 mixv(Float4 a, Float4 b, float weight) { return a + (b-a) * weight; }
static void cpu_strip(Surface *m, int j) {
    RGBA4 *dst = &atlas_rgba[(j / GRID) * SH * STRIP + (j % GRID) * SW];
    Stand *s = &stand[m->slot];
    landscape(s, m, j);
    for (int y = 0; y < SH; y++)
        memcpy(dst + y * STRIP, s->soil + y * SW, sizeof(RGBA4) * SW);
    const double *field = m->now;
    Float4 paint = rgb(m->paint);
    Pending pending;
    pending.dst = dst;
    pending.rim = rims + j;
    pending.rim->count = 0;
    memset(pending.rim->head, 0, sizeof pending.rim->head);
    pending.ox = cv_batch->rect[j].x;
    pending.oy = cv_batch->rect[j].y;
    pending.used = 0;
    Float4 origin = {pending.ox, pending.oy, pending.ox, pending.oy};
    for (int id = 0; id < BLADES; id++) {
        const Root *b = &s->roots[id];
        Float4 d = mixv(mixv(gather(field + b->a), gather(field + b->b), b->sx),
                        mixv(gather(field + b->c), gather(field + b->d), b->sx), b->sy);
        float wet = mix(mix(field[b->a + 6], field[b->b + 6], b->sx),
                        mix(field[b->c + 6], field[b->d + 6], b->sx), b->sy);
        float mem = mix(mix(field[b->a + 7], field[b->b + 7], b->sx),
                        mix(field[b->c + 7], field[b->d + 7], b->sx), b->sy);
        float x = d[0] * 1.52f;
        float ax = b->axis_x, ay = -.98f * (1.f / sqrtf(1 + x * (d[0]*(1.52f*.59f))));
        float cx = b->curve_x + x, cy = b->curve_y + d[1] * 1.13f;
        float spec = b->spec * sat(1 - m->paint[3] + wet * .39f);
        Pt pts[7];
        for (int segment = 0; segment < 4; segment++) {
            float t = segment / 3.f;
            float tx = ax + 2 * t * cx, ty = ay + 2 * t * cy,
                  inverse = 1.f / sqrtf(tx * tx + (ty * ty + .001f));
            float px = b->anchor_x + b->length * (t * ax + t * t * cx);
            float py = b->anchor_y + b->length * (t * ay + t * t * cy);
            float scale = 1.f - .87f * t * t;
            float goop = mix(d[2], d[3], cubic((t - .14f) / (.84f - .14f)));
            Float4 tissue =
                b->tissue * (.27f + .93f * t) + (Float4){.17f, .15f, .006f, 0} * t * t * b->warm;
            tissue = mixv(tissue, paint * (.61f + .55f * t), sat(goop * 1.27f));
            Float4 color =
                mixv(tissue, paint * (.91f + .62f * t), mem) + paint * (mem * mem * (.18f + .44f * t));
            float normal = tx * inverse;
            float dx = ty * inverse * b->width * scale;
            float dy = normal * b->width * scale;
            Float4 local = {px+dx,py-dy,px-dx,py+dy};
            if (segment == 3) local = (Float4){px,py,px,py};
            project_pair(pts + 2*segment,local,origin,t,normal,color,segment == 3);
        }
        for (int t = 0; t < 5; t++)
            span_tri(&pending, pts + t, pts + t + 1, pts + t + 2, spec, b->dew);
    }
    shade_pending(&pending);
}
