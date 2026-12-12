using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    public enum HoloLook { EditorPreview, Stage }

    /// <summary>
    /// Controlează parametrii shader-ului holografic pe toate materialele caracterului:
    /// culoare glow, intensitate, opacitate, rim, circuite, scanlines, plus pulsația pe beat și glitch.
    /// Toți parametrii sunt în Inspector și se pot regla live în Play Mode.
    /// </summary>
    [RequireComponent(typeof(CharacterBuilder))]
    public class HologramEffect : MonoBehaviour
    {
        public BeatClock clock;

        [Header("Culoare")]
        [Tooltip("Ia culoarea de glow din profilul avatarului.")]
        public bool glowFromProfile = true;
        [ColorUsage(false, true)] public Color glowColor = new Color(0.25f, 0.95f, 1f);

        [Header("Look")]
        [Range(0f, 10f)] public float glowIntensity = 2.8f;
        [Range(0f, 1f)] public float opacity = 0.22f;
        [Range(0f, 5f)] public float rimIntensity = 1.8f;
        [Range(0.5f, 8f)] public float rimPower = 2.4f;
        [Range(0f, 3f)] public float circuitIntensity = 1.0f;
        [Range(0f, 1f)] public float scanIntensity = 0.3f;
        [Range(0f, 1f)] public float flicker = 0.06f;

        [Header("Beat")]
        public bool pulseOnBeat = true;
        [Range(0f, 3f)] public float pulseStrength = 1.2f;
        [Tooltip("Cât de repede se stinge pulsația (1/secunde).")]
        public float pulseDecay = 7f;
        [Tooltip("Glitch scurt la fiecare a N-a măsură (0 = oprit).")]
        public int glitchEveryNBars = 8;

        [Header("Statuie: plăcile sparte cresc cu muzica")]
        [Range(0f, 1f)] public float crackBase = 0.08f;
        [Range(0f, 1f)] public float crackEnergy = 0.15f;
        [Tooltip("Cât se mai sparge la DROP (revine treptat în ~8 s).")]
        [Range(0f, 1f)] public float crackDropBoost = 0.3f;

        float pulse, glitch, glitchDecay = 6f, swapFade = 1f, dropKick;
        MusicAnalyzer music;
        bool musicSubscribed;
        CharacterBuilder builder;
        bool subscribed;

        static readonly int IdGlowColor = Shader.PropertyToID("_GlowColor");
        static readonly int IdGlowIntensity = Shader.PropertyToID("_GlowIntensity");
        static readonly int IdOpacity = Shader.PropertyToID("_Opacity");
        static readonly int IdRim = Shader.PropertyToID("_RimIntensity");
        static readonly int IdRimPower = Shader.PropertyToID("_RimPower");
        static readonly int IdCircuit = Shader.PropertyToID("_CircuitIntensity");
        static readonly int IdScan = Shader.PropertyToID("_ScanIntensity");
        static readonly int IdFlicker = Shader.PropertyToID("_Flicker");
        static readonly int IdPulse = Shader.PropertyToID("_Pulse");
        static readonly int IdPulseStrength = Shader.PropertyToID("_PulseStrength");
        static readonly int IdGlitch = Shader.PropertyToID("_Glitch");
        static readonly int IdFade = Shader.PropertyToID("_Fade");
        static readonly int IdCrack = Shader.PropertyToID("_CrackAmount");

        public float Pulse => pulse;

        void Awake()
        {
            builder = GetComponent<CharacterBuilder>();
            builder.OnApplied += p => { if (glowFromProfile) glowColor = p.ResolvedGlow; };
        }

        void OnEnable() => TrySubscribe();

        void OnDisable()
        {
            if (subscribed && clock) { clock.OnBeat -= HandleBeat; clock.OnBar -= HandleBar; }
            subscribed = false;
            if (musicSubscribed && music) music.OnDrop -= HandleDrop;
            musicSubscribed = false;
        }

        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBeat += HandleBeat;
            clock.OnBar += HandleBar;
            subscribed = true;
        }

        void HandleDrop() => dropKick = 1f;

        void HandleBeat(int beat)
        {
            if (!pulseOnBeat) return;
            bool downbeat = BeatClock.Mod(beat, clock.beatsPerBar) == 0;
            pulse = Mathf.Max(pulse, downbeat ? 1f : 0.6f);
        }

        void HandleBar(int bar)
        {
            if (glitchEveryNBars > 0 && bar > 0 && bar % glitchEveryNBars == 0) GlitchBurst(0.7f, 0.25f);
        }

        public void GlitchBurst(float amount, float seconds)
        {
            glitch = Mathf.Max(glitch, amount);
            glitchDecay = amount / Mathf.Max(0.05f, seconds);
        }

        /// <summary>Anulează un fade de swap rămas la jumătate (dacă s-a pornit alt swap peste el).</summary>
        public void ResetFade() => swapFade = 1f;

        public void SetLook(HoloLook look)
        {
            switch (look)
            {
                case HoloLook.EditorPreview:
                    glowIntensity = 1.3f; opacity = 0.85f; rimIntensity = 1.2f; circuitIntensity = 0.35f;
                    scanIntensity = 0.08f; flicker = 0.0f; pulseStrength = 0.5f; glitchEveryNBars = 0;
                    break;
                case HoloLook.Stage:
                    glowIntensity = 2.8f; opacity = 0.22f; rimIntensity = 1.8f; circuitIntensity = 1.0f;
                    scanIntensity = 0.3f; flicker = 0.06f; pulseStrength = 1.2f; glitchEveryNBars = 8;
                    break;
            }
        }

        /// <summary>
        /// Swap de caracter cu tranziție holografică, aliniat pe beat:
        /// glitch + fade-out pe jumătate de beat → aplică noul profil → fade-in.
        /// </summary>
        public IEnumerator SwapRoutine(Action apply)
        {
            if (clock)
            {
                int start = clock.CurrentBeat;
                while (clock.CurrentBeat == start) yield return null; // așteaptă beat-ul următor
            }
            float half = clock ? clock.SecondsPerBeat * 0.5f : 0.25f;
            GlitchBurst(1f, half * 2f);
            for (float t = 0; t < half; t += Time.deltaTime) { swapFade = 1f - t / half; yield return null; }
            swapFade = 0f;
            apply?.Invoke();
            pulse = 1f;
            for (float t = 0; t < half; t += Time.deltaTime) { swapFade = t / half; yield return null; }
            swapFade = 1f;
        }

        void LateUpdate()
        {
            TrySubscribe();
            if (!musicSubscribed)
            {
                if (!music) music = MusicAnalyzer.Instance;
                if (music) { music.OnDrop += HandleDrop; musicSubscribed = true; }
            }
            dropKick = Mathf.Max(0f, dropKick - Time.deltaTime / 8f);
            pulse = Mathf.Max(0f, pulse - pulse * pulseDecay * Time.deltaTime - 0.01f * Time.deltaTime);
            glitch = Mathf.Max(0f, glitch - glitchDecay * Time.deltaTime);
            Push();
        }

        void Push()
        {
            if (builder == null || builder.AllMaterials == null) return;
            var col = glowColor;
            float energy = music ? music.Energy : 0.5f;
            float crack = Mathf.Clamp01(crackBase + crackEnergy * energy + crackDropBoost * dropKick);
            foreach (var m in builder.AllMaterials)
            {
                if (!m) continue;
                m.SetColor(IdGlowColor, col);
                m.SetFloat(IdGlowIntensity, glowIntensity);
                m.SetFloat(IdOpacity, opacity);
                m.SetFloat(IdFade, swapFade);
                m.SetFloat(IdRim, rimIntensity);
                m.SetFloat(IdRimPower, rimPower);
                if (m.name.EndsWith("_Face_Holo")) m.SetFloat(IdCircuit, 0f);
                else m.SetFloat(IdCircuit, circuitIntensity);
                m.SetFloat(IdScan, scanIntensity);
                m.SetFloat(IdFlicker, flicker);
                m.SetFloat(IdPulse, pulse);
                m.SetFloat(IdPulseStrength, pulseStrength);
                m.SetFloat(IdGlitch, glitch);
                if (m.name.Contains("_Body_")) m.SetFloat(IdCrack, crack);
                else if (m.name.Contains("_Hood_")) m.SetFloat(IdCrack, crack * 0.7f);
            }
        }
    }
}
