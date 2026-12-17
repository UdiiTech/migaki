// One POST helper that works in a browser, in Electron (Windows) and in Capacitor (Android).
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };

export async function post(url, body, headers = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.CapacitorHttp) {
    const r = await cap.Plugins.CapacitorHttp.post({ url, headers: h, data: body });
    return { status: r.status, json: typeof r.data === 'string' ? parse(r.data) : r.data };
  }
  if (window.native?.post) return window.native.post(url, h, body);
  const r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify(body) });
  return { status: r.status, json: parse(await r.text()) };
}
