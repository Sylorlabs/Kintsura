// Gaps are sorted and disjoint. Short spans jump directly to the gap at
// or immediately before the first pixel. No per-pixel exclusion branches.
static inline void visible_span(RGBA4 *dst, int count, const Facet *t, int x, int y) {
    const Scan *s = &scan[y];
    int end = x + count;
    int i = s->n == 1 ? 0 : SDL_max(0, (x - 35 - s->right + 122) / 122);
    for (; i < s->n; ++i) {
        if (s->gaps[i].x >= end) break;
        int l = SDL_max(x, s->gaps[i].x);
        int r = SDL_min(end, s->gaps[i].end);
        if (l < r) {
            if (t->textured) texture_line(dst + (l-x), r-l, t, l, y);
            else shade_line(dst + (l-x), r-l, t, l, y);
        }
    }
}
