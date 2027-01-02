        // Associate the multiply with one factor of the cubic and preserve
        // the shader's intermediate roundings. Alternating multiply order
        // changed isolated samples even with identical logarithms.
        Float4 spec = vmaxq_f32(vdupq_n_f32(0), 1.f - vabsq_f32(normal - .1f + line * .28f));
        Float4 gloss = glint21(spec) * k * vld1q_f32(p->damp + i);
        gloss += dew * (1.f - cubic4(vabsq_f32(t - .78f) / .081f));
        Float4 face = .96f - .16f * line + .1f * normal + .10f * (1.f - cubic4(vabsq_f32(line) / .22f));
        Float4 z = clamp_unit(t / .6f);
        Float4 ao = .76f + (.24f * z) * (z * (3.f - 2.f * z));
        Float4 side = clamp_unit((vabsq_f32(line) - .76f) / (1.f - .76f));
        Float4 shade;
        Float4 alpha = mask4(vld1q_f32(p->u+i), vld1q_f32(p->v+i), &shade) *
                       (1.f - (.23f * side) * (side * (3.f - 2.f * side)));
