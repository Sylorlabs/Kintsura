            if (pending->used >= LIMIT)
                shade_pending(pending);
            // In the narrow variant, fill the first slot speculatively.
            // Empty rows don't commit a slot or touch the framebuffer.
            int x = l;
#if !NARROW
            if (x < r)
#endif
            do {
                float yp0 = yp - a->y, xp0 = x + .5f - a->x;
                float p = (xp0 * cy - yp0 * cx) * inv, q = (yp0 * bx - xp0 * by) * inv;
                Float4 attr = a->attr + a1 * p + a2 * q;
                Float4 col = a->base + b1 * p + b2 * q;
                attr[3] = k;
                col[3] = dew;
                int i = pending->used;
                pending->offset[i] = y * SW + x;
                pending->attr[i] = attr;
                pending->col[i] = col;
                pending->used = i + (x < r);
            } while (++x < r);
