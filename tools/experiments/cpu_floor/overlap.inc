
// The simulation used this pool and joined every worker before we got here.
// Each task owns one Stand and one disjoint atlas rectangle. The main thread
// builds and submits the moving game while the three workers start shading.
void launch_tiles(Batch *batch, void (*run)(Surface *, int)) {
    if (queue || tile_task || worker_count != 3 || batch->size != 100)
        abort();
    tile_task = run;
    SDL_AtomicSet(&cursor, 0);
    queue = batch;
    for (int i = 0; i < worker_count; ++i)
        SDL_SemPost(workers[i].start);
}

void join_tiles(Batch *batch) {
    if (queue != batch || !tile_task)
        abort();
    consume();
    for (int i = 0; i < worker_count; ++i)
        SDL_SemWait(done);
    queue = NULL;
    tile_task = NULL;
}
