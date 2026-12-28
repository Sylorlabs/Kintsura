#version 300 es
precision highp float;

uniform vec4 part, albedo, finish;
in vec3 viewNormal;
in vec3 detail;
in vec3 model;
layout(location=0) out vec4 pixel;

float sat(float x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x*x; }
vec3 fresnel(vec3 f0, float cosTheta) {
    float x = 1.0 - sat(cosTheta);
    return f0 + (1.0 - f0) * (sq(sq(x)) * x);
}

struct Surface {
    vec3 diffuse;
    vec3 f0;
    float alpha2;
    float wrap;
};

// Orthographic view. Irradiance is divided by pi, which cancels the
// normalization in both Lambert and GGX. Light directions are constant.
vec3 illuminate(Surface s, vec3 n, vec3 l, float radius2) {
    float nl = dot(n, l);
    float nv = max(n.z, 0.001);
    vec3 h = normalize(l + vec3(0.0, 0.0, 1.0));
    vec3 f = fresnel(s.f0, h.z);
    float wrapped = max(nl + s.wrap, 0.0) / sq(1.0 + s.wrap);
    vec3 diffuse = (1.0 - f) * s.diffuse * wrapped;
    nl = max(nl, 0.0);
    // Broaden the normalized distribution for finite light sources.
    float a2 = min(1.0, s.alpha2 + radius2);
    float d = a2 / sq(1.0 + (a2 - 1.0) * sq(sat(dot(n, h))));
    float gv = nl * sqrt(nv*nv * (1.0 - a2) + a2);
    float gl = nv * sqrt(nl*nl * (1.0 - a2) + a2);
    float visibility = 0.5 / max(gv + gl, 0.0001);
    return diffuse + f * (d * visibility * nl);
}

vec3 encode(vec3 c) {
    // Gentle shoulder above diffuse white, then linear RGB to sRGB.
    vec3 high = max(c - 0.72, 0.0);
    c = min(c, 0.72) + high / (1.0 + high / 0.28);
    return mix(12.92*c, 1.055*pow(c, vec3(1.0/2.4)) - 0.055,
               greaterThan(c, vec3(0.0031308)));
}

void main() {
    vec3 n = viewNormal * inversesqrt(max(dot(viewNormal,viewNormal), 1e-8));
    vec3 dx = dFdx(n), dy = dFdy(n);
    float variance = min(0.035, 0.08 * (dot(dx,dx) + dot(dy,dy)));
    float ao = sat(detail.x);
    float wet = sat(detail.z);
    float grain = detail.y;
    vec3 base = albedo.rgb;
    float rough = albedo.a, metal = finish.x, spec = finish.y, wrap = finish.z;
    float ambient = 0.25;
    float access = ao;
    if (part.x == 1.0) {
        // A cooler red in the valleys keeps low light from turning ochre.
        base = mix(vec3(0.84,0.375,0.375), vec3(0.53,0.115,0.155), sat(1.48*(1.0-ao)));
        base += 0.018 * grain + wet * vec3(0.04,0.075,0.09);
        rough = 0.33 + grain * 0.025 - wet * 0.08;
        metal = 0.0;
        spec = 0.027 + wet * 0.012;
        wrap = 0.32;
        ambient = 0.27;
        access = mix(0.145,1.0,ao);
    } else if (part.x == 0.0) {
        bool tooth = abs(model.y + 59.0) < 9.0 && model.z > 38.0 && abs(model.x) < 35.0;
        base = (tooth ? vec3(0.96,0.92,0.84) : vec3(0.88,0.78,0.63)) + grain * 0.014;
        rough = tooth ? 0.42 : 0.61;
        metal = 0.0;
        spec = 0.035;
        wrap = 0.04;
        ambient = 0.082;
        access = mix(0.003,1.0,ao*ao);
    } else if (part.x == 2.0) {
        base = vec3(0.58,0.625,0.71) + grain * 0.009;
        rough = 0.53;
        metal = 0.0;
        spec = 0.04;
        wrap = 0.08;
        ambient = 0.145;
        access = mix(0.035,1.0,ao*ao);
    }
    base = clamp(base, 0.0, 1.0);
    vec3 f0 = mix(vec3(sat(spec)), base, sat(metal));
    Surface s = Surface(base*(1.0-sat(metal)), f0, sq(sq(sat(rough))) + variance, sat(wrap));
    vec3 key = illuminate(s,n,normalize(vec3(-0.46,0.71,0.52)),0.009);
    vec3 fill = illuminate(s,n,normalize(vec3(0.85,0.18,0.36)),0.036);
    vec3 rim = illuminate(s,n,normalize(vec3(0.70,0.61,-0.35)),0.06);
    vec3 left = illuminate(s,n,normalize(vec3(-0.91,0.28,-0.16)),0.09);
    vec3 direct = key * 0.88 + fill * vec3(0.145,0.18,0.255)
                + rim * vec3(0.32,0.43,0.64) + left * vec3(0.15,0.19,0.26);
    vec3 envF = mix(fresnel(f0,n.z), f0, sat(rough));
    vec3 bounce = (1.0-envF)*s.diffuse*ambient + envF*vec3(0.31,0.39,0.5);
    vec3 color = access * (direct + bounce);
    float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))));
    pixel = vec4(encode(color) + (noise-0.5)/255.0, 1.0);
}
