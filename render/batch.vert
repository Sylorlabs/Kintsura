#version 300 es
precision highp float;
layout(location=0) in vec4 box;   // center, half extent in pixels
layout(location=1) in vec4 tint;
layout(location=2) in vec4 params;
uniform vec4 frame; // 2/w, 2/h, elapsed seconds, reserved
out vec2 uv;
flat out vec4 color;
flat out vec4 effect;
flat out vec2 rotor;
void main() {
    uv = 2.0 * vec2(gl_VertexID & 1, gl_VertexID >> 1) - 1.0;
    vec2 p = (box.xy + uv * box.zw) * frame.xy - 1.0;
    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
    color = tint;
    effect = vec4(params.x + params.y * frame.z, params.zw, frame.z);
    rotor = vec2(cos(effect.x), sin(effect.x));
}
