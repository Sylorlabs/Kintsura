// Only the union of visible regions may be painted from the game. For a given
// screen y, intersect the ten *opaque* intervals. Soil alpha depends on the
// fixed projected rectangle, and subsequent alpha blends preserve 255.
typedef struct { int x, end; } Gap;
typedef struct { int left, right, n; Gap gaps[GRID+1]; } Scan;
static Scan scan[HEIGHT];

static void find_gaps(const Batch *batch) {
    int hidden = 0;
    for (int y = 0; y < HEIGHT; ++y) {
        Scan *s = scan + y;
        int rel = y - 57, row = rel % 70, x = 0;
        if (rel >= 0 && rel < 700 && row < SH) {
            int left = 0, right = SW;
            for (int j = 0; j < GRID; ++j) {
                int slot = batch->visible[rel / 70 * GRID + j]->slot;
                const RGBA4 *soil = stand[slot].soil + row * SW;
                int a = SW / 2, b = a;
                while (a > 0 && soil[a - 1][3] == 255) --a;
                while (b < SW && soil[b][3] == 255) ++b;
                left = SDL_max(left, a);
                right = SDL_min(right, b);
            }
            s->left = (left+3)&~3;
            s->right = right&~3;
            if (s->right > s->left) {
                hidden += GRID * (s->right - s->left);
                for (int j = 0; j < GRID; ++j) {
                    int base = 35 + 122*j;
                    s->gaps[s->n++] = (Gap){x,base+s->left};
                    x = base+s->right;
                }
            }
        }
        s->gaps[s->n++] = (Gap){x, WIDTH};
    }
    fprintf(stderr, "opaque %d scan %zu rims %zu stands %zu atlas %zu\n",
            hidden, sizeof scan, sizeof rims, sizeof stand, sizeof atlas_rgba);
}
