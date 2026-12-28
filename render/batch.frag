#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 color;
flat in vec4 effect;
flat in vec2 rotor;
out vec4 pixel;

// A luminous rotating wavefront with a travelling highlight and soft inner glow.
void main() {
    float radius = length(uv);
    vec2 dir = uv / max(radius, 0.0001);
    float spot = dot(rotor, dir);
    float wave = dot(rotor, vec2(dir.x * dir.x - dir.y * dir.y, 2.0 * dir.x * dir.y));
    float d = abs(radius - (0.68 + effect.z * wave));
    float aa = max(fwidth(d) * 0.5, 0.001);
    float edge = 1.0 - smoothstep(effect.y - aa, effect.y + aa, d);
    float bloom = 1.0 / (1.0 + 125.0 * d * d);
    float opacity = max(edge, 0.69 * bloom + 0.14 * max(0.0, 1.0 - radius));
    float alpha = color.a * opacity * (1.0 - smoothstep(0.89, 1.0, radius));
    vec3 lit = color.rgb * (0.65 + 0.35 * spot + 0.28 * edge);
    lit += vec3(0.64 * edge * smoothstep(0.73, 1.0, spot));
    pixel = vec4(min(lit, vec3(1.0)) * alpha, alpha);
}
