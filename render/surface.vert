#version 300 es
precision highp float;

layout(location=0) in vec3 pos;
layout(location=1) in vec4 normal;
layout(location=2) in float grain;
uniform vec4 spin, frame, part, wave, poke;

out vec3 viewNormal;
out vec3 detail; // accessibility, grain, traveling surface response
out vec3 model;

float sat(float x) { return clamp(x, 0.0, 1.0); }

// Match the decoded vertex stream's precomputed cavity mask.
float cavity(vec3 p) {
    if (p.z <= 15.0 || p.z >= 67.0 || p.y >= 25.0 || p.y <= -40.0) return 1.0;
    vec2 orbit = vec2(abs(p.x) - 31.0, p.y - 3.0) / vec2(23.0, 21.0);
    vec2 nose = (p.xy + vec2(0.0, 19.0)) / vec2(17.0, 24.0);
    float mask = min(0.81 * dot(orbit, orbit), 0.86 * dot(nose, nose));
    return 1.0 - 0.89 * (1.0 - smoothstep(39.0, 66.0, p.z))
                      * (1.0 - smoothstep(0.0, 1.0, mask));
}

void main() {
    vec3 n = normal.xyz;
    model = pos;
    detail = vec3(normal.w, grain, 0.0);
    if (part.w > 0.5) {
        model *= 0.005;
        n = -n;
        if (part.x == 0.0) detail.x *= cavity(model);
        detail.y = sin(model.x * 0.18 + sin(model.z * 0.12))
                 * sin(model.z * 0.13 + model.y * 0.17);
    }
    vec3 p = model;
    if (part.z != 0.0 && part.y != 0.0) {
        float a = part.y * part.z * 0.92;
        mat2 cut = mat2(cos(a), -sin(a), sin(a), cos(a));
        vec2 hinge = vec2(60.0 * part.z, 34.0);
        p.xy = cut * (p.xy - hinge) + hinge + part.y * vec2(25.0 * part.z, 14.0);
        n.xy = cut * n.xy;
    }
    mat2 yaw = mat2(spin.x, -spin.y, spin.y, spin.x);
    mat2 pitch = mat2(spin.z, spin.w, -spin.w, spin.z);
    p.xz = yaw * p.xz;
    n.xz = yaw * n.xz;
    p.yz = pitch * p.yz;
    n.yz = pitch * n.yz;

    if (part.x == 1.0 || poke.w > 0.5) {
        if (poke.z != 0.0 && p.z > -5.0) {
            vec2 d = p.xy - poke.xy;
            float d2 = dot(d, d);
            if (d2 < 5000.0) {
                float f = poke.z * exp(-d2 / 530.0) * sat((p.z + 5.0) / 16.0);
                p.z -= 15.0 * f;
                p.xy += d * f * 0.29;
                n.xy -= d * f * 0.047;
            }
        }
        if (wave.z > 0.001) {
            vec2 d = p.xy - wave.xy;
            float r = sqrt(1.0 + dot(d, d));
            float k = 0.21 * r - wave.w;
            float decay = wave.z / (1.0 + r * 0.012);
            p += n * (decay * sin(k) * 1.6);
            n.xy -= d / r * (cos(k) * decay * 0.48);
            detail.z = decay * (0.5 + 0.5 * sin(k + 0.9));
        }
        n *= inversesqrt(dot(n, n) + 0.00001);
    }
    viewNormal = n;
    gl_Position = vec4(p.xy * frame.xy + frame.zw, -p.z / 280.0, 1.0);
}
