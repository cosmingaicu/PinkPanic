using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Generează din cod o piesă techno scurtă, CU STRUCTURĂ de rave, ca să poți testa reacția dansului
    /// fără să ai o melodie:
    ///   măsurile  1–8  GROOVE    (kick, clap, hi-hat, bas)
    ///   măsurile  9–12 BREAKDOWN (fără kick: pad, hi-hat încet)
    ///   măsurile 13–16 BUILD     (rafală de snare care accelerează + zgomot care urcă)
    ///   măsurile 17–24 DROP      (kick, bas mai tare, hi-hat pe 16-imi)
    /// Apoi se reia (loop). Sunet 100% original, fără probleme de drepturi.
    /// </summary>
    public static class DemoBeatSynth
    {
        const int GrooveEnd = 8, BreakdownEnd = 12, BuildEnd = 16, DropEnd = 24;

        public static AudioClip Create(float bpm = 126f, int sampleRate = 44100) => Create(bpm, out _, sampleRate);

        /// <summary>Ca mai sus, dar întoarce și eșantioanele (pentru analiza benzilor fără GetData).</summary>
        public static AudioClip Create(float bpm, out float[] samples, int sampleRate = 44100)
        {
            float beat = 60f / bpm;
            int bars = DropEnd;
            int len = Mathf.RoundToInt(beat * 4 * bars * sampleRate);
            var d = new float[len];
            var rng = new System.Random(7);

            for (int b = 0; b < bars * 4; b++)
            {
                int bar = b / 4;
                bool groove = bar < GrooveEnd, breakdown = bar >= GrooveEnd && bar < BreakdownEnd;
                bool build = bar >= BreakdownEnd && bar < BuildEnd, drop = bar >= BuildEnd;
                int start = Mathf.RoundToInt(b * beat * sampleRate);
                int hatPos = start + Mathf.RoundToInt(beat * 0.5f * sampleRate);

                if (groove || drop) Kick(d, start, sampleRate, drop ? 1f : 0.9f);
                if ((groove || drop) && (b % 4 == 1 || b % 4 == 3)) Noise(d, start, 0.15f, 22f, 0.25f, sampleRate, rng);

                // hi-hat
                if (drop)
                    for (int s16 = 0; s16 < 4; s16++)
                        Hat(d, start + Mathf.RoundToInt(beat * 0.25f * s16 * sampleRate), s16 == 2 ? 0.2f : 0.1f, sampleRate, rng);
                else if (groove) Hat(d, hatPos, 0.18f, sampleRate, rng);
                else if (breakdown) Hat(d, hatPos, 0.06f, sampleRate, rng);

                // bas pe contratimp
                if (groove || drop) Bass(d, hatPos, beat * 0.45f, drop ? 0.3f : 0.22f, sampleRate);

                // build: rafală de snare care accelerează (4 → 8 → 16 → 32 pe măsură)
                if (build)
                {
                    int buildBar = bar - BreakdownEnd;
                    int hitsPerBeat = 1 << buildBar;
                    for (int h = 0; h < hitsPerBeat; h++)
                    {
                        float amp = 0.08f + 0.22f * ((buildBar * 4 + (b % 4)) / 16f);
                        Noise(d, start + Mathf.RoundToInt(beat * h / hitsPerBeat * sampleRate), 0.06f, 35f, amp, sampleRate, rng);
                    }
                }
            }

            // pad în breakdown + riser în build
            int bdStart = Mathf.RoundToInt(GrooveEnd * 4 * beat * sampleRate);
            int bdEnd = Mathf.RoundToInt(BreakdownEnd * 4 * beat * sampleRate);
            int buEnd = Mathf.RoundToInt(BuildEnd * 4 * beat * sampleRate);
            float[] chord = { 220f, 261.63f, 329.63f, 440f };
            for (int i = bdStart; i < buEnd && i < len; i++)
            {
                float t = (i - bdStart) / (float)sampleRate;
                float pad = 0f;
                foreach (float f in chord) pad += Mathf.Sin(2f * Mathf.PI * f * t) * 0.06f;
                float padEnv = Mathf.Clamp01(t / 2f) * (i < bdEnd ? 1f : Mathf.Clamp01(1f - (i - bdEnd) / (float)(buEnd - bdEnd)));
                d[i] += pad * padEnv;
                if (i >= bdEnd)
                {
                    float p = (i - bdEnd) / (float)(buEnd - bdEnd);
                    d[i] += (float)(rng.NextDouble() * 2 - 1) * 0.12f * p * p;
                }
            }

            for (int i = 0; i < len; i++) d[i] = (float)System.Math.Tanh(d[i] * 1.2f) * 0.8f;
            var clip = AudioClip.Create($"DemoTrack_{bpm:0}", len, 1, sampleRate, false);
            clip.SetData(d, 0);
            samples = d;
            return clip;
        }

        static void Kick(float[] d, int start, int sr, float amp)
        {
            double phase = 0;
            for (int i = 0; i < (int)(0.35f * sr) && start + i < d.Length; i++)
            {
                float t = i / (float)sr;
                float f = 48f + 110f * Mathf.Exp(-t * 32f);
                phase += 2 * Mathf.PI * f / sr;
                d[start + i] += (float)System.Math.Sin(phase) * Mathf.Exp(-t * 7f) * 0.95f * amp;
            }
        }

        static void Hat(float[] d, int start, float amp, int sr, System.Random rng)
        {
            float prev = 0;
            for (int i = 0; i < (int)(0.05f * sr) && start + i < d.Length; i++)
            {
                float n = (float)(rng.NextDouble() * 2 - 1);
                d[start + i] += (n - prev) * Mathf.Exp(-i / (float)sr * 70f) * amp;
                prev = n;
            }
        }

        static void Noise(float[] d, int start, float dur, float decay, float amp, int sr, System.Random rng)
        {
            for (int i = 0; i < (int)(dur * sr) && start + i < d.Length; i++)
            {
                float t = i / (float)sr;
                d[start + i] += (float)(rng.NextDouble() * 2 - 1) * Mathf.Exp(-t * decay) * amp;
            }
        }

        static void Bass(float[] d, int start, float dur, float amp, int sr)
        {
            double ph = 0;
            for (int i = 0; i < (int)(dur * sr) && start + i < d.Length; i++)
            {
                float t = i / (float)sr;
                ph += 2 * Mathf.PI * 55f / sr;
                float saw = (float)(ph / Mathf.PI % 2.0) - 1f;
                d[start + i] += saw * Mathf.Exp(-t * 9f) * amp;
            }
        }
    }
}
