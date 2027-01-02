// One opaque run per row of the fixed control. Build from the actual coverage
// values, once, after shade_grid. Round the inner interval to four pixels for
// NEON. Soil sets alpha to 255 here. Each subsequent blend into an opaque
// pixel rounds to 255, so the underlying camera cannot affect this run.
typedef struct { int x, end; } Gap;
typedef struct { int left, right, n; Gap gaps[GRID+1]; } Scan;
static Scan scan[HEIGHT];

static void find_gaps(void) {
    for (int y = 0; y < HEIGHT; ++y) {
        Scan *s = scan + y;
        int rel = y - 57, row = rel % 70;
        int x = 0;
        if (rel >= 0 && rel < 700 && row < SH) {
            int left = SW/2, right = left;
            while (left > 0 && coverage[row*SW+left-1] == 1.f) left--;
            while (right < SW && coverage[row*SW+right] == 1.f) right++;
            s->left = (left+3)&~3;
            s->right = right&~3;
            if (s->left != s->right)
                for (int j = 0; j < GRID; ++j) {
                    int base = 35 + 122*j;
                    s->gaps[s->n++] = (Gap){x,base+s->left};
                    x = base+s->right;
                }
        }
        s->gaps[s->n++] = (Gap){x, WIDTH};
    }
}
