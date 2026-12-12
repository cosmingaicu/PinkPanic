// 🔊 Vibe Radar: cât de tare dansezi, calculat PE TELEFON.
// Senzorul de mișcare (+ opțional volumul de la microfon) devine un singur număr 0-100.
// Nu se trimite nimic altceva: nici sunet, nici date brute de la senzori.

export function createVibeMeter() {
  let motion = 0; // 0..1, mișcare netezită
  let taps = 0; // pe laptop: click / SPAȚIU rapid „pompează” energia
  let mic = 0; // 0..1, volum netezit
  let audio = null;
  let running = false;
  let lastT = performance.now();

  let lastG = null;
  let permission = '-';
  let events = 0;
  function onMotion(e) {
    const a0 = e.acceleration, g0 = e.accelerationIncludingGravity;
    if (!(a0 && a0.x != null) && !(g0 && g0.x != null)) return; // unele browsere trimit evenimente goale
    events++;
    let dev = 0;
    const a = e.acceleration;
    if (a && a.x != null) dev = Math.hypot(a.x, a.y ?? 0, a.z ?? 0);
    const g = e.accelerationIncludingGravity;
    if (g && g.x != null) {
      // unele telefoane dau „acceleration” mereu 0 -> folosim și saltul față de citirea anterioară
      if (lastG) dev = Math.max(dev, Math.hypot(g.x - lastG.x, g.y - lastG.y, g.z - lastG.z) * 1.5, Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81));
      lastG = { x: g.x, y: g.y, z: g.z };
    }
    const v = Math.min(1, dev / 9); // scuturat / sărit = 8-15 m/s²
    if (v > motion) motion = Math.min(1, motion + (v - motion) * 0.35); // urcă repede
  }

  function tick() {
    const now = performance.now();
    const dt = (now - lastT) / 1000;
    lastT = now;
    motion *= Math.pow(0.5, dt / 1.2);
    taps *= Math.pow(0.5, dt / 1.5);
    if (audio) {
      audio.an.getFloatTimeDomainData(audio.buf);
      let sum = 0;
      for (const x of audio.buf) sum += x * x;
      const rms = Math.sqrt(sum / audio.buf.length);
      mic = mic * 0.85 + Math.min(1, rms * 6) * 0.15;
    }
  }
  const timer = setInterval(() => running && tick(), 100);

  return {
    /** Pe iPhone: TREBUIE apelat direct din tap (înainte de orice await). */
    requestPermission() {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        return DeviceMotionEvent.requestPermission()
          .then((r) => ((permission = r), r === 'granted'))
          .catch((e) => ((permission = 'eroare: ' + (e?.name ?? e)), false));
      }
      permission = 'nu e nevoie';
      return Promise.resolve(true);
    },
    async start(permission) {
      if (!running) {
        running = true;
        window.addEventListener('devicemotion', onMotion);
      }
      const before = events;
      await new Promise((r) => setTimeout(r, 1500));
      if (events > before) return 'ok'; // vin date reale -> merge, orice ar zice restul
      if (permission === false) return 'denied';
      if (!window.isSecureContext) return 'insecure';
      if (typeof DeviceMotionEvent === 'undefined') return 'unsupported';
      return 'silent'; // laptop fără senzor sau browser care îl blochează
    },
    stop() {
      running = false;
      window.removeEventListener('devicemotion', onMotion);
      audio?.stream.getTracks().forEach((t) => t.stop());
      audio = null;
    },
    tap() {
      taps = Math.min(1, taps + 0.12);
    },
    async enableMic() {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      audio = { stream, an, buf: new Float32Array(an.fftSize) };
    },
    get micOn() { return !!audio; },
    get running() { return running; },
    get sensorEvents() { return events; },
    get permission() { return permission; },
    /** energia 0-100: mișcarea contează cel mai mult, volumul adaugă până la 25 */
    get value() {
      return Math.round(Math.min(100, Math.max(motion, taps) * 85 + mic * 25));
    },
    dispose() { clearInterval(timer); this.stop(); },
  };
}
