using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    public enum MusicSection
    {
        Groove,     // partea normală, cu kick
        Breakdown,  // fără kick / energie mică (pad-uri, voce)
        Build,      // build-up: energia crește, fără kick
        Drop        // revine kick-ul cu energie mare după breakdown/build
    }

    /// <summary>
    /// „Urechea” aplicației: ascultă melodia în timp real și spune dansului CE se întâmplă în ea,
    /// nu doar CÂT de repede merge:
    ///  • Energy 0..1 — cât de „plină”/tare e melodia acum, relativ la ea însăși (adaptiv);
    ///  • Low / Mid / High — basul+kick-ul, mijlocul, hi-hat-urile;
    ///  • KickPresent — dacă se aude kick-ul pe beat;
    ///  • Section — Groove / Breakdown / Build / Drop, cu evenimente OnSectionChanged și OnDrop.
    /// Drop-ul e detectat chiar pe primul kick (pe downbeat), ca reacția să fie instantanee.
    /// Surse: AudioSource-ul cu melodia (spectru FFT) sau microfonul (prin Feed din LiveBeatDetector).
    /// </summary>
    [DefaultExecutionOrder(-90)]
    public class MusicAnalyzer : MonoBehaviour
    {
        public static MusicAnalyzer Instance { get; private set; }

        public BeatClock clock;
        public AudioSource source;
        [Tooltip("Limita bas/mijloc (Hz).")] public float lowMax = 150f;
        [Tooltip("Limita mijloc/înalte (Hz).")] public float midMax = 2500f;
        [Tooltip("Cât de repede se adaptează scala de energie la melodie (secunde).")]
        public float adaptSeconds = 30f;

        public float Energy { get; private set; }
        public float Low { get; private set; }
        public float Mid { get; private set; }
        public float High { get; private set; }
        public bool KickPresent { get; private set; } = true;
        public MusicSection Section { get; private set; } = MusicSection.Groove;
        public int BarsInSection { get; private set; }
        /// <summary>0..1 cât a avansat build-up-ul (după ~8 măsuri ajunge la 1).</summary>
        public float BuildProgress => Section == MusicSection.Build ? Mathf.Clamp01(BarsInSection / 8f) : 0f;

        public event Action<MusicSection, MusicSection> OnSectionChanged;
        public event Action OnDrop;

        readonly float[] spectrum = new float[1024];
        float extLow, extMid, extHigh, extTime = -10f;
        float lo, hi, dbSmooth;
        bool init;

        // statistici pe măsură
        float lowOnAcc, lowOffAcc, energyAcc; int lowOnN, lowOffN, energyN;
        float lastBarLowOff = 1e-6f, kickRef;
        int kicklessBars;
        readonly List<float> barEnergy = new List<float>();
        // detecția timpurie a drop-ului, pe primul beat din măsură
        float beatLowAcc; int beatLowN; int lastCheckedBeat = int.MinValue;
        bool subscribed;

        void Awake() => Instance = this;

        /// <summary>Puteri pe benzi, din altă sursă (microfon). Unitățile nu contează: scala e adaptivă.</summary>
        public void Feed(float low, float mid, float high)
        {
            extLow = low; extMid = mid; extHigh = high; extTime = Time.unscaledTime;
        }

        /// <summary>Resetează scala adaptivă (la schimbarea sursei audio).</summary>
        public void ResetAdaptation()
        {
            init = false; barEnergy.Clear(); kicklessBars = 0; kickRef = 0;
            SetSection(MusicSection.Groove);
        }

        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBar += HandleBar;
            subscribed = true;
            if (!source) source = clock.musicSource;
        }

        void OnDisable()
        {
            if (subscribed && clock) clock.OnBar -= HandleBar;
            subscribed = false;
        }

        void Update()
        {
            TrySubscribe();
            if (!clock) return;
            float dt = Mathf.Max(Time.unscaledDeltaTime, 1e-4f);

            // 1) puterea pe benzi
            float low, mid, high;
            var feats = clock.CurrentFeatures;
            if (clock.source == BeatSource.AudioClip && source && source.isPlaying && source.clip && feats != null && feats.Count > 0)
            {
                // benzi precalculate, citite după poziția de redare (merge și pe web)
                int idx = Mathf.Clamp((int)(source.timeSamples / (float)source.clip.frequency * feats.fps), 0, feats.Count - 1);
                low = feats.low[idx]; mid = feats.mid[idx]; high = feats.high[idx];
            }
#if !UNITY_WEBGL || UNITY_EDITOR
            else if (clock.source == BeatSource.AudioClip && source && source.isPlaying)
            {
                source.GetSpectrumData(spectrum, 0, FFTWindow.BlackmanHarris);
                float binHz = AudioSettings.outputSampleRate * 0.5f / spectrum.Length;
                low = mid = high = 0f;
                for (int i = 1; i < spectrum.Length; i++)
                {
                    float p = spectrum[i] * spectrum[i];
                    float f = i * binHz;
                    if (f < lowMax) low += p; else if (f < midMax) mid += p; else high += p;
                }
            }
#endif
            else if (Time.unscaledTime - extTime < 0.5f) { low = extLow; mid = extMid; high = extHigh; }
            else { low = mid = high = 0f; }

            // 2) energie adaptivă în dB (0 = cel mai liniștit, 1 = cel mai tare din ultimele ~30 s)
            float db = 10f * Mathf.Log10(low + mid + high + 1e-10f);
            if (!init) { lo = db - 3f; hi = db + 3f; dbSmooth = db; init = true; }
            dbSmooth = Mathf.Lerp(dbSmooth, db, 1f - Mathf.Exp(-dt / 0.25f));
            hi = Mathf.Max(dbSmooth, hi - (hi - dbSmooth) * dt / adaptSeconds);
            lo = Mathf.Min(dbSmooth, lo + (dbSmooth - lo) * dt / adaptSeconds);
            float range = Mathf.Max(hi - lo, 8f);
            Energy = Mathf.Lerp(Energy, Mathf.Clamp01((dbSmooth - lo) / range), 1f - Mathf.Exp(-dt / 0.3f));

            float total = low + mid + high + 1e-10f;
            Low = Mathf.Lerp(Low, low / total, 0.2f);
            Mid = Mathf.Lerp(Mid, mid / total, 0.2f);
            High = Mathf.Lerp(High, high / total, 0.2f);

            // 3) basul pe beat vs. între beat-uri → e prezent kick-ul?
            float ph = clock.BeatPhase;
            if (ph < 0.12f) { lowOnAcc += low; lowOnN++; beatLowAcc += low; beatLowN++; }
            else if (ph > 0.35f && ph < 0.65f) { lowOffAcc += low; lowOffN++; }
            energyAcc += Energy; energyN++;

            // 4) drop instant: primul kick puternic pe downbeat după breakdown/build
            int beat = clock.CurrentBeat;
            if (ph >= 0.12f && beat != lastCheckedBeat)
            {
                lastCheckedBeat = beat;
                float beatLow = beatLowN > 0 ? beatLowAcc / beatLowN : 0f;
                beatLowAcc = 0; beatLowN = 0;
                bool calmBefore = Section == MusicSection.Breakdown || Section == MusicSection.Build;
                if (calmBefore && clock.BeatInBar == 0 && BarsInSection >= 2)
                {
                    bool strong = kickRef <= 0f || beatLow > kickRef * 0.5f;
                    if (strong && beatLow > lastBarLowOff * 3f) SetSection(MusicSection.Drop);
                }
            }
        }

        void HandleBar(int bar)
        {
            float onAvg = lowOnN > 0 ? lowOnAcc / lowOnN : 0f;
            float offAvg = lowOffN > 0 ? lowOffAcc / lowOffN : 0f;
            float e = energyN > 0 ? energyAcc / energyN : Energy;
            lowOnAcc = lowOffAcc = energyAcc = 0; lowOnN = lowOffN = energyN = 0;
            if (offAvg > 0f) lastBarLowOff = offAvg;

            bool kick = onAvg > offAvg * 1.8f && (kickRef <= 0f || onAvg > kickRef * 0.3f);
            KickPresent = kick;
            if (kick) kickRef = kickRef <= 0f ? onAvg : Mathf.Lerp(kickRef, onAvg, 0.2f);
            kicklessBars = kick ? 0 : kicklessBars + 1;

            barEnergy.Add(e);
            if (barEnergy.Count > 32) barEnergy.RemoveAt(0);
            float e4 = barEnergy.Count >= 5 ? barEnergy[barEnergy.Count - 5] : e; // acum 4 măsuri

            BarsInSection++;
            switch (Section)
            {
                case MusicSection.Groove:
                    if (kicklessBars >= 2 || (e < 0.25f && BarsInSection >= 4)) SetSection(MusicSection.Breakdown);
                    break;
                case MusicSection.Breakdown:
                    if (kick && e > 0.5f) SetSection(MusicSection.Drop);
                    else if (!kick && BarsInSection >= 2 && e - e4 > 0.12f) SetSection(MusicSection.Build);
                    break;
                case MusicSection.Build:
                    if (kick) SetSection(MusicSection.Drop);
                    else if (BarsInSection >= 16) SetSection(MusicSection.Breakdown);
                    break;
                case MusicSection.Drop:
                    if (kicklessBars >= 2) SetSection(MusicSection.Breakdown);
                    else if (BarsInSection >= 16) SetSection(MusicSection.Groove);
                    break;
            }
        }

        void SetSection(MusicSection s)
        {
            if (s == Section) return;
            var old = Section;
            Section = s;
            BarsInSection = 0;
            OnSectionChanged?.Invoke(old, s);
            if (s == MusicSection.Drop) OnDrop?.Invoke();
        }

        /// <summary>Pentru testare / demo: forțează o secțiune (tastele D, B din aplicație).</summary>
        public void ForceSection(MusicSection s) => SetSection(s);
    }
}
