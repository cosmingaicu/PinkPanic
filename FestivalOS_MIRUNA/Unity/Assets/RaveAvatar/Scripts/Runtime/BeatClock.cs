using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    public enum BeatSource
    {
        AudioClip,   // melodia pusă de noi: BPM + fază detectate instant la pornire (analiză offline)
        Microphone,  // melodia din sală / line-in: detectare live (≈6–8 s până se „prinde”)
        Manual       // BPM introdus de mână sau tap tempo
    }

    /// <summary>
    /// Ceasul de beat al aplicației. Toți ceilalți (dans, hologramă, lasere, public, cameră) ascultă de el.
    /// Emite OnBeat(index) și OnBar(index) și expune poziția continuă în beat-uri.
    /// </summary>
    [DefaultExecutionOrder(-100)]
    public class BeatClock : MonoBehaviour
    {
        public static BeatClock Instance { get; private set; }

        public AudioSource musicSource;
        public BeatSource source = BeatSource.AudioClip;
        [Range(60f, 200f)] public float bpm = 126f;
        public int beatsPerBar = 4;
        [Tooltip("Corecție de latență (secunde). Pozitiv = vizualurile vin mai târziu.")]
        public float latencyOffset = 0.0f;
        public float analysisSeconds = 60f;

        public event Action<int> OnBeat;
        public event Action<int> OnBar;
        public event Action<float> OnTempoChanged;

        public double BeatPosition { get; private set; }
        public float BeatPhase => (float)(BeatPosition - Math.Floor(BeatPosition));
        public int CurrentBeat { get; private set; }
        public int BeatInBar => Mod(CurrentBeat, beatsPerBar);
        public float BarPhase => (BeatInBar + BeatPhase) / beatsPerBar;
        public float SecondsPerBeat => 60f / Mathf.Max(1f, bpm);
        public string LastDetectionInfo { get; private set; } = "";
        /// <summary>Benzile audio ale clipului curent (null dacă nu s-au putut calcula).</summary>
        public AudioFeatures CurrentFeatures { get; private set; }

        double anchorTime;          // momentul (în baza de timp a sursei) în care cade beat-ul 0
        int lastBeat = int.MinValue;
        double lastT;
        readonly List<double> taps = new List<double>();

        void Awake()
        {
            Instance = this;
            if (musicSource == null) musicSource = GetComponent<AudioSource>();
        }

        public static int Mod(int a, int m) => ((a % m) + m) % m;

        double Now()
        {
            if (source == BeatSource.AudioClip && musicSource != null && musicSource.clip != null && musicSource.isPlaying)
                return musicSource.timeSamples / (double)musicSource.clip.frequency - latencyOffset;
            return Time.realtimeSinceStartupAsDouble - latencyOffset;
        }

        void Update()
        {
            double t = Now();
            if (t < lastT - 0.25) lastBeat = int.MinValue; // melodia a dat loop / seek
            lastT = t;

            BeatPosition = (t - anchorTime) * bpm / 60.0;
            int b = (int)Math.Floor(BeatPosition);
            CurrentBeat = b;
            if (lastBeat == int.MinValue) { lastBeat = b - 1; }
            if (b != lastBeat)
            {
                lastBeat = b;
                OnBeat?.Invoke(b);
                if (Mod(b, beatsPerBar) == 0) OnBar?.Invoke(b / beatsPerBar);
            }
        }

        // ------------------------------------------------------------------ surse
        public void PlayClip(AudioClip clip, bool analyze = true)
        {
            if (musicSource == null) musicSource = gameObject.AddComponent<AudioSource>();
            musicSource.clip = clip;
            musicSource.loop = true;
            source = BeatSource.AudioClip;
            CurrentFeatures = null;
            if (analyze && !AnalyzeClip(clip))
                LastDetectionInfo = $"Analiza a eșuat — folosesc {bpm:0.0} BPM (setează clipul pe Decompress On Load)";
            musicSource.Play();
            lastBeat = int.MinValue;
        }

        /// <summary>
        /// Clip generat din cod (piesa demo): tempo-ul e cunoscut, iar benzile se calculează direct din eșantioane.
        /// Merge și pe web, unde AudioClip.GetData nu e disponibil pentru clipuri create din cod.
        /// </summary>
        public void PlayGenerated(AudioClip clip, float[] mono, int sampleRate, float knownBpm)
        {
            if (musicSource == null) musicSource = gameObject.AddComponent<AudioSource>();
            musicSource.clip = clip;
            musicSource.loop = true;
            source = BeatSource.AudioClip;
            bpm = knownBpm;
            anchorTime = 0.0;
            CurrentFeatures = mono != null ? AudioFeatures.FromSamples(mono, mono.Length, 1, sampleRate) : null;
            LastDetectionInfo = $"Piesa demo: {knownBpm:0.0} BPM";
            OnTempoChanged?.Invoke(bpm);
            musicSource.Play();
            lastBeat = int.MinValue;
        }

        public void StopMusic()
        {
            if (musicSource) musicSource.Stop();
        }

        public void SetSource(BeatSource s)
        {
            if (s == source) return;
            double pos = BeatPosition;
            source = s;
            // păstrăm continuitatea beat-ului la schimbarea bazei de timp
            anchorTime = Now() - pos * 60.0 / bpm;
            lastBeat = int.MinValue;
        }

        /// <summary>Analiză offline: BPM + faza, din primele analysisSeconds ale clipului.</summary>
        public bool AnalyzeClip(AudioClip clip)
        {
            if (clip == null) return false;
            if (clip.loadState != AudioDataLoadState.Loaded) clip.LoadAudioData();
            if (clip.loadState != AudioDataLoadState.Loaded) return false;
            try
            {
                int frames = Mathf.Min(clip.samples, Mathf.RoundToInt(analysisSeconds * clip.frequency));
                var data = new float[frames * clip.channels];
                if (!clip.GetData(data, 0)) return false;
                var envArr = AudioFeatures.Envelope(data, data.Length, clip.channels, clip.frequency, out float fps);
                // benzile pentru tot clipul (pentru MusicAnalyzer), nu doar primele analysisSeconds
                if (frames < clip.samples)
                {
                    var all = new float[clip.samples * clip.channels];
                    if (clip.GetData(all, 0)) CurrentFeatures = AudioFeatures.FromSamples(all, all.Length, clip.channels, clip.frequency);
                }
                else CurrentFeatures = AudioFeatures.FromSamples(data, data.Length, clip.channels, clip.frequency);
                var r = TempoEstimator.Estimate(envArr, envArr.Length, fps, 0.0);
                if (!r.valid) return false;
                bpm = r.bpm;
                anchorTime = r.firstBeatTime;
                LastDetectionInfo = $"Detectat {r.bpm:0.0} BPM (încredere {r.confidence:0.00})";
                OnTempoChanged?.Invoke(bpm);
                Debug.Log("[RaveAvatar] " + LastDetectionInfo);
                return true;
            }
            catch (Exception e)
            {
                Debug.LogWarning("[RaveAvatar] Nu pot analiza clipul: " + e.Message);
                return false;
            }
        }

        /// <summary>Apelat de detectorul live. Ajustează lin tempo-ul și faza, fără salturi vizibile.</summary>
        public void ApplyDetectedTempo(float newBpm, double beatTime, float phaseBlend = 0.35f)
        {
            double t = Now();
            double pos = (t - anchorTime) * bpm / 60.0;
            bpm = Mathf.Lerp(bpm, newBpm, 0.5f);
            anchorTime = t - pos * 60.0 / bpm; // aceeași poziție, tempo nou

            double targetPos = (t - beatTime) * bpm / 60.0;
            double err = (targetPos - Math.Floor(targetPos)) - (pos - Math.Floor(pos));
            if (err > 0.5) err -= 1.0;
            if (err < -0.5) err += 1.0;
            anchorTime -= err * phaseBlend * 60.0 / bpm;
            LastDetectionInfo = $"Live: {bpm:0.0} BPM";
            OnTempoChanged?.Invoke(bpm);
        }

        public void SetManualBpm(float value)
        {
            double t = Now();
            double pos = (t - anchorTime) * bpm / 60.0;
            bpm = Mathf.Clamp(value, 60f, 200f);
            anchorTime = t - pos * 60.0 / bpm;
            LastDetectionInfo = "Manual";
            OnTempoChanged?.Invoke(bpm);
        }

        /// <summary>Tap tempo: apasă pe beat de 4+ ori. Ultimul tap devine downbeat.</summary>
        public void Tap()
        {
            if (source != BeatSource.Manual) SetSource(BeatSource.Manual);
            double t = Now();
            if (taps.Count > 0 && t - taps[taps.Count - 1] > 2.0) taps.Clear();
            taps.Add(t);
            if (taps.Count > 8) taps.RemoveAt(0);
            if (taps.Count >= 4)
            {
                double avg = (taps[taps.Count - 1] - taps[0]) / (taps.Count - 1);
                bpm = Mathf.Clamp((float)(60.0 / avg), 60f, 200f);
                OnTempoChanged?.Invoke(bpm);
            }
            // aliniază faza: tap-ul curent = început de măsură
            int barStart = (int)Math.Round((t - anchorTime) * bpm / 60.0);
            barStart -= Mod(barStart, beatsPerBar);
            anchorTime = t - barStart * 60.0 / bpm;
            lastBeat = barStart - 1;
            LastDetectionInfo = $"Tap tempo ({taps.Count} tap-uri)";
        }
    }
}
