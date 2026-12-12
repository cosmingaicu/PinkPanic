using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Păr (și barbă) din sute de șuvițe 3D, generate procedural pe capul robotului.
    /// În hologramă fiecare șuviță are rim light → arată ca fibre luminoase; shaderele mai trimit și un
    /// „puls” de lumină de la rădăcină spre vârf (UV.y), pe beat.
    ///
    /// Spațiul capului: origine = centrul capului, +Y sus, +Z fața, 1 unitate = jumătate din înălțimea capului,
    /// r = semi-axele capului (măsurate automat). Rădăcinile sunt pe elipsoid, linia părului ocolește fruntea și fața.
    /// Fiecare stil e o „rețetă” de traiectorii: pieptănat pe scalp, căzut cu gravitația, adunat în coc/coadă, buclat etc.
    /// </summary>
    public static class HairStrandBuilder
    {
        static Vector3 S(Vector3 d, Vector3 r) => Vector3.Scale(d, r);
        static Vector3 N(Vector3 d, Vector3 r) => new Vector3(d.x / r.x, d.y / r.y, d.z / r.z).normalized;

        static float F(System.Random rng) => (float)rng.NextDouble();

        /// <summary>Linia părului: coboară la ceafă, urcă pe frunte.</summary>
        static bool InHairline(Vector3 d)
        {
            float hl = Mathf.Lerp(-0.45f, 0.42f, Mathf.Clamp01((d.z + 0.2f) / 0.9f));
            return d.y > hl;
        }

        /// <summary>
        /// Stilul firelor: 1/1 = sute de fire subțiri (look holografic „fibre”);
        /// valorile implicite dau șuvițe mai groase și mai puține, netede, ca la personajele din jocuri.
        /// </summary>
        public static float Thickness = 2.1f;
        public static float Density = 0.42f;
        static int C(int n) => Mathf.Max(6, Mathf.RoundToInt(n * Density));

        static List<Vector3> Roots(int count, System.Random rng, Func<Vector3, bool> mask)
        {
            var list = new List<Vector3>();
            int m = count * 3;
            for (int i = 0; i < m && list.Count < count; i++)
            {
                float y = 1f - 2f * (i + 0.5f) / m;
                float rad = Mathf.Sqrt(Mathf.Max(0f, 1f - y * y));
                float a = i * 2.39996f + F(rng) * 0.3f;
                var d = new Vector3(rad * Mathf.Sin(a), y, rad * Mathf.Cos(a));
                if (mask(d)) list.Add(d);
            }
            return list;
        }

        /// <summary>Mers pe scalp în direcția g (pieptănat), cu ridicare treptată de pe cap.</summary>
        static Vector3 Walk(List<Vector3> pts, Vector3 d, Vector3 r, Vector3 g, float arc, int segs, float lift0, float lift1)
        {
            for (int k = 0; k <= segs; k++)
            {
                float t = (float)k / segs;
                pts.Add(S(d, r) * (1f + Mathf.Lerp(lift0, lift1, t)));
                if (k == segs) break;
                Vector3 tdir = g - d * Vector3.Dot(g, d);
                if (tdir.sqrMagnitude < 1e-6f) tdir = Vector3.back;
                d = (d + tdir.normalized * (arc / segs)).normalized;
            }
            return d;
        }

        /// <summary>Niciun punct nu intră în cap.</summary>
        static void PushOut(List<Vector3> pts, Vector3 r, float min = 1.03f)
        {
            for (int i = 0; i < pts.Count; i++)
            {
                var q = new Vector3(pts[i].x / r.x, pts[i].y / r.y, pts[i].z / r.z);
                float m = q.magnitude;
                if (m < min && m > 1e-4f) pts[i] = S(q / m * min, r);
            }
        }

        /// <summary>Bucle: răsucire în jurul firului.</summary>
        static void Coil(List<Vector3> pts, float amp, float turns, float phase)
        {
            var orig = new List<Vector3>(pts);
            for (int i = 1; i < pts.Count; i++)
            {
                Vector3 tan = (i < pts.Count - 1 ? orig[i + 1] - orig[i - 1] : orig[i] - orig[i - 1]).normalized;
                Vector3 p1 = Vector3.Cross(tan, Mathf.Abs(tan.y) < 0.9f ? Vector3.up : Vector3.right).normalized;
                Vector3 p2 = Vector3.Cross(tan, p1);
                float t = (float)i / (pts.Count - 1);
                float a = phase + t * turns * Mathf.PI * 2f;
                pts[i] = orig[i] + (p1 * Mathf.Cos(a) + p2 * Mathf.Sin(a)) * amp * Mathf.Min(1f, t * 3f);
            }
        }

        // ================================================================== PĂR
        public static Mesh BuildHair(HairStyle style, Vector3 r, bool underHat)
        {
            if (style == HairStyle.Bald) return null;
            var mb = new MeshBuilder();
            var rng = new System.Random(1000 + (int)style * 17 + (underHat ? 7 : 0));

            // sub o pălărie, stilurile „înalte” devin păr scurt care iese pe la ceafă și laterale
            if (underHat && (style == HairStyle.Afro || style == HairStyle.Spiky || style == HairStyle.Mohawk || style == HairStyle.Bun))
                style = HairStyle.Short;
            Func<Vector3, bool> mask = underHat ? (Func<Vector3, bool>)(d => InHairline(d) && d.y < 0.3f) : InHairline;

            // scalp: un strat fin sub fire, ca părul să nu pară rar
            if (style != HairStyle.Afro && !underHat)
                mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.03f, -0.02f), new Vector3(-18, 0, 0), r * 1.02f), 10, 24, 0, 0.52f * Mathf.PI);

            var pts = new List<Vector3>(24);
            switch (style)
            {
                case HairStyle.Buzz:
                    foreach (var d in Roots(C(900), rng, mask))
                    {
                        pts.Clear();
                        Walk(pts, d, r, new Vector3(0, -0.4f, -1f), 0.06f, 2, 0.015f, 0.035f);
                        mb.AddStrand(pts, (0.022f) * Thickness, (0.012f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Short:
                    foreach (var d in Roots(C(460), rng, mask))
                    {
                        pts.Clear();
                        var g = new Vector3((F(rng) - 0.5f) * 0.4f, -0.45f, -1f);
                        Walk(pts, d, r, g, 0.32f + F(rng) * 0.12f, 6, 0.03f, 0.1f);
                        PushOut(pts, r);
                        mb.AddStrand(pts, (0.036f) * Thickness, (0.012f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Curly:
                    foreach (var d in Roots(C(400), rng, mask))
                    {
                        pts.Clear();
                        Walk(pts, d, r, new Vector3((F(rng) - 0.5f) * 0.8f, -0.4f, -1f), 0.25f + F(rng) * 0.1f, 10, 0.06f, 0.22f);
                        Coil(pts, 0.07f, 2.2f + F(rng), F(rng) * 6.28f);
                        PushOut(pts, r);
                        mb.AddStrand(pts, (0.032f) * Thickness, (0.02f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Long:
                    foreach (var d0 in Roots(C(540), rng, mask))
                    {
                        pts.Clear();
                        // 1) pieptănat spre spate pe scalp până sub nivelul urechilor
                        var d = d0;
                        var g = new Vector3((F(rng) - 0.5f) * 0.3f, -0.5f, -1f);
                        for (int k = 0; k < 10; k++)
                        {
                            pts.Add(S(d, r) * (1.04f + 0.01f * k));
                            if (S(d, r).y < -0.15f && k > 1) break;
                            Vector3 tdir = g - d * Vector3.Dot(g, d);
                            d = (d + (tdir.sqrMagnitude < 1e-6f ? Vector3.down : tdir.normalized) * 0.16f).normalized;
                        }
                        // 2) cade cu gravitația până la umeri
                        var p = pts[pts.Count - 1];
                        float len = 1.8f + F(rng) * 0.5f;
                        for (int k = 1; k <= 8; k++)
                        {
                            var h = new Vector3(p.x, 0, p.z).normalized;
                            p += (Vector3.down * 0.95f + h * 0.16f) * (len / 8f);
                            p.x += Mathf.Sin(k * 0.9f + d0.x * 9f) * 0.015f;
                            pts.Add(p);
                        }
                        PushOut(pts, r, 1.05f);
                        mb.AddStrand(pts, (0.04f) * Thickness, (0.014f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Ponytail:
                {
                    var tie = new Vector3(0, 0.15f, -r.z * 1.12f);
                    foreach (var d0 in Roots(C(440), rng, mask))
                    {
                        pts.Clear();
                        var d = d0;
                        for (int k = 0; k < 14; k++)
                        {
                            var sp = S(d, r) * 1.04f;
                            pts.Add(sp);
                            if ((sp - tie).magnitude < 0.18f) break;
                            Vector3 g = (tie - sp).normalized;
                            Vector3 tdir = g - d * Vector3.Dot(g, d);
                            if (tdir.sqrMagnitude < 1e-6f) break;
                            d = (d + tdir.normalized * 0.16f).normalized;
                        }
                        var jitter = new Vector3(F(rng) - 0.5f, F(rng) - 0.5f, F(rng) - 0.5f) * 0.08f;
                        var p = tie + jitter;
                        pts.Add(p);
                        float len = 1.3f + F(rng) * 0.4f;
                        for (int k = 1; k <= 8; k++)
                        {
                            float t = k / 8f;
                            p += (Vector3.down * 0.85f + Vector3.back * (0.45f - 0.4f * t)) * (len / 8f) + jitter * 0.25f * t;
                            pts.Add(p);
                        }
                        PushOut(pts, r);
                        mb.AddStrand(pts, (0.036f) * Thickness, (0.012f) * Thickness, 6);
                    }
                    mb.AddTorus(MeshBuilder.TRS(tie, Quaternion.FromToRotation(Vector3.up, new Vector3(0, -0.5f, -1f).normalized), Vector3.one), 0.12f, 0.035f, 16, 5);
                    break;
                }

                case HairStyle.Bun:
                {
                    var tie = new Vector3(0, 0.78f, -r.z * 0.72f);
                    foreach (var d0 in Roots(C(420), rng, mask))
                    {
                        pts.Clear();
                        var d = d0;
                        for (int k = 0; k < 14; k++)
                        {
                            var sp = S(d, r) * 1.04f;
                            pts.Add(sp);
                            if ((sp - tie).magnitude < 0.22f) break;
                            Vector3 g = (tie - sp).normalized;
                            Vector3 tdir = g - d * Vector3.Dot(g, d);
                            if (tdir.sqrMagnitude < 1e-6f) break;
                            d = (d + tdir.normalized * 0.16f).normalized;
                        }
                        pts.Add(tie);
                        PushOut(pts, r);
                        mb.AddStrand(pts, (0.034f) * Thickness, (0.02f) * Thickness, 6);
                    }
                    // cocul: șuvițe înfășurate pe o sferă
                    var center = tie + tie.normalized * 0.22f;
                    for (int j = 0; j < 70; j++)
                    {
                        pts.Clear();
                        var axis = new Vector3(F(rng) - 0.5f, F(rng) - 0.5f, F(rng) - 0.5f).normalized;
                        var u = Vector3.Cross(axis, Vector3.up).normalized;
                        if (u.sqrMagnitude < 1e-4f) u = Vector3.right;
                        var v = Vector3.Cross(axis, u);
                        float rad = 0.26f + F(rng) * 0.1f, a0 = F(rng) * 6.28f;
                        for (int k = 0; k <= 12; k++)
                        {
                            float a = a0 + k / 12f * Mathf.PI * 1.6f;
                            pts.Add(center + (u * Mathf.Cos(a) + v * Mathf.Sin(a)) * rad);
                        }
                        mb.AddStrand(pts, (0.05f) * Thickness, (0.03f) * Thickness, 6);
                    }
                    break;
                }

                case HairStyle.Afro:
                    foreach (var d in Roots(C(950), rng, InHairline))
                    {
                        pts.Clear();
                        var n = N(d, r);
                        var dir = (n + Vector3.up * 0.25f).normalized;
                        float len = 0.55f + F(rng) * 0.2f;
                        if (d.z > 0.4f && d.y < 0.6f) len *= 0.55f; // fața rămâne liberă
                        var root = S(d, r);
                        for (int k = 0; k <= 7; k++) pts.Add(root + dir * len * k / 7f);
                        Coil(pts, 0.05f, 3f, F(rng) * 6.28f);
                        mb.AddStrand(pts, (0.042f) * Thickness, (0.03f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Mohawk:
                    foreach (var d in Roots(C(900), rng, x => InHairline(x) && Mathf.Abs(x.x) < 0.17f && x.y > 0.05f))
                    {
                        pts.Clear();
                        var dir = (N(d, r) * 0.65f + Vector3.up * 0.55f + Vector3.back * 0.25f).normalized;
                        float len = Mathf.Lerp(0.7f, 0.35f, Mathf.Clamp01(-d.z));
                        var root = S(d, r);
                        for (int k = 0; k <= 6; k++)
                        {
                            float t = k / 6f;
                            pts.Add(root + dir * len * t + Vector3.back * 0.08f * t * t);
                        }
                        mb.AddStrand(pts, (0.035f) * Thickness, (0.006f) * Thickness, 6);
                    }
                    // laterale rase
                    foreach (var d in Roots(C(500), rng, x => InHairline(x) && Mathf.Abs(x.x) >= 0.17f))
                    {
                        pts.Clear();
                        Walk(pts, d, r, new Vector3(0, -0.4f, -1f), 0.05f, 2, 0.015f, 0.03f);
                        mb.AddStrand(pts, (0.02f) * Thickness, (0.012f) * Thickness, 6);
                    }
                    break;

                case HairStyle.Spiky:
                {
                    var centers = Roots(C(26), rng, x => InHairline(x) && x.y > 0.1f);
                    foreach (var d in Roots(C(520), rng, mask))
                    {
                        Vector3 c = centers.Count > 0 ? centers[0] : Vector3.up;
                        float best = -2f;
                        foreach (var cc in centers) { float dot = Vector3.Dot(cc, d); if (dot > best) { best = dot; c = cc; } }
                        float h = Mathf.Abs(Mathf.Sin(c.x * 12.9f + c.z * 78.2f));
                        var tip = S(c, r) + (N(c, r) * 0.8f + Vector3.up * 0.35f + Vector3.back * 0.25f).normalized * (0.45f + 0.2f * h);
                        pts.Clear();
                        var root = S(d, r) * 1.02f;
                        var n = N(d, r);
                        for (int k = 0; k <= 7; k++)
                        {
                            float t = k / 7f;
                            pts.Add(Vector3.Lerp(root, tip, Mathf.Pow(t, 1.4f)) + n * 0.05f * Mathf.Sin(Mathf.PI * t));
                        }
                        PushOut(pts, r);
                        mb.AddStrand(pts, (0.036f) * Thickness, (0.006f) * Thickness, 6);
                    }
                    break;
                }
            }
            return mb.VertexCount > 0 ? mb.ToMesh("HairStrands_" + style) : null;
        }

        // ================================================================== BARBĂ / MUSTAȚĂ
        public static Mesh BuildFacialHair(FacialHair type, Vector3 r)
        {
            if (type == FacialHair.None) return null;
            var mb = new MeshBuilder();
            var rng = new System.Random(77 + (int)type);
            var pts = new List<Vector3>(8);

            bool Mouth(Vector3 d) => Mathf.Abs(d.x) < 0.24f && d.y > -0.52f && d.y < -0.34f && d.z > 0.75f;
            bool BeardArea(Vector3 d) => d.z > 0.05f && d.y < -0.22f && d.y > -0.98f && !Mouth(d);
            bool MustacheArea(Vector3 d) => Mathf.Abs(d.x) < 0.32f && d.y > -0.38f && d.y < -0.25f && d.z > 0.6f;
            bool GoateeArea(Vector3 d) => Mathf.Abs(d.x) < 0.22f && d.y < -0.55f && d.z > 0.35f;

            void Grow(Func<Vector3, bool> area, int count, float len, float sideways, float r0, float r1)
            {
                foreach (var d in Roots(C(count), rng, area))
                {
                    pts.Clear();
                    var n = N(d, r);
                    var dir = (n * 0.5f + Vector3.down * 0.85f + Vector3.right * Mathf.Sign(d.x) * sideways).normalized;
                    var root = S(d, r) * 1.02f;
                    float l = len * (0.8f + 0.4f * F(rng));
                    for (int k = 0; k <= 4; k++) pts.Add(root + dir * l * k / 4f);
                    PushOut(pts, r, 1.025f);
                    mb.AddStrand(pts, (r0) * Thickness, (r1) * Thickness, 6);
                }
            }

            switch (type)
            {
                case FacialHair.Stubble: Grow(BeardArea, 1400, 0.035f, 0f, 0.016f, 0.01f); break;
                case FacialHair.Mustache: Grow(MustacheArea, 3000, 0.11f, 0.45f, 0.026f, 0.01f); break;
                case FacialHair.Goatee:
                    Grow(MustacheArea, 2500, 0.1f, 0.4f, 0.024f, 0.01f);
                    Grow(GoateeArea, 2500, 0.24f, 0f, 0.03f, 0.012f);
                    break;
                case FacialHair.Beard:
                    Grow(BeardArea, 1300, 0.22f, 0.1f, 0.032f, 0.012f);
                    Grow(MustacheArea, 2500, 0.1f, 0.4f, 0.024f, 0.01f);
                    break;
            }
            return mb.VertexCount > 0 ? mb.ToMesh("FacialHair_" + type) : null;
        }
    }
}
