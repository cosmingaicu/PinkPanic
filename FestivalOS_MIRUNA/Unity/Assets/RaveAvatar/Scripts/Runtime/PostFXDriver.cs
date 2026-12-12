using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace RaveAvatar
{
    /// <summary>
    /// Post-processing URP creat din cod: Bloom (glow-ul real al hologramei), tonemapping ACES,
    /// vignetă, aberație cromatică care pulsează pe beat.
    /// </summary>
    public class PostFXDriver : MonoBehaviour
    {
        public BeatClock clock;
        Bloom bloom;
        ChromaticAberration chroma;
        float pulse;
        bool subscribed;

        public static PostFXDriver Create(Camera cam, Transform parent)
        {
            var camData = cam.GetUniversalAdditionalCameraData();
            camData.renderPostProcessing = true;
            cam.allowHDR = true;

            var go = new GameObject("PostFX");
            go.transform.SetParent(parent, false);
            var vol = go.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.priority = 10;
            var profile = ScriptableObject.CreateInstance<VolumeProfile>();
            vol.profile = profile;

            var drv = go.AddComponent<PostFXDriver>();
            drv.bloom = profile.Add<Bloom>(true);
            drv.bloom.threshold.Override(1.0f);   // doar conturul și inelele strălucesc, nu tot corpul
            drv.bloom.intensity.Override(0.9f);
            drv.bloom.scatter.Override(0.75f);

            var tone = profile.Add<Tonemapping>(true);
            tone.mode.Override(TonemappingMode.ACES);

            var vig = profile.Add<Vignette>(true);
            vig.intensity.Override(0.32f);
            vig.smoothness.Override(0.5f);

            drv.chroma = profile.Add<ChromaticAberration>(true);
            drv.chroma.intensity.Override(0.08f);

            var ca = profile.Add<ColorAdjustments>(true);
            ca.contrast.Override(12f);
            ca.saturation.Override(12f);
            return drv;
        }

        void Update()
        {
            if (!subscribed)
            {
                if (!clock) clock = BeatClock.Instance;
                if (clock) { clock.OnBeat += b => pulse = BeatClock.Mod(b, clock.beatsPerBar) == 0 ? 1f : 0.5f; subscribed = true; }
            }
            pulse = Mathf.MoveTowards(pulse, 0f, Time.deltaTime * 5f);
            if (chroma) chroma.intensity.value = 0.08f + 0.35f * pulse;
            if (bloom) bloom.intensity.value = 0.9f + 0.5f * pulse;
        }
    }
}
