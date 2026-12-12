using System.Globalization;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Puntea dintre aplicația colegei (pagina web) și Unity.
    /// GameObject-ul se numește exact „RaveAvatarBridge”, ca pagina să poată apela:
    ///     unityInstance.SendMessage("RaveAvatarBridge", "ShowAvatar", jsonString)
    /// (sau, mai simplu, prin raveavatar-sdk.js / postMessage — vezi Web/README_INTEGRARE.md).
    /// Toate metodele primesc un singur string (limitarea lui SendMessage).
    /// Unity trimite înapoi evenimente: ready, avatarShown, queueChanged, section, tempo, mic.
    /// </summary>
    public class WebBridge : MonoBehaviour
    {
        public const string ObjectName = "RaveAvatarBridge";
        public AppController app;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void RaveBridge_Notify(string eventName, string payloadJson);
#endif

        public static void Notify(string eventName, string payloadJson)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            RaveBridge_Notify(eventName, string.IsNullOrEmpty(payloadJson) ? "{}" : payloadJson);
#else
            Debug.Log($"[RaveAvatar → pagină] {eventName}: {payloadJson}");
#endif
        }

        public static string Q(string s) => "\"" + (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";

        void Start() => Notify("ready", "{\"version\":2}");

        // ------------------------------------------------------------------ avatare / coadă
        /// <summary>Arată avatarul ACUM (de ex. imediat după ce persoana și-a creat avatarul) și îl pune în coadă.</summary>
        public void ShowAvatar(string json) => app.ShowAvatarJson(json, now: true);

        /// <summary>Adaugă în coadă; apare la rândul lui (implicit la fiecare 10 s).</summary>
        public void Enqueue(string json) => app.ShowAvatarJson(json, now: false);

        /// <summary>Adaugă mai multe avatare dintr-un array JSON: [ {...}, {...} ].</summary>
        public void EnqueueMany(string jsonArray) => app.EnqueueJsonArray(jsonArray);

        /// <summary>Lotul FestivalOS (stage_batch.json sau răspunsul GET /api/submissions/batch/:id): înlocuiește coada.</summary>
        public void LoadBatch(string json) => app.ShowAvatarJson(json, now: true);

        /// <summary>
        /// Imaginea avatarului (PNG), dacă vine separat de JSON: {"id":"...","image":"data:image/png;base64,..."}
        /// (sau "url": "https://..."). id = același ca la avatar. Din desen robotul primește fața, părul și hanoracul.
        /// </summary>
        public void AttachImage(string json)
        {
            if (!(MiniJson.Parse(json) is System.Collections.Generic.Dictionary<string, object> d)) return;
            d.TryGetValue("id", out var id);
            object img = null;
            foreach (var k in new[] { "image", "png", "url", "dataUrl", "src" }) if (d.TryGetValue(k, out img) && img != null) break;
            if (img != null) app.AttachImage(id?.ToString(), img.ToString());
        }

        public void ClearQueue(string _) => app.Queue.Clear();
        public void NextAvatar(string _) => app.Queue.Advance();
        public void SetQueueInterval(string seconds) { if (TryF(seconds, out float f)) app.Queue.intervalSeconds = Mathf.Max(2f, f); }
        public void SetQueueEnabled(string v) => app.Queue.rotate = IsTrue(v);

        // ------------------------------------------------------------------ aspect
        /// <summary>Culoarea de fundal, ca să se potrivească cu interfața aplicației (ex. "#140c22").</summary>
        public void SetBackground(string hex) { if (ColorUtility.TryParseHtmlString(hex, out var c)) app.SetBackground(c); }
        /// <summary>"game" (implicit: personaj de joc), "neon", "hologram" sau "marble".</summary>
        public void SetSkinStyle(string style)
        {
            string s = (style ?? "").ToLowerInvariant();
            app.SetSkinStyle(s.StartsWith("holo") ? CharacterBuilder.SkinStyle.Hologram
                           : s.StartsWith("marb") || s.StartsWith("stat") ? CharacterBuilder.SkinStyle.CyberMarble
                           : s.StartsWith("neon") ? CharacterBuilder.SkinStyle.Neon
                           : CharacterBuilder.SkinStyle.Game);
        }
        public void SetHudVisible(string v) => app.SetHudVisible(IsTrue(v));

        // ------------------------------------------------------------------ audio
        /// <summary>Pornește microfonul. Pe web trebuie apelat dintr-un click al utilizatorului (regula browserelor).</summary>
        public void StartMicrophone(string _) => app.SetAudioMode(BeatSource.Microphone);
        public void StopMicrophone(string _) => app.SetAudioMode(BeatSource.Manual);
        /// <summary>"mic", "demo" (piesa generată din cod) sau "manual".</summary>
        public void SetAudioMode(string mode)
        {
            string m = (mode ?? "").ToLowerInvariant();
            app.SetAudioMode(m.StartsWith("mic") ? BeatSource.Microphone : m.StartsWith("demo") || m.StartsWith("clip") ? BeatSource.AudioClip : BeatSource.Manual);
        }
        public void SetBpm(string bpm) { if (TryF(bpm, out float f)) app.Clock.SetManualBpm(f); }

        // ------------------------------------------------------------------ dans
        public void ReachToAudience(string bars) { int.TryParse(bars, out int b); app.TriggerReach(b <= 0 ? 2 : b); }
        public void ForceDrop(string _) => app.Music.ForceSection(MusicSection.Drop);

        static bool IsTrue(string v) => v == "1" || (v ?? "").ToLowerInvariant() == "true" || (v ?? "").ToLowerInvariant() == "on";
        static bool TryF(string s, out float f) => float.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out f);
    }
}
