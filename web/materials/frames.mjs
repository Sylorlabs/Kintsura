// Each simulation has at most one outstanding tick. Park it offscreen and
// resume the same callback when visible, even across a resize while parked.
export function frames(canvas, signal) {
  let visible = true, handle = 0, pending = null;
  function sync() {
    if (!visible || globalThis.document?.hidden || signal.aborted) {
      if (handle) cancelAnimationFrame(handle);
      handle = 0;
    } else if (pending && !handle) {
      handle = requestAnimationFrame(now => {
        const run = pending;
        pending = null;
        handle = 0;
        run(now);
      });
    }
  }
  const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    sync();
  });
  if (observer) observer.observe(canvas);
  globalThis.document?.addEventListener?.('visibilitychange', sync, {signal});
  function stop() {
    if (handle) cancelAnimationFrame(handle);
    handle = 0;
    pending = null;
  }
  signal.addEventListener('abort', () => {
    if (observer) observer.disconnect();
    stop();
  }, {once:true});
  return {next(fn) {pending = fn; sync(); return 1}, stop};
}
