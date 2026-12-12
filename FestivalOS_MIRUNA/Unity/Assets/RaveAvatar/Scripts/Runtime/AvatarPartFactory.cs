using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Construiește procedural piesele personalizabile, în „spațiul capului”:
    /// originea = centrul capului, +Y sus, +Z spre față, 1 unitate = jumătate din înălțimea capului.
    /// headRadii = semi-axele capului în aceste unități (y = 1), măsurate automat de CharacterBuilder.
    ///
    /// Dacă vrei piese mai frumoase (făcute în Blender), pune prefab-uri în CharacterBuilder ▸ Hair/Glasses Overrides:
    /// ele au prioritate, iar factory-ul rămâne fallback-ul care merge mereu.
    /// </summary>
    public static class AvatarPartFactory
    {
        const float PI = Mathf.PI;

        // Repere pe față (în unități de cap). Folosite și de AvatarTextureGenerator.
        public const float EyeY = 0.12f;
        public const float FaceTheta0 = 0.36f * PI, FaceTheta1 = 0.82f * PI;
        public const float FacePhi = 0.36f * PI;

        // ---------------------------------------------------------------- PĂR
        public static Mesh BuildHair(HairStyle style, Vector3 r)
        {
            if (style == HairStyle.Bald) return null;
            var mb = new MeshBuilder();
            switch (style)
            {
                case HairStyle.Short:
                    AddCap(mb, r, 1.07f, 0.53f * PI, -20f);
                    break;

                case HairStyle.Spiky:
                    AddCap(mb, r, 1.05f, 0.50f * PI, -20f);
                    const int n = 22;
                    for (int i = 0; i < n; i++)
                    {
                        float y = 1f - (i + 0.5f) / n * 0.85f;
                        float rad = Mathf.Sqrt(1f - y * y);
                        float a = i * 2.39996f; // unghiul de aur
                        var dir = new Vector3(rad * Mathf.Sin(a), y, rad * Mathf.Cos(a));
                        if (dir.z > 0.6f && dir.y < 0.5f) continue; // nu acoperim fața
                        var p = Vector3.Scale(dir, r) * 0.95f;
                        var sweep = (dir + Vector3.up * 0.45f + Vector3.back * 0.35f).normalized;
                        float len = 0.5f + 0.25f * Mathf.Abs(Mathf.Sin(i * 12.9898f));
                        mb.AddCone(MeshBuilder.TRS(p, Quaternion.FromToRotation(Vector3.up, sweep), new Vector3(0.2f, len, 0.2f)), 8);
                    }
                    break;

                case HairStyle.Mohawk:
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.04f, -0.03f), new Vector3(-15, 0, 0),
                        new Vector3(r.x * 0.22f, 1.06f, r.z * 1.06f)), 10, 16, 0, 0.62f * PI);
                    for (int i = 0; i < 9; i++)
                    {
                        float alpha = Mathf.Lerp(-35f, 140f, i / 8f) * Mathf.Deg2Rad;
                        var dir = new Vector3(0, Mathf.Cos(alpha), -Mathf.Sin(alpha));
                        var p = Vector3.Scale(dir, r) * 0.98f;
                        float len = Mathf.Lerp(0.85f, 0.45f, i / 8f);
                        mb.AddCone(MeshBuilder.TRS(p, Quaternion.FromToRotation(Vector3.up, dir), new Vector3(0.1f, len, 0.3f)), 8);
                    }
                    break;

                case HairStyle.Long:
                    AddCap(mb, r, 1.07f, 0.55f * PI, -15f);
                    // panoul din spate, până la umeri
                    mb.AddCylinder(MeshBuilder.TRS(new Vector3(0, -1.75f, -0.06f), Vector3.zero,
                        new Vector3(r.x * 1.08f, 2.0f, r.z * 1.05f)), 18, 0.52f * PI, 1.48f * PI);
                    break;

                case HairStyle.Bun:
                    AddCap(mb, r, 1.06f, 0.52f * PI, -20f);
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.95f, -0.55f * r.z), Vector3.zero, Vector3.one * 0.42f), 8, 12);
                    break;

                case HairStyle.Curly:
                    // bucle sculptate, ca la statuile clasice (David): calotă + zeci de „cârlionți”
                    AddCap(mb, r, 1.02f, 0.52f * PI, -20f);
                    const int curls = 72;
                    for (int i = 0; i < curls; i++)
                    {
                        float y = 1f - (i + 0.5f) / curls * 1.05f;
                        float rad = Mathf.Sqrt(Mathf.Max(0f, 1f - y * y));
                        float a = i * 2.39996f;
                        var dir = new Vector3(rad * Mathf.Sin(a), y, rad * Mathf.Cos(a));
                        if (dir.z > 0.5f && dir.y < 0.42f) continue;   // fruntea și fața rămân libere
                        if (dir.y < -0.05f && dir.z > -0.3f) continue; // nu coborâm pe obraji
                        var pos = Vector3.Scale(dir, r) * 1.04f + new Vector3(0, 0.05f, -0.03f);
                        float size = 0.15f + 0.06f * Mathf.Abs(Mathf.Sin(i * 7.31f));
                        mb.AddSphere(MeshBuilder.TRS(pos, Quaternion.FromToRotation(Vector3.up, dir), new Vector3(size, size * 0.8f, size)), 5, 8);
                    }
                    break;

                case HairStyle.Afro:
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.4f, -0.3f * r.z), Vector3.zero,
                        new Vector3(r.x * 1.55f, 1.3f, r.z * 1.3f)), 14, 26, 0, 0.74f * PI);
                    break;
            }
            return mb.ToMesh("Hair_" + style);
        }

        static void AddCap(MeshBuilder mb, Vector3 r, float k, float thetaMax, float tiltDeg)
        {
            mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.05f, -0.04f), new Vector3(tiltDeg, 0, 0), r * k),
                10, 26, 0, thetaMax);
        }

        // ---------------------------------------------------------------- OCHELARI
        /// <summary>Returnează rama (frame) și lentilele (lens) ca mesh-uri separate, pentru materiale diferite.</summary>
        public static void BuildGlasses(GlassesType type, Vector3 r, out Mesh frame, out Mesh lens)
        {
            frame = null; lens = null;
            if (type == GlassesType.None) return;

            var fb = new MeshBuilder();
            var lb = new MeshBuilder();
            float zf = r.z * 1.04f;          // planul ramei, puțin în fața feței
            float lx = 0.42f * r.x;          // centrul lentilelor pe X
            float lr = 0.27f * r.x;          // raza lentilei
            const float t = 0.045f;          // grosimea ramei
            var faceRot = Quaternion.Euler(90, 0, 0); // inel în planul XY, cu fața spre +Z

            switch (type)
            {
                case GlassesType.Round:
                case GlassesType.Shades:
                    float rr = type == GlassesType.Shades ? lr * 1.12f : lr;
                    for (int s = -1; s <= 1; s += 2)
                    {
                        var c = new Vector3(s * lx, EyeY, zf);
                        fb.AddTorus(MeshBuilder.TRS(c, faceRot, Vector3.one), rr, t * 0.8f, 24, 6);
                        lb.AddCylinder(MeshBuilder.TRS(c - Vector3.forward * 0.005f, faceRot, new Vector3(rr, 0.01f, rr)), 20, -PI, PI, true);
                    }
                    AddBridgeAndTemples(fb, r, lx, rr, zf, t);
                    break;

                case GlassesType.Square:
                    float w = lr * 2.15f, h = lr * 1.55f;
                    for (int s = -1; s <= 1; s += 2)
                    {
                        var c = new Vector3(s * lx, EyeY, zf);
                        fb.AddBox(MeshBuilder.TRS(c + Vector3.up * h * 0.5f, Vector3.zero, new Vector3(w + t, t * 1.3f, t)));
                        fb.AddBox(MeshBuilder.TRS(c - Vector3.up * h * 0.5f, Vector3.zero, new Vector3(w + t, t, t)));
                        fb.AddBox(MeshBuilder.TRS(c + Vector3.right * w * 0.5f, Vector3.zero, new Vector3(t, h, t)));
                        fb.AddBox(MeshBuilder.TRS(c - Vector3.right * w * 0.5f, Vector3.zero, new Vector3(t, h, t)));
                        lb.AddBox(MeshBuilder.TRS(c, Vector3.zero, new Vector3(w, h, 0.01f)));
                    }
                    AddBridgeAndTemples(fb, r, lx, w * 0.5f, zf, t);
                    break;

                case GlassesType.Visor:
                    // banda curbă luminoasă (stil Daft Punk / Anyma)
                    var band = MeshBuilder.TRS(new Vector3(0, EyeY - 0.17f, 0), Vector3.zero, new Vector3(r.x * 1.08f, 0.34f, r.z * 1.08f));
                    lb.AddCylinder(band, 28, -0.42f * PI, 0.42f * PI);
                    for (int s = -1; s <= 1; s += 2)
                        fb.AddTorus(MeshBuilder.TRS(new Vector3(0, EyeY + s * 0.17f, 0), Vector3.zero, new Vector3(r.x * 1.08f, 1f, r.z * 1.08f)),
                            1f, 0.03f, 28, 5, -0.44f * PI, 0.44f * PI);
                    break;
            }
            frame = fb.VertexCount > 0 ? fb.ToMesh("Glasses_" + type + "_Frame") : null;
            lens = lb.VertexCount > 0 ? lb.ToMesh("Glasses_" + type + "_Lens") : null;
        }

        static void AddBridgeAndTemples(MeshBuilder fb, Vector3 r, float lx, float halfW, float zf, float t)
        {
            float inner = lx - halfW;
            fb.AddBox(MeshBuilder.TRS(new Vector3(0, EyeY + 0.03f, zf), Vector3.zero, new Vector3(inner * 2f + t, t, t)));
            for (int s = -1; s <= 1; s += 2)
            {
                float outer = lx + halfW;
                float side = r.x * 1.03f;
                fb.AddBox(MeshBuilder.TRS(new Vector3(s * (outer + side) * 0.5f, EyeY, zf), Vector3.zero,
                    new Vector3(Mathf.Max(t, side - outer + t), t, t)));
                float zBack = -0.15f;
                fb.AddBox(MeshBuilder.TRS(new Vector3(s * side, EyeY + 0.02f, (zf + zBack) * 0.5f), Vector3.zero,
                    new Vector3(t, t, zf - zBack)));
            }
        }

        // ---------------------------------------------------------------- GLUGA HANORACULUI
        public static Mesh BuildHood(Vector3 r)
        {
            var mb = new MeshBuilder();
            mb.AddTorus(MeshBuilder.TRS(new Vector3(0, -0.95f, -0.2f * r.z), new Vector3(-12, 0, 0),
                new Vector3(r.x * 1.3f, 1f, r.z * 1.15f)), 1f, 0.38f, 24, 10, 0.58f * PI, 1.42f * PI);
            return mb.ToMesh("Hood");
        }

        // ---------------------------------------------------------------- PLĂCUȚA FEȚEI
        /// <summary>Patch curb pe fața capului; primește textura generată din profil (ochi, sprâncene, pistrui).</summary>
        public static Mesh BuildFacePlate(Vector3 r)
        {
            var mb = new MeshBuilder();
            mb.AddSphere(Matrix4x4.Scale(r * 1.015f), 14, 18, FaceTheta0, FaceTheta1, -FacePhi, FacePhi);
            return mb.ToMesh("FacePlate");
        }

        /// <summary>Conversie punct pe față (unități cap) → UV în textura feței.</summary>
        public static Vector2 FaceUV(float yUnit, float xFraction)
        {
            float theta = Mathf.Acos(Mathf.Clamp(yUnit, -1f, 1f));
            float v = 1f - Mathf.InverseLerp(FaceTheta0, FaceTheta1, theta);
            float phi = Mathf.Asin(Mathf.Clamp(xFraction, -1f, 1f));
            float u = Mathf.InverseLerp(-FacePhi, FacePhi, phi);
            return new Vector2(u, v);
        }
    }
}
