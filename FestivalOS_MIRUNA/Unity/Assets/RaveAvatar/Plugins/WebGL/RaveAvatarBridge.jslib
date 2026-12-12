// RaveAvatarBridge.jslib — partea JavaScript a build-ului Web.
//  1) Microfonul în browser: getUserMedia → Web Audio → la fiecare 512 eșantioane calculăm puterea medie pe
//     3 benzi (bas < 150 Hz, mijloc < 2500 Hz, înalte), cu aceleași filtre ca în C# (OnsetDetector).
//     C# (LiveBeatDetector) citește benzile cu RaveMic_Read și face restul (BPM, drop, breakdown).
//  2) Evenimente spre pagina-gazdă (aplicația): RaveBridge_Notify → window event + postMessage către părinte.
mergeInto(LibraryManager.library, {

  RaveMic_Start: function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 0;
    var M = window.__raveMic;
    if (!M) {
      M = window.__raveMic = { hops: [], running: false, starting: false, sampleRate: 44100 };
    }
    if (M.running || M.starting) return 1;
    M.starting = true;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    var ctx = M.ctx || (M.ctx = new Ctx());
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    }).then(function (stream) {
      M.stream = stream;
      M.sampleRate = ctx.sampleRate;
      var src = ctx.createMediaStreamSource(stream);
      var proc = ctx.createScriptProcessor(1024, 1, 1);
      var mute = ctx.createGain(); mute.gain.value = 0;     // fără feedback în difuzoare
      var a1 = 1 - Math.exp(-2 * Math.PI * 150 / ctx.sampleRate);
      var a2 = 1 - Math.exp(-2 * Math.PI * 2500 / ctx.sampleRate);
      var lp = 0, lp2 = 0, aL = 0, aM = 0, aH = 0, n = 0;
      proc.onaudioprocess = function (e) {
        var x = e.inputBuffer.getChannelData(0);
        for (var i = 0; i < x.length; i++) {
          var s = x[i];
          lp += a1 * (s - lp); lp2 += a2 * (s - lp2);
          var m = lp2 - lp, h = s - lp2;
          aL += lp * lp; aM += m * m; aH += h * h;
          if (++n >= 512) {
            M.hops.push(aL / 512, aM / 512, aH / 512);
            aL = aM = aH = 0; n = 0;
          }
        }
        if (M.hops.length > 3 * 4096) M.hops.splice(0, M.hops.length - 3 * 4096);
      };
      src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      M.src = src; M.proc = proc; M.mute = mute;
      if (ctx.state === "suspended") ctx.resume();
      M.running = true; M.starting = false;
      window.dispatchEvent(new CustomEvent("raveavatar:mic", { detail: { running: true } }));
    }).catch(function (err) {
      M.starting = false;
      console.warn("[RaveAvatar] Microfon refuzat:", err);
      window.dispatchEvent(new CustomEvent("raveavatar:mic", { detail: { running: false, error: String(err) } }));
    });
    return 1;
  },

  RaveMic_Stop: function () {
    var M = window.__raveMic;
    if (!M) return;
    try {
      if (M.proc) { M.proc.disconnect(); M.proc.onaudioprocess = null; }
      if (M.src) M.src.disconnect();
      if (M.mute) M.mute.disconnect();
      if (M.stream) M.stream.getTracks().forEach(function (t) { t.stop(); });
    } catch (e) { }
    M.running = false; M.starting = false; M.hops = [];
  },

  RaveMic_IsRunning: function () {
    var M = window.__raveMic;
    return (M && M.running) ? 1 : 0;
  },

  RaveMic_SampleRate: function () {
    var M = window.__raveMic;
    return M ? Math.round(M.sampleRate) : 44100;
  },

  // Copiază până la maxHops hop-uri (câte 3 float-uri) în buffer-ul din C#; întoarce câte a copiat.
  RaveMic_Read: function (bufferPtr, maxHops) {
    var M = window.__raveMic;
    if (!M || !M.hops.length) return 0;
    var hops = Math.min(maxHops, Math.floor(M.hops.length / 3));
    var base = bufferPtr >> 2;
    for (var i = 0; i < hops * 3; i++) HEAPF32[base + i] = M.hops[i];
    M.hops.splice(0, hops * 3);
    return hops;
  },

  RaveBridge_Notify: function (eventPtr, payloadPtr) {
    var name = UTF8ToString(eventPtr);
    var payload = UTF8ToString(payloadPtr);
    var data = payload;
    try { data = JSON.parse(payload); } catch (e) { }
    window.dispatchEvent(new CustomEvent("raveavatar:" + name, { detail: data }));
    try {
      if (window.parent && window.parent !== window)
        window.parent.postMessage({ source: "raveavatar", type: name, data: data }, "*");
    } catch (e) { }
  }
});
