using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>Ecranul LED, benzile LED și spoturile pulsează pe beat, în culoarea caracterului.</summary>
    public class StageLightsDriver : MonoBehaviour
    {
        public BeatClock clock;
        public Material screenMaterial;
        public Material[] stripMaterials;
        public float spotIntensity = 4f;

        readonly List<Light> spots = new List<Light>();
        readonly List<float> stripBase = new List<float>();
        float pulse;
        bool subscribed;

        public void BuildLights(Color glow)
        {
            var ambient = new GameObject("Moon");
            ambient.transform.SetParent(transform, false);
            ambient.transform.rotation = Quaternion.Euler(50, -30, 0);
            var dl = ambient.AddComponent<Light>();
            dl.type = LightType.Directional; dl.intensity = 0.15f; dl.color = new Color(0.4f, 0.45f, 0.8f);
            dl.shadows = LightShadows.None;

            Vector3[] pos = { new Vector3(-12, 30, 6), new Vector3(12, 30, 6), new Vector3(-5, 30, 14), new Vector3(5, 30, 14) };
            for (int i = 0; i < pos.Length; i++)
            {
                var go = new GameObject("Spot" + i);
                go.transform.SetParent(transform, false);
                go.transform.localPosition = pos[i];
                go.transform.LookAt(new Vector3(pos[i].x * 0.3f, 0, pos[i].z + 6));
                var l = go.AddComponent<Light>();
                l.type = LightType.Spot; l.range = 60f; l.spotAngle = 35f; l.intensity = spotIntensity;
                l.shadows = LightShadows.None;
                spots.Add(l);
            }
            if (stripMaterials != null)
                foreach (var m in stripMaterials) stripBase.Add(m ? m.GetFloat("_Intensity") : 1f);
            SetColor(glow);
        }

        public void SetColor(Color glow)
        {
            Color.RGBToHSV(glow, out float h, out float s, out float v);
            Color alt = Color.HSVToRGB(Mathf.Repeat(h + 0.45f, 1f), Mathf.Max(0.6f, s), 1f);
            for (int i = 0; i < spots.Count; i++) spots[i].color = i % 2 == 0 ? glow : alt;
            if (screenMaterial)
            {
                screenMaterial.SetColor("_ColorA", glow);
                screenMaterial.SetColor("_ColorB", alt);
            }
            if (stripMaterials != null)
                foreach (var m in stripMaterials) if (m) m.SetColor("_TintColor", glow);
        }

        void OnEnable() => TrySubscribe();
        void OnDisable() { if (subscribed && clock) clock.OnBeat -= HandleBeat; subscribed = false; }
        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBeat += HandleBeat; subscribed = true;
        }
        void HandleBeat(int b) => pulse = BeatClock.Mod(b, clock.beatsPerBar) == 0 ? 1f : 0.7f;

        void Update()
        {
            TrySubscribe();
            pulse = Mathf.Max(0f, pulse - Time.deltaTime * 5f);
            if (screenMaterial)
            {
                screenMaterial.SetFloat("_Pulse", pulse);
                if (clock) screenMaterial.SetFloat("_BeatPhase", (float)(clock.BeatPosition % 64.0));
            }
            for (int i = 0; i < spots.Count; i++)
                spots[i].intensity = spotIntensity * (0.25f + 0.75f * pulse) * (i % 2 == (clock ? clock.BeatInBar % 2 : 0) ? 1f : 0.5f);
            if (stripMaterials != null)
                for (int i = 0; i < stripMaterials.Length && i < stripBase.Count; i++)
                    if (stripMaterials[i]) stripMaterials[i].SetFloat("_Intensity", stripBase[i] * (0.4f + pulse));
        }
    }
}
