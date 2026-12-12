using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Publicul: siluete simple (capsule) care sar pe beat și ridică mâinile.
    /// Când umanoidul întinde mâinile spre public (hype = true), aproape toți ridică mâinile.
    /// </summary>
    public class CrowdController : MonoBehaviour
    {
        public BeatClock clock;
        public int count = 150;
        public Vector2 areaX = new Vector2(-19f, 19f);
        public Vector2 areaZ = new Vector2(12f, 27f);
        public bool hype;
        [Tooltip("Cât de tare sare publicul (setat de aplicație din energia melodiei).")]
        public float energy = 0.6f;

        class Person
        {
            public Transform root, armL, armR;
            public float baseY, energy, phase, armsUpChance, armsUp, height;
        }

        readonly List<Person> people = new List<Person>();
        System.Random rng = new System.Random(3);

        float R(float a, float b) => a + (float)rng.NextDouble() * (b - a);

        public void Build()
        {
            var mat = RaveMaterials.UnlitMat(new Color(0.012f, 0.012f, 0.018f));
            var phoneMat = RaveMaterials.AdditiveMat(new Color(0.8f, 0.9f, 1f), 2f);
            for (int i = 0; i < count; i++)
            {
                var root = new GameObject("Raver" + i).transform;
                root.SetParent(transform, false);
                float x = 0, z = 0;
                for (int tries = 0; tries < 20; tries++)
                {
                    x = R(areaX.x, areaX.y); z = R(areaZ.x, areaZ.y);
                    if (!NearCamera(x, z)) break; // nu punem oameni lipiți de obiectivul camerei
                }
                float h = R(0.9f, 1.1f);
                root.localPosition = new Vector3(x, 0, z);
                root.localRotation = Quaternion.Euler(0, 180f + R(-20f, 20f), 0);
                root.localScale = Vector3.one * h;

                RaveMaterials.Primitive(PrimitiveType.Capsule, "Body", root, new Vector3(0, 0.95f, 0), new Vector3(0.45f, 0.62f, 0.32f), mat);
                RaveMaterials.Primitive(PrimitiveType.Sphere, "Head", root, new Vector3(0, 1.72f, 0), Vector3.one * 0.26f, mat);
                var armL = MakeArm(root, -1, mat);
                var armR = MakeArm(root, 1, mat);
                if (rng.NextDouble() < 0.12)
                    RaveMaterials.Primitive(PrimitiveType.Quad, "Phone", armR, new Vector3(0, -0.66f, 0.02f), new Vector3(0.07f, 0.13f, 1f), phoneMat)
                        .transform.localRotation = Quaternion.Euler(0, 180, 0);

                people.Add(new Person
                {
                    root = root, armL = armL, armR = armR, baseY = 0f, height = h,
                    energy = R(0.4f, 1f), phase = R(-0.08f, 0.08f), armsUpChance = R(0f, 1f)
                });
            }
        }

        static bool NearCamera(float x, float z) =>
            new Vector2(x - 0f, z - 30f).sqrMagnitude < 2.5f * 2.5f ||
            new Vector2(x + 6f, z - 20f).sqrMagnitude < 2.5f * 2.5f ||
            (Mathf.Abs(x) < 1.5f && z > 24f);

        Transform MakeArm(Transform root, int side, Material mat)
        {
            var pivot = new GameObject(side < 0 ? "ArmL" : "ArmR").transform;
            pivot.SetParent(root, false);
            pivot.localPosition = new Vector3(side * 0.25f, 1.45f, 0);
            RaveMaterials.Primitive(PrimitiveType.Capsule, "Arm", pivot, new Vector3(0, -0.32f, 0), new Vector3(0.11f, 0.33f, 0.11f), mat);
            return pivot;
        }

        void Update()
        {
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            float bp = (float)clock.BeatPosition;
            float t = Time.time;
            foreach (var p in people)
            {
                float ph = Mathf.Repeat(bp + p.phase, 1f);
                float jump = Mathf.Sin(ph * Mathf.PI);
                var pos = p.root.localPosition;
                pos.y = p.baseY + jump * jump * 0.14f * p.energy * energy;
                p.root.localPosition = pos;

                bool up = hype ? p.armsUpChance < 0.9f : p.armsUpChance < 0.22f;
                p.armsUp = Mathf.MoveTowards(p.armsUp, up ? 1f : 0f, Time.deltaTime * 3f);
                float wave = Mathf.Sin(t * 2f + p.phase * 40f) * 12f;
                float pump = jump * 15f;
                float angle = Mathf.Lerp(8f + pump, 155f + wave, p.armsUp);
                p.armL.localRotation = Quaternion.Euler(0, 0, -angle);
                p.armR.localRotation = Quaternion.Euler(0, 0, angle);
            }
        }
    }
}
