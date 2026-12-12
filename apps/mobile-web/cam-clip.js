// 🎥 Clipul incidentului din camera lui Cosmin: rulează în buclă cadrele salvate (ultimele ~3 s),
// cu banda „● REC · Camera C1 · bătaie 83%”. Folosit în panoul operatorului și pe ecranul îngerului.
const LABEL = { fight: 'bătaie', mosh: 'mosh periculos' };

export async function mountCamClip(host, incidentId, { base = window.FESTIVAL_API ?? '', height = 170 } = {}) {
  let info;
  try {
    const r = await fetch(`${base}/api/cameras/incident/${encodeURIComponent(incidentId)}`);
    if (!r.ok) throw new Error();
    info = await r.json();
  } catch { info = { frames: 0, fps: 8 }; }
  const wrap = document.createElement('div');
  wrap.className = 'cam-clip';
  wrap.style.cssText = `position:relative;width:100%;height:${height}px;border-radius:10px;overflow:hidden;background:#000;margin:6px 0 2px`;
  const img = document.createElement('img');
  img.alt = 'Clip din camera de supraveghere';
  img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
  const tag = document.createElement('div');
  tag.style.cssText = 'position:absolute;left:8px;top:8px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font:700 11px system-ui,sans-serif;letter-spacing:.04em';
  tag.innerHTML = '<span style="color:#ff2d55">●</span> REC';
  const cap = document.createElement('div');
  cap.style.cssText = 'position:absolute;left:0;right:0;bottom:0;padding:6px 8px;background:linear-gradient(transparent,rgba(0,0,0,.75));color:#fff;font:600 11px system-ui,sans-serif';
  cap.textContent = info.label ? `Camera ${info.camera ?? ''} · ${LABEL[info.label] ?? info.label} ${Math.round((info.score ?? 0) * 100)}%` : 'Camera';
  wrap.append(img, tag, cap);
  host.appendChild(wrap);

  const n = info.frames || 0;
  if (!n) { img.src = `${base}/api/cameras/snapshot/${encodeURIComponent(incidentId)}`; return { stop() {} }; }
  const urls = Array.from({ length: n }, (_, i) => `${base}/api/cameras/frame/${encodeURIComponent(incidentId)}/${i}`);
  urls.forEach((u) => { const p = new Image(); p.src = u; }); // preîncărcare
  let i = 0;
  let pause = 0;
  const step = Math.round(1000 / Math.min(12, info.fps || 8));
  img.src = urls[0];
  const t = setInterval(() => {
    if (!wrap.isConnected) { clearInterval(t); return; }
    if (pause > 0) { pause -= 1; return; }
    i = (i + 1) % n;
    if (i === 0) pause = Math.round(700 / step); // mică pauză înainte de reluare
    img.src = urls[i];
  }, step);
  img.addEventListener('error', () => { if (i === 0) img.src = `${base}/api/cameras/snapshot/${encodeURIComponent(incidentId)}`; });
  return { stop: () => clearInterval(t) };
}
