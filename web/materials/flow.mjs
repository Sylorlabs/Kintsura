// Generated from zk/flow.syl and core/math.syl by tools/flow-web.js.
'use strict';
const m = (() => {
function clamp_d(v, lo, hi) {
    if (v < lo) { return lo; }
    if (v > hi) { return hi; }
    return v;
}

function mix_d(a, b, t) {
    return a + (b - a) * t;
}

function min_d(a, b) {
    if (a < b) { return a; }
    return b;
}

function saturate(v) {
    if (v < 0.0) { return 0.0; }
    if (v > 1.0) { return 1.0; }
    return v;
}

function max_d(a, b) {
    if (a > b) { return a; }
    return b;
}
return { clamp_d, mix_d, min_d, saturate, max_d };
})();

function defaults() {
    return { viscosity: 1.0, tension: 0.12, yield_stress: 0.008 };
}

function volume(f) {
    let total = 0.0;
    let i = 0;
    while (i < f.w * f.h) {
        total = total + f.depth[i];
        i = i + 1;
    }
    return total;
}

function sample(f, x, y) {
    if (f.w == 0) { return 0.0; }
    let u = m.clamp_d(x, 0.0, (f.w - 1));
    let v = m.clamp_d(y, 0.0, (f.h - 1));
    let col = Math.trunc(u);
    let row = Math.trunc(v);
    let a = row * f.w + col;
    let b = a;
    let stride = 0;
    if (col + 1 < f.w) { b = a + 1; }
    if (row + 1 < f.h) { stride = f.w; }
    let tx = u - (col);
    return m.mix_d(m.mix_d(f.depth[a], f.depth[b], tx),
                   m.mix_d(f.depth[a + stride], f.depth[b + stride], tx), v - (row));
}

function scatter(dst, w, h, x, y, amount) {
    let u = m.clamp_d(x, 0.0, (w - 1));
    let v = m.clamp_d(y, 0.0, (h - 1));
    let col = Math.trunc(u);
    let row = Math.trunc(v);
    let a = row * w + col;
    let b = a;
    let stride = 0;
    if (col + 1 < w) { b = a + 1; }
    if (row + 1 < h) { stride = w; }
    let tx = u - (col);
    let ty = v - (row);
    dst[a] = dst[a] + amount * (1.0 - tx) * (1.0 - ty);
    dst[b] = dst[b] + amount * tx * (1.0 - ty);
    dst[a + stride] = dst[a + stride] + amount * (1.0 - tx) * ty;
    dst[b + stride] = dst[b + stride] + amount * tx * ty;
}

function add(f, x, y, radius, volume) {
    if (f.w == 0 || radius <= 0.0 || volume <= 0.0) { return; }
    let cx = m.clamp_d(x, 0.0, (f.w - 1));
    let cy = m.clamp_d(y, 0.0, (f.h - 1));
    if (radius <= 1.0) {
        scatter(f.depth, f.w, f.h, cx, cy, volume);
        return;
    }
    let rx = Math.trunc(m.min_d(radius, f.w));
    let ry = Math.trunc(m.min_d(radius, f.h));
    let total = 0.0;
    let pass = 0;
    while (pass < 2) {
        let j = 0 - ry;
        while (j <= ry) {
            let i = 0 - rx;
            while (i <= rx) {
                let u = (i) / radius;
                let v = (j) / radius;
                let q = 1.0 - u * u - v * v;
                if (q > 0.0) {
                    if (pass == 0) { total = total + q * q; }
                    else { scatter(f.depth, f.w, f.h, cx + (i), cy + (j), volume * q * q / total); }
                }
                i = i + 1;
            }
            j = j + 1;
        }
        pass = pass + 1;
    }
}

