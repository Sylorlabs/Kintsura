// Both triangles of the axis-aligned soil quad yield the same plane.
// Normalized winding fixes the top right corner as the plane origin.
static void soil(Stand *s, Float4 green, int seed, Rect rect) {
    float x0 = fmaf(rect.x/640.f - 1.f,640.f,640.f);
    float y0 = fmaf(rect.y/400.f - 1.f,400.f,400.f);
    float x1 = fmaf((rect.x+SW)/640.f - 1.f,640.f,640.f);
    float y1 = fmaf((rect.y+SH)/400.f - 1.f,400.f,400.f);
    float inv = 1.f / ((x0-x1)*(y1-y0));
    float dx = -SW * ((y1-y0)*inv), dy = SH * ((x0-x1)*inv);
    float u0 = SW - dx*(x1-.5f), v0 = -dy*(y0-.5f);
    for (int y = 0; y < SH; ++y) {
        for (int x = 0; x < SW; ++x) {
            int i = y * SW + x;
            float xx = fmaf(dx,rect.x+x,u0), yy = fmaf(dy,rect.y+y,v0);
            float a = xx + seed % 100, b = yy + seed % 100;
            float turf = field(a*.16f,b*.16f)*.27f + .30f*noise(floorf(a*1.7f),floorf(b*1.7f));
            float r = SH*.24f;
            float u = fabsf(xx-56.f)-(56.f-r), v = fabsf(yy-28.f)-(28.f-r);
            float e = sqrtf(sqr(fmaxf(0,u))+sqr(fmaxf(0,v))) + fminf(0,fmaxf(u,v)) - r;
            float alpha = 1.f-cubic((e+.84f)*(1.f/.84f));
            float shade = (.88f+.19f*(1.f-yy/56.f)+.046f*(.5f-xx/112.f)) *
                          (1.f-.28f*expf(fminf(0,e)*.29f));
            Float4 c = green * (.23f+turf) * shade;
            c[3] = 1.f;
            s->soil[i] = pack8(c * alpha * 255.f);
        }
    }
}
