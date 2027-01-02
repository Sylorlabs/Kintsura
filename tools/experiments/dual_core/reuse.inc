                // Only the most recent queued write to a pixel can be
                // replaced, and only by a fully opaque source. Use a scratch
                // table entry for empty scanlines so they never touch a pixel.
                int valid = x < r;
                int addr = valid ? y * SW + x : SW*SH;
                int prev = pending->last[addr] - pending->base;
                int replace = valid & (prev >= 0) & (coverage[valid ? addr : 0] == 1.f) &
                              (fabsf(attr[0]) <= .76f);
                int pos = replace ? prev : pending->used;
                pending->last[addr] = pending->base + pos;
                pending->offset[pos] = addr;
                pending->attr[pos] = attr;
                pending->col[pos] = col;
                pending->used += valid - replace;