function push(f, x, y, dx, dy, radius) {
    if (radius <= 0.0 || (dx == 0.0 && dy == 0.0)) { return; }
    let w = f.w;
    let h = f.h;
    let i = 0;
    while (i < w * h) {
        f.next[i] = 0.0;
        i = i + 1;
    }
    let row = 0;
    while (row < h) {
        let col = 0;
        while (col < w) {
            let k = row * w + col;
            let a = f.depth[k];
            if (a > 0.0) {
                let u = ((col) - x) / radius;
                let v = ((row) - y) / radius;
                let q = 1.0 - u * u - v * v;
                if (q > 0.0) {
                    scatter(f.next, w, h, (col) + dx * q * q, (row) + dy * q * q, a);
                } else { f.next[k] = f.next[k] + a; }
            }
            col = col + 1;
        }
        row = row + 1;
    }
    i = 0;
    while (i < w * h) {
        f.depth[i] = f.next[i];
        i = i + 1;
    }
}

function flux(delta, left, right, threshold, rate) {
    if (delta > threshold && left > 0.0) {
        return m.min_d(0.24 * left, rate * (delta - threshold) * left / (left + 0.3));
    }
    if (delta < 0.0 - threshold && right > 0.0) {
        return 0.0 - m.min_d(0.24 * right, rate * (0.0 - delta - threshold) * right / (right + 0.3));
    }
    return 0.0;
}

function advance(a, p, b, w, h, tension, threshold, rate) {


    let row = 0;
    while (row < h) {
        let col = 0;
        while (col < w) {
            let i = row * w + col;
            let z = a[i];
            let curve = 0.0;
            if (col > 0) { curve = curve + (z - a[i - 1]); }
            if (col + 1 < w) { curve = curve + (z - a[i + 1]); }
            if (row > 0) { curve = curve + (z - a[i - w]); }
            if (row + 1 < h) { curve = curve + (z - a[i + w]); }
            p[i] = z + tension * curve;
            b[i] = z;
            col = col + 1;
        }
        row = row + 1;
    }



    row = 0;
    while (row < h) {
        let col = 0;
        while (col < w) {
            let i = row * w + col;
            if (col + 1 < w && (a[i] > 0.0 || a[i + 1] > 0.0)) {
                let east = flux(p[i] - p[i + 1], a[i], a[i + 1], threshold, rate);
                b[i] = b[i] - east;
                b[i + 1] = b[i + 1] + east;
            }
            if (row + 1 < h && (a[i] > 0.0 || a[i + w] > 0.0)) {
                let south = flux(p[i] - p[i + w], a[i], a[i + w], threshold, rate);
                b[i] = b[i] - south;
                b[i + w] = b[i + w] + south;
            }
            col = col + 1;
        }
        row = row + 1;
    }
    let k = 0;
    while (k < w * h) {
        a[k] = b[k];
        k = k + 1;
    }
}

function step(f, d, seconds) {
    if (seconds <= 0.0 || f.w == 0) { return; }
    let t = m.saturate(d.tension);
    let limit = m.max_d(0.0, d.yield_stress);
    let rate = 5.0 * m.min_d(seconds, 0.25) / m.max_d(0.05, d.viscosity);
    let count = 1 + (Math.trunc((rate * (1.0 + 8.0 * t) / 0.19)));
    let i = 0;
    while (i < count) {
        advance(f.depth, f.pressure, f.next, f.w, f.h, t, limit, rate / (count));
        i = i + 1;
    }
}

class Field {
    constructor(w, h) {
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w*h > 16777216) {
            w = h = 0;
        }
        this.w = w;
        this.h = h;
        this.depth = new Float64Array(w*h);
        this.pressure = new Float64Array(w*h);
        this.next = new Float64Array(w*h);
    }
    add(x, y, radius, amount) { add(this, x, y, radius, amount); }
    push(x, y, dx, dy, radius) { push(this, x, y, dx, dy, radius); }
    step(d, seconds) { step(this, d, seconds); }
    volume() { return volume(this); }
    sample(x, y) { return sample(this, x, y); }
}
export {Field, defaults};
