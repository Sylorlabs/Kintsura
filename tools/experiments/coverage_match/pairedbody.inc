            float nx = ty * scale, ny = tx * inverse;
            Float4 local = vfmaq_f32((Float4){px, py, px, py}, (Float4){nx, -ny, -nx, ny},
                                     (Float4){inverse, scale, inverse, scale});
            if (segment == 3) local = (Float4){px, py, px, py};
            Float4 snapped = snap_pair(local, origin);
            Float4 residual = local - snapped;
            color[3] = residual[1];
            pts[2 * segment] = (Pt){snapped[0], snapped[1], {segment == 3 ? 0 : -1.f, t, ny, residual[0]}, color};
            if (segment != 3) {
                color[3] = residual[3];
                pts[2 * segment + 1] = (Pt){snapped[2], snapped[3], {1.f, t, ny, residual[2]}, color};
            }
