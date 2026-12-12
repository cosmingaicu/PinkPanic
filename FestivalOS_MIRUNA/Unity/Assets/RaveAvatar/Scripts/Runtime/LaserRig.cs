using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>Lasere (LineRenderer aditiv) care se mișcă pe beat; tiparul se schimbă la fiecare 4 măsuri.</summary>
    public class LaserRig : MonoBehaviour
    {
        public BeatClock clock;
        public float beamLength = 80f;
        public float width = 0.07f;
        [Tooltip("Setat de aplicație când umanoidul întinde mâinile: toate laserele converg spre public.")]
        public bool hype;

        class Beam { public Transform pivot; public LineRenderer lr; public bool top; }
        readonly List<Beam> beams = new List<Beam>();
        int pattern;
        float strobe;
        Color colA, colB;
        bool subscribed;

        public void Build(Color glow)
        {
            SetColors(glow);
            var mat = RaveMaterials.AdditiveMat(Color.white, 2.5f, null, 1f);
            for (int i = 0; i < 8; i++)
                AddBeam(new Vector3(Mathf.Lerp(-24f, 24f, i / 7f), 29.8f, -4.8f), true, mat);
            foreach (float x in new[] { -16f, -10f, 10f, 16f })
                AddBeam(new Vector3(x, RaveStageBuilder.StageHeight + 0.1f, 9.8f), false, mat);
        }

        public void SetColors(Color glow)
        {
            colA = glow;
            Color.RGBToHSV(glow, out float h, out float s, out float v);
            colB = Color.HSVToRGB(Mathf.Repeat(h + 0.45f, 1f), Mathf.Max(0.6f, s), 1f);
        }

        void AddBeam(Vector3 pos, bool top, Material mat)
        {
            var pivot = new GameObject(top ? "LaserTop" : "LaserFloor").transform;
            pivot.SetParent(transform, false);
            pivot.localPosition = pos;
            var lr = pivot.gameObject.AddComponent<LineRenderer>();
            lr.useWorldSpace = false;
            lr.positionCount = 2;
            lr.SetPosition(0, Vector3.zero);
            lr.SetPosition(1, Vector3.forward * beamLength);
            lr.widthMultiplier = width;
            lr.sharedMaterial = mat;
            lr.textureMode = LineTextureMode.Stretch;
            lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            lr.receiveShadows = false;
            beams.Add(new Beam { pivot = pivot, lr = lr, top = top });
        }

        void OnEnable() => TrySubscribe();
        void OnDisable()
        {
            if (subscribed && clock) { clock.OnBeat -= HandleBeat; clock.OnBar -= HandleBar; }
            subscribed = false;
        }

        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBeat += HandleBeat; clock.OnBar += HandleBar; subscribed = true;
        }

        void HandleBeat(int b) => strobe = 1f;
        void HandleBar(int bar) { if (bar % 4 == 0) pattern = (pattern + 1) % 4; }

        void Update()
        {
            TrySubscribe();
            if (!clock) return;
            float bp = (float)clock.BeatPosition;
            strobe = Mathf.Max(0f, strobe - Time.deltaTime * 8f);
            int n = beams.Count;

            for (int i = 0; i < n; i++)
            {
                var b = beams[i];
                float u = n > 1 ? i / (float)(n - 1) * 2f - 1f : 0f;
                float yaw, pitch;
                bool visible = true;
                int p = hype ? -1 : pattern;
                switch (p)
                {
                    case -1: // convergență spre public
                        yaw = -b.pivot.localPosition.x * 0.9f;
                        pitch = b.top ? 21f : -4f;
                        break;
                    case 0: // evantai care respiră
                        yaw = u * 40f + Mathf.Sin(bp * Mathf.PI / 4f) * 15f;
                        pitch = b.top ? 18f : -8f;
                        break;
                    case 1: // baleiaj sincron
                        yaw = Mathf.Sin(bp * Mathf.PI / 2f + u * 0.6f) * 45f;
                        pitch = b.top ? 12f + 8f * Mathf.Sin(bp * Mathf.PI / 4f) : -15f;
                        break;
                    case 2: // în cruce
                        yaw = (i % 2 == 0 ? 1f : -1f) * Mathf.Sin(bp * Mathf.PI / 2f) * 50f;
                        pitch = b.top ? 15f : -12f;
                        break;
                    default: // stroboscop pe beat
                        yaw = u * 60f;
                        pitch = b.top ? -10f + 25f * Mathf.PingPong(bp / 4f, 1f) : -30f;
                        visible = strobe > 0.5f;
                        break;
                }
                b.pivot.localRotation = Quaternion.Euler(pitch, yaw, 0f);
                b.lr.enabled = visible;

                bool useA = ((i + Mathf.FloorToInt(bp / 4f)) % 2) == 0;
                Color c = hype ? Color.Lerp(colA, Color.white, 0.5f) : (useA ? colA : colB);
                float k = 0.7f + 0.6f * strobe;
                b.lr.startColor = new Color(c.r * k, c.g * k, c.b * k, 1f);
                b.lr.endColor = new Color(c.r * k, c.g * k, c.b * k, 0.05f);
            }
        }
    }
}
