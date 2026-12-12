using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Detectare BPM live din microfon (melodia care se aude în cameră, de ex. de pe un telefon).
    ///  • Desktop / Editor: clasa Microphone din Unity (citită fără redare, deci fără feedback).
    ///  • Web (build WebGL în aplicație): Microphone din Unity nu e disponibil, așa că sunetul e capturat în
    ///    JavaScript (Plugins/WebGL/RaveAvatarBridge.jslib) și primit aici ca benzi pe hop-uri de 512 eșantioane.
    /// În ambele cazuri: anvelopă de onset → tempo + fază la fiecare secundă pe ultimele windowSeconds,
    /// plus benzile trimise la MusicAnalyzer (drop / breakdown / build).
    /// </summary>
    public class LiveBeatDetector : MonoBehaviour
    {
        public BeatClock clock;
        public MusicAnalyzer music;
        [Tooltip("Gol = microfonul implicit (doar desktop).")] public string device = "";
        public int sampleRate = 44100;
        public float windowSeconds = 8f;
        public float updateInterval = 1f;
        public float minConfidence = 0.08f;

        public bool IsRunning { get; private set; }
        public float LastBpm { get; private set; }
        public float LastConfidence { get; private set; }

        OnsetDetector det;
        float[] ring;
        int ringHead, ringCount;
        long framesTotal;
        double startTime;
        float timer;
        readonly List<float> recent = new List<float>();

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int RaveMic_Start();
        [DllImport("__Internal")] static extern void RaveMic_Stop();
        [DllImport("__Internal")] static extern int RaveMic_IsRunning();
        [DllImport("__Internal")] static extern int RaveMic_SampleRate();
        [DllImport("__Internal")] static extern int RaveMic_Read(float[] buffer, int maxHops);
        readonly float[] webBuf = new float[3 * 512];
        bool webPending;
#else
        AudioClip micClip;
        int readPos;
        float[] chunk = new float[0];
        string Dev => string.IsNullOrEmpty(device) ? null : device;
#endif

        void ResetState(int sr)
        {
            sampleRate = sr;
            det = new OnsetDetector(sampleRate);
            ring = new float[Mathf.CeilToInt(windowSeconds * det.FrameRate)];
            ringHead = ringCount = 0; framesTotal = 0; timer = 0;
            recent.Clear();
            startTime = Time.realtimeSinceStartupAsDouble;
        }

        public bool StartMic()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            // pe web pornirea e asincronă (browserul cere permisiunea); considerăm pornit când vin primele date
            if (RaveMic_Start() == 0) { Debug.LogWarning("[RaveAvatar] Browserul nu permite microfonul (lipsă HTTPS sau getUserMedia)."); return false; }
            webPending = true;
            IsRunning = true;
            if (clock) clock.SetSource(BeatSource.Microphone);
            return true;
#else
            if (Microphone.devices.Length == 0)
            {
                Debug.LogWarning("[RaveAvatar] Niciun microfon găsit.");
                return false;
            }
            micClip = Microphone.Start(Dev, true, 10, sampleRate);
            if (micClip == null) return false;
            ResetState(micClip.frequency);
            readPos = 0;
            IsRunning = true;
            if (clock) clock.SetSource(BeatSource.Microphone);
            return true;
#endif
        }

        public void StopMic()
        {
            if (!IsRunning) return;
#if UNITY_WEBGL && !UNITY_EDITOR
            RaveMic_Stop();
            webPending = false;
#else
            Microphone.End(Dev);
#endif
            IsRunning = false;
        }

        void OnDisable() => StopMic();

        void Update()
        {
            if (!IsRunning) return;
            if (!music) music = MusicAnalyzer.Instance;

#if UNITY_WEBGL && !UNITY_EDITOR
            if (webPending)
            {
                if (RaveMic_IsRunning() == 0) return; // încă așteptăm permisiunea
                ResetState(Mathf.Max(8000, RaveMic_SampleRate()));
                webPending = false;
            }
            int hops;
            do
            {
                hops = RaveMic_Read(webBuf, webBuf.Length / 3);
                for (int h = 0; h < hops; h++)
                    det.PushHop(webBuf[h * 3], webBuf[h * 3 + 1], webBuf[h * 3 + 2], PushFrame);
            } while (hops == webBuf.Length / 3);
#else
            if (micClip == null) return;
            int pos = Microphone.GetPosition(Dev);
            if (pos < 0) return;
            int available = pos - readPos;
            if (available < 0) available += micClip.samples;
            while (available > 0)
            {
                int n = Mathf.Min(available, micClip.samples - readPos);
                int len = n * micClip.channels;
                if (chunk.Length != len) chunk = new float[len];
                micClip.GetData(chunk, readPos);
                det.Process(chunk, len, micClip.channels, PushFrame);
                readPos = (readPos + n) % micClip.samples;
                available -= n;
            }
#endif
            if (det == null) return;
            if (music) music.Feed(det.LastLow, det.LastMid, det.LastHigh);

            timer += Time.unscaledDeltaTime;
            if (timer < updateInterval || ringCount < ring.Length * 0.6f) return;
            timer = 0;

            var linear = new float[ringCount];
            int start = (ringHead - ringCount + ring.Length) % ring.Length;
            for (int i = 0; i < ringCount; i++) linear[i] = ring[(start + i) % ring.Length];
            double t0 = startTime + (framesTotal - ringCount) / (double)det.FrameRate;

            var r = TempoEstimator.Estimate(linear, ringCount, det.FrameRate, t0);
            if (!r.valid) return;
            LastConfidence = r.confidence;
            if (r.confidence < minConfidence) return;

            recent.Add(r.bpm);
            if (recent.Count > 5) recent.RemoveAt(0);
            var sorted = new List<float>(recent); sorted.Sort();
            LastBpm = sorted[sorted.Count / 2]; // median → stabil
            if (clock && clock.source == BeatSource.Microphone)
                clock.ApplyDetectedTempo(LastBpm, r.firstBeatTime);
        }

        void PushFrame(float v)
        {
            ring[ringHead] = v;
            ringHead = (ringHead + 1) % ring.Length;
            ringCount = Mathf.Min(ringCount + 1, ring.Length);
            framesTotal++;
        }
    }
}
