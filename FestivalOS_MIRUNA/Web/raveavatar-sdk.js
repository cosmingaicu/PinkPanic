/*
 * raveavatar-sdk.js — pentru aplicația de avatar (colega). Fără dependențe, merge în orice framework
 * (React, Vue, HTML simplu). Pune build-ul Unity Web într-un iframe și îl controlează prin postMessage.
 *
 *   const screen = RaveAvatarScreen.mount(document.getElementById("robot"), {
 *     src: "/raveavatar/index.html",   // folderul build-ului Unity, publicat pe același site sau oriunde
 *     background: "#140c22",            // culoarea interfeței aplicației
 *     interval: 10                      // secunde per persoană în coadă
 *   });
 *   screen.showAvatar(avatarJson);      // după „Create avatar”: apare imediat robotul cu skin-ul persoanei
 *   screen.enqueue(altAvatar);          // pentru ecranul mare: intră în coadă (rotire la 10 s)
 *   screen.startMic();                  // apelează-l DIN click-ul unui buton (regula browserelor)
 *   screen.on("avatarShown", d => console.log(d.name, d.index, d.count));
 */
(function (global) {
  function mount(container, opts) {
    opts = opts || {};
    var src = opts.src || "/raveavatar/index.html";
    var q = [];
    if (opts.background) q.push("bg=" + encodeURIComponent(opts.background));
    if (opts.interval) q.push("interval=" + encodeURIComponent(opts.interval));
    if (opts.style) q.push("style=" + encodeURIComponent(opts.style));
    if (opts.micButton === false) q.push("mic=0");
    var url = src + (q.length ? (src.indexOf("?") >= 0 ? "&" : "?") + q.join("&") : "");

    var frame = document.createElement("iframe");
    frame.src = url;
    frame.title = opts.title || "Rave avatar";
    frame.setAttribute("allow", "microphone; autoplay; fullscreen");
    frame.style.cssText = "border:0;width:100%;height:100%;display:block;background:" + (opts.background || "#0e0917");
    container.appendChild(frame);

    var ready = false, queue = [], listeners = {};
    function post(cmd, data) {
      var msg = { target: "raveavatar", cmd: cmd, data: data };
      if (ready) frame.contentWindow.postMessage(msg, "*"); else queue.push(msg);
    }
    window.addEventListener("message", function (e) {
      if (e.source !== frame.contentWindow || !e.data || e.data.source !== "raveavatar") return;
      if (e.data.type === "ready") {
        ready = true;
        queue.forEach(function (m) { frame.contentWindow.postMessage(m, "*"); });
        queue = [];
      }
      (listeners[e.data.type] || []).forEach(function (cb) { try { cb(e.data.data); } catch (err) { console.error(err); } });
      (listeners["*"] || []).forEach(function (cb) { cb(e.data.type, e.data.data); });
    });

    return {
      iframe: frame,
      // avatar = JSON-ul din aplicație; image (opțional, recomandat) = PNG-ul avatarului:
      //   canvas.toDataURL("image/png"), un link https sau un <canvas>/<img> (îl convertim noi).
      //   Din desen robotul primește fața, părul și hanoracul, totul calculat local în Unity.
      showAvatar: function (avatar, image) { post("showAvatar", withImage(avatar, image)); },
      enqueue: function (avatar, image) { post("enqueue", withImage(avatar, image)); },
      enqueueMany: function (list) { post("enqueueMany", list); },
      // lotul FestivalOS pentru scenă ({ format: "FESTIVALOS_STAGE_BATCH_1", avatars: [...] }): înlocuiește coada
      loadBatch: function (batch) { post("loadBatch", batch); },
      attachImage: function (id, image) { post("attachImage", { id: id, image: toDataUrl(image) }); },
      next: function () { post("next"); },
      clearQueue: function () { post("clearQueue"); },
      setQueueInterval: function (sec) { post("setQueueInterval", sec); },
      setQueueEnabled: function (on) { post("setQueueEnabled", !!on); },
      setBackground: function (hex) { frame.style.background = hex; post("setBackground", hex); },
      setSkinStyle: function (s) { post("setSkinStyle", s); },          // "game" (implicit) | "neon" | "hologram" | "marble"
      startMic: function () { post("startMic"); },
      stopMic: function () { post("stopMic"); },
      setAudioMode: function (m) { post("setAudioMode", m); },          // "mic" | "demo" | "manual"
      reach: function (bars) { post("reach", bars); },
      on: function (type, cb) { (listeners[type] = listeners[type] || []).push(cb); return this; },
      destroy: function () { frame.remove(); }
    };
  }
  function toDataUrl(image) {
    if (!image) return null;
    if (typeof image === "string") return image;
    if (image instanceof HTMLCanvasElement) return image.toDataURL("image/png");
    if (image instanceof HTMLImageElement) {
      var c = document.createElement("canvas");
      c.width = image.naturalWidth; c.height = image.naturalHeight;
      c.getContext("2d").drawImage(image, 0, 0);
      return c.toDataURL("image/png");   // imaginea trebuie să fie de pe același domeniu (sau cu CORS)
    }
    return null;
  }
  function withImage(avatar, image) {
    var img = toDataUrl(image);
    if (!img) return avatar;
    var a = typeof avatar === "string" ? JSON.parse(avatar) : Object.assign({}, avatar);
    a.image = img;
    return a;
  }
  global.RaveAvatarScreen = { mount: mount };
})(window);
