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

  function onMotion(e) {
    const a = e.acceleration;
    let dev;
    if (a && a.x != null) dev = Math.hypot(a.x, a.y, a.z);
    else {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x == null) return;
      dev = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
    }
    const v = Math.min(1, dev / 12); // săritul la concert = 10-15 m/s²
    motion = motion * 0.9 + v * 0.1 * 3; // reacționează repede, se calmează lin
    motion = Math.min(1, motion);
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
    async start() {
      if (running) return;
      running = true;
      // pe iPhone, senzorul cere permisiune la un tap
      try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
      window.addEventListener('devicemotion', onMotion);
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
    /** energia 0-100: mișcarea contează cel mai mult, volumul adaugă până la 25 */
    get value() {
      return Math.round(Math.min(100, Math.max(motion, taps) * 85 + mic * 25));
    },
    dispose() { clearInterval(timer); this.stop(); },
  };
}
