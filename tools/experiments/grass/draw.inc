    if (blades && canvas_indexed() && bind_indices(blades)) {
        GLuint counts;
        if (blades_only) {
            // This experiment applies only to disjoint controls.
            if(blades>=2048) abort();
            for(int i=0;i<batch->size;++i)
                for(int j=0;j<i;++j) {
                    Rect a=batch->rect[i], b=batch->rect[j];
                    if(a.x < b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y) abort();
                }
        }
        if(mask) {
            glEnable(GL_DEPTH_TEST);
            glDepthFunc(GL_ALWAYS);
            glClearDepth(0.);
            glClear(GL_DEPTH_BUFFER_BIT);
            glColorMask(0,0,0,0);
            glUseProgram(mask);
            glUniform1i(glGetUniformLocation(mask,"uBlades"),blades);
            glDrawElementsInstanced(GL_TRIANGLES,15*blades,GL_UNSIGNED_INT,(void*)(6*sizeof(GLuint)),batch->size);
            work.calls++;
            glColorMask(1,1,1,1);
            glDepthMask(GL_FALSE);
            glDepthFunc(GL_GEQUAL);
        }
        if (count_samples) {
            glGenQueries(1,&counts);
            glBeginQuery(GL_SAMPLES_PASSED,counts);
        }
        if(original_z) {
            glUseProgram(original_z);
            glUniform1i(glGetUniformLocation(original_z,"uBlades"),blades);
            glDrawElementsInstanced(GL_TRIANGLES,6+15*blades,GL_UNSIGNED_INT,NULL,batch->size);
        } else if (blades_only) {
            glUseProgram(ground_only);
            glDrawElementsInstanced(GL_TRIANGLES,6,GL_UNSIGNED_INT,NULL,batch->size);
            work.calls++;
            glUseProgram(blades_only);
            glUniform1i(glGetUniformLocation(blades_only,"uBlades"),blades);
            glDrawElementsInstanced(GL_TRIANGLES,15*blades,GL_UNSIGNED_INT,(void*)(6*sizeof(GLuint)),batch->size);
        } else
            glDrawElementsInstanced(GL_TRIANGLES, 6 + 15 * blades, GL_UNSIGNED_INT, NULL, batch->size);
        if (count_samples) {
            GLuint n;
            glEndQuery(GL_SAMPLES_PASSED);
            glGetQueryObjectuiv(counts,GL_QUERY_RESULT,&n);
            glDeleteQueries(1,&counts);
            fprintf(stderr,"samples %d %u\n",batch->size,n);
        }
        if(mask) {
            glDepthMask(GL_TRUE);
            glDisable(GL_DEPTH_TEST);
        }
    }
