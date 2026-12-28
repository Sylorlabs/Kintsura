// The standalone export inlines these same sources for static hosts.
export function loadShaders(signal) {
  return Promise.all(['vert', 'frag'].map(async ext => {
    const url = new URL('../render/surface.' + ext, import.meta.url);
    const response = await fetch(url, {signal});
    if (!response.ok) throw Error(url + ': HTTP ' + response.status);
    return response.text();
  }));
}
