// Standalone diagnostic. Sweep the left or top edge of an isolated triangle
// around the subpixel tie where it stops covering the target pixel center.
if (batch->size == 100 && blades == 564) {
    GLuint shader = canvas_program(
        "layout(location=0) in vec2 p; void main(){gl_Position=vec4(p,0.,1.);}",
        "out vec4 color; void main(){color=vec4(1.);}", NULL);
    GLuint array, buf;
    glUseProgram(shader);
    glGenVertexArrays(1, &array);
    glBindVertexArray(array);
    glGenBuffers(1, &buf);
    glBindBuffer(GL_ARRAY_BUFFER, buf);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, NULL);
    glEnableVertexAttribArray(0);
    glClearColor(0, 0, 0, 1);
    enum { RUNS = 200 };
    static float triangles[RUNS][WIDTH][3][2];
    static RGBA4 pix[HEIGHT][WIDTH];
    int failures = 0;
    for (int axis = 0; axis < 2; axis++) {
        int w = axis ? HEIGHT : WIDTH, h = axis ? WIDTH : HEIGHT;
        glClear(GL_COLOR_BUFFER_BIT);
        for (int row = 0; row < RUNS; row++)
            for (int i = 0; i < w; i++) {
                double x = i + .5 + 1. / 512 + (row - 100) * .000001;
                for (int k = 0; k < 3; k++) {
                    double u = (k == 2 ? i + .92 : x) * 2 / w - 1;
                    double v = (row + (k == 0 ? .25 : k == 1 ? .75 : .5)) * 2 / h - 1;
                    triangles[row][i][k][0] = axis ? v : u;
                    triangles[row][i][k][1] = axis ? -u : -v;
                }
            }
        glBufferData(GL_ARRAY_BUFFER, sizeof triangles, triangles, GL_STATIC_DRAW);
        for (int row = 0; row < RUNS; row++)
            glDrawArrays(GL_TRIANGLES, row * WIDTH * 3, w * 3);
        glReadPixels(0, 0, WIDTH, HEIGHT, GL_RGBA, GL_UNSIGNED_BYTE, pix);
        if (!shader || glGetError())
            abort();
        int standard = 0, model = 0;
        for (int row = 0; row < RUNS; row++)
            for (int i = 0; i < w; i++) {
                float clip = triangles[row][i][0][axis] * (axis ? -1 : 1);
                float threshold = i + .5f + 1.f / 512;
                float halfsize = w * .5f;
                float a = clip * halfsize;
                float b = axis ? scaled_clip(clip, 25, 4, 8) : scaled_clip(clip, 5, 2, 9);
                bool observed = pix[HEIGHT - 1 - (axis ? i : row)][axis ? row : i][0] != 0;
                standard += observed != (a + halfsize < threshold);
                model += observed != (b + halfsize < threshold);
            }
        printf("%c %d probes, float multiply %d misses, modeled multiply %d misses\n",
               axis ? 'y' : 'x', w * RUNS, standard, model);
        failures += model;
    }
    exit(failures != 0);
}
