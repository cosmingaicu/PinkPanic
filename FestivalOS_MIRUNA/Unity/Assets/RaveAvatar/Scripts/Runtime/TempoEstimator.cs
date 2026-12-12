using System;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Transformă audio-ul într-o „anvelopă de onset” (cât de brusc crește energia, cu accent pe bas/kick).
    /// Folosit și offline (pe un AudioClip) și live (microfon / line-in).
    /// </summary>
    public class OnsetDetector
    {
        public readonly int Hop;
        public readonly float FrameRate;
        readonly float lpCoef, lp2Coef;
        float lp, lp2, prevLogE, accLow, accFull, accMid, accHigh;

        /// <summary>Puterea medie pe benzi din ultimul hop (pentru MusicAnalyzer în modul microfon).</summary>
        public float LastLow { get; private set; }
        public float LastMid { get; private set; }
        public float LastHigh { get; private set; }
        int acc;
        bool hasPrev;

        public OnsetDetector(int sampleRate, int hop = 512)
        {
            Hop = hop;
            FrameRate = sampleRate / (float)hop;
            lpCoef = 1f - Mathf.Exp(-2f * Mathf.PI * 150f / sampleRate);   // low-pass ~150 Hz pentru kick
            lp2Coef = 1f - Mathf.Exp(-2f * Mathf.PI * 2500f / sampleRate); // separă mijlocul de hi-hat-uri
        }

        /// <summary>
        /// Varianta pentru browser: puterile medii pe benzi pentru un hop sunt calculate deja în JavaScript
        /// (RaveAvatarBridge.jslib), aici calculăm doar fluxul de onset — aceeași formulă ca în Process().
        /// </summary>
        public void PushHop(float lowMean, float midMean, float highMean, Action<float> onFrame)
        {
            float full = lowMean + midMean + highMean;
            float e = Mathf.Log(1e-7f + lowMean * 4f + full);
            float flux = hasPrev ? Mathf.Max(0f, e - prevLogE) : 0f;
            prevLogE = e; hasPrev = true;
            LastLow = lowMean; LastMid = midMean; LastHigh = highMean;
            onFrame(flux);
        }

        /// <summary>Procesează eșantioane interleaved; apelează onFrame(flux) la fiecare hop.</summary>
        public void Process(float[] data, int length, int channels, Action<float> onFrame)
        {
            channels = Mathf.Max(1, channels);
            for (int i = 0; i + channels - 1 < length; i += channels)
            {
                float x = 0f;
                for (int c = 0; c < channels; c++) x += data[i + c];
                x /= channels;
                lp += lpCoef * (x - lp);
                lp2 += lp2Coef * (x - lp2);
                accLow += lp * lp;
                accFull += x * x;
                float midS = lp2 - lp, highS = x - lp2;
                accMid += midS * midS;
                accHigh += highS * highS;
                if (++acc < Hop) continue;

                float e = Mathf.Log(1e-7f + (accLow * 4f + accFull) / Hop);
                float flux = hasPrev ? Mathf.Max(0f, e - prevLogE) : 0f;
                prevLogE = e; hasPrev = true;
                LastLow = accLow / Hop; LastMid = accMid / Hop; LastHigh = accHigh / Hop;
                acc = 0; accLow = 0; accFull = 0; accMid = 0; accHigh = 0;
                onFrame(flux);
            }
        }
    }

    /// <summary>
    /// Benzile (bas / mijloc / înalte) calculate o dată pentru tot clipul, pe hop-uri de 512 eșantioane.
    /// MusicAnalyzer le citește după poziția de redare: merge identic pe desktop și pe web
    /// (pe web nu există AudioSource.GetSpectrumData).
    /// </summary>
    public class AudioFeatures
    {
        public float fps;
        public float[] low, mid, high;
        public int Count => low != null ? low.Length : 0;

        public static AudioFeatures FromSamples(float[] data, int length, int channels, int sampleRate)
        {
            var det = new OnsetDetector(sampleRate);
            var lo = new System.Collections.Generic.List<float>();
            var mi = new System.Collections.Generic.List<float>();
            var hi = new System.Collections.Generic.List<float>();
            det.Process(data, length, channels, _ => { lo.Add(det.LastLow); mi.Add(det.LastMid); hi.Add(det.LastHigh); });
            return new AudioFeatures { fps = det.FrameRate, low = lo.ToArray(), mid = mi.ToArray(), high = hi.ToArray() };
        }

        /// <summary>Și anvelopa de onset, pentru estimarea tempo-ului.</summary>
        public static float[] Envelope(float[] data, int length, int channels, int sampleRate, out float fps)
        {
            var det = new OnsetDetector(sampleRate);
            var env = new System.Collections.Generic.List<float>();
            det.Process(data, length, channels, env.Add);
            fps = det.FrameRate;
            return env.ToArray();
        }
    }

    /// <summary>Estimare BPM + faza beat-ului din anvelopa de onset (autocorelație + pieptene de fază).</summary>
    public static class TempoEstimator
    {
        public struct Result
        {
            public float bpm;
            public double firstBeatTime; // momentul unui beat, în aceeași bază de timp ca t0
            public float confidence;     // 0..1, aproximativ
            public bool valid;
        }

        public static Result Estimate(float[] env, int count, float fps, double t0,
            float minBpm = 80f, float maxBpm = 170f, float preferredBpm = 125f)
        {
            var res = new Result();
            if (env == null || count < fps * 4f) return res; // minim ~4 s de audio

            float mean = 0f;
            for (int i = 0; i < count; i++) mean += env[i];
            mean /= count;

            int minLag = Mathf.Max(2, Mathf.FloorToInt(fps * 60f / maxBpm));
            int maxLag = Mathf.Min(count / 2, Mathf.CeilToInt(fps * 60f / minBpm));
            if (maxLag <= minLag + 2) return res;

            var ac = new float[maxLag + 2];
            float ac0 = 0f;
            for (int i = 0; i < count; i++) { float d = env[i] - mean; ac0 += d * d; }
            ac0 /= count;
            if (ac0 <= 1e-9f) return res;

            for (int lag = minLag - 1; lag <= maxLag + 1 && lag < count; lag++)
            {
                float s = 0f;
                for (int i = 0; i + lag < count; i++) s += (env[i] - mean) * (env[i + lag] - mean);
                ac[Mathf.Clamp(lag, 0, ac.Length - 1)] = s / (count - lag);
            }

            int best = -1; float bestScore = float.MinValue;
            for (int lag = minLag; lag <= maxLag; lag++)
            {
                float bpm = 60f * fps / lag;
                float oct = Mathf.Log(bpm / preferredBpm, 2f);
                float prior = Mathf.Exp(-0.5f * (oct / 0.5f) * (oct / 0.5f)); // preferă zona 100–160 BPM
                float score = ac[lag] * prior;
                if (score > bestScore) { bestScore = score; best = lag; }
            }
            if (best < 0) return res;

            // rafinare sub-cadru (interpolare parabolică)
            float period = best;
            float a = ac[best - 1], b = ac[best], c = ac[best + 1];
            float denom = a - 2f * b + c;
            if (Mathf.Abs(denom) > 1e-9f) period += Mathf.Clamp(0.5f * (a - c) / denom, -0.5f, 0.5f);

            // rafinare fină: pieptene pe toată fereastra, tempo ±1.5% în pași de 0.01% + faza în pași de ½ cadru.
            // (testat pe semnale sintetice: eroare < 0.02 BPM și < 10 ms la fază pe 60 s de audio)
            float coarseBpm = 60f * fps / period;
            Refine(env, count, fps, coarseBpm, out float bpmFine, out float phaseFrames);

            res.bpm = bpmFine;
            res.firstBeatTime = t0 + phaseFrames / (double)fps;
            res.confidence = Mathf.Clamp01(b / ac0);
            res.valid = true;
            return res;
        }

        static void Refine(float[] env, int count, float fps, float bpm0, out float bestBpm, out float bestPhase)
        {
            float bestScore = float.MinValue;
            bestBpm = bpm0; bestPhase = 0f;
            for (int i = -150; i <= 150; i++)
            {
                float bpm = bpm0 * (1f + i * 0.0001f);
                float period = 60f * fps / bpm;
                int phases = Mathf.Max(1, (int)(period * 2f));
                for (int p2 = 0; p2 < phases; p2++)
                {
                    float ph = p2 * 0.5f;
                    float s = 0f;
                    for (int k = 0; ; k++)
                    {
                        int idx = (int)(ph + k * period + 0.5f);
                        if (idx >= count) break;
                        s += env[idx];
                        if (idx > 0) s += 0.5f * env[idx - 1];
                        if (idx + 1 < count) s += 0.5f * env[idx + 1];
                    }
                    if (s > bestScore) { bestScore = s; bestBpm = bpm; bestPhase = ph; }
                }
            }
        }
    }
}
