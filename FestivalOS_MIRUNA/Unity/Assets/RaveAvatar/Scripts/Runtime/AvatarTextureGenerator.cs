using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Generează din profil, în timp real (câteva ms):
    ///  1) textura feței pentru umanoidul 3D (ochi luminoși, sprâncene, gură, pistrui),
    ///  2) avatarul 2D „tip Bitmoji” afișat în editor.
    /// Totul e desenat din cod, fără imagini externe.
    /// </summary>
    public static class AvatarTextureGenerator
    {
        // ------------------------------------------------------------ canvas minimal cu antialiasing
        class Canvas2D
        {
            public readonly int W, H;
            readonly Color[] px;

            public Canvas2D(int w, int h, Color clear)
            {
                W = w; H = h; px = new Color[w * h];
                for (int i = 0; i < px.Length; i++) px[i] = clear;
            }

            void Blend(int x, int y, Color c, float cov)
            {
                if (x < 0 || y < 0 || x >= W || y >= H) return;
                float a = Mathf.Clamp01(c.a * cov);
                if (a <= 0f) return;
                int i = y * W + x;
                Color d = px[i];
                float outA = a + d.a * (1f - a);
                if (outA <= 1e-5f) return;
                Color o;
                o.r = (c.r * a + d.r * d.a * (1f - a)) / outA;
                o.g = (c.g * a + d.g * d.a * (1f - a)) / outA;
                o.b = (c.b * a + d.b * d.a * (1f - a)) / outA;
                o.a = outA;
                px[i] = o;
            }

            public void Ellipse(float cx, float cy, float rx, float ry, Color c,
                float feather = 1f, float yMin = -1e9f, float yMax = 1e9f)
            {
                int x0 = Mathf.FloorToInt(cx - rx - feather), x1 = Mathf.CeilToInt(cx + rx + feather);
                int y0 = Mathf.FloorToInt(Mathf.Max(cy - ry - feather, yMin)), y1 = Mathf.CeilToInt(Mathf.Min(cy + ry + feather, yMax));
                float k = Mathf.Min(rx, ry);
                for (int y = y0; y <= y1; y++)
                for (int x = x0; x <= x1; x++)
                {
                    float px_ = x + 0.5f, py = y + 0.5f;
                    if (py < yMin || py > yMax) continue;
                    float dx = (px_ - cx) / rx, dy = (py - cy) / ry;
                    float d = Mathf.Sqrt(dx * dx + dy * dy);
                    float edge = (1f - d) * k; // distanța aproximativă până la margine, în pixeli
                    Blend(x, y, c, Mathf.Clamp01(edge / feather + 0.5f));
                }
            }

            public void Circle(float cx, float cy, float r, Color c) => Ellipse(cx, cy, r, r, c);

            public void Ring(float cx, float cy, float r, float th, Color c)
            {
                int x0 = Mathf.FloorToInt(cx - r - th), x1 = Mathf.CeilToInt(cx + r + th);
                int y0 = Mathf.FloorToInt(cy - r - th), y1 = Mathf.CeilToInt(cy + r + th);
                for (int y = y0; y <= y1; y++)
                for (int x = x0; x <= x1; x++)
                {
                    float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(cx, cy));
                    Blend(x, y, c, Mathf.Clamp01(th * 0.5f - Mathf.Abs(d - r) + 0.5f));
                }
            }

            public void Line(float ax, float ay, float bx, float by, float th, Color c)
            {
                var a = new Vector2(ax, ay); var b = new Vector2(bx, by);
                int x0 = Mathf.FloorToInt(Mathf.Min(ax, bx) - th), x1 = Mathf.CeilToInt(Mathf.Max(ax, bx) + th);
                int y0 = Mathf.FloorToInt(Mathf.Min(ay, by) - th), y1 = Mathf.CeilToInt(Mathf.Max(ay, by) + th);
                Vector2 ab = b - a; float len2 = Mathf.Max(ab.sqrMagnitude, 1e-4f);
                for (int y = y0; y <= y1; y++)
                for (int x = x0; x <= x1; x++)
                {
                    var p = new Vector2(x + 0.5f, y + 0.5f);
                    float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / len2);
                    float d = Vector2.Distance(p, a + ab * t);
                    Blend(x, y, c, Mathf.Clamp01(th * 0.5f - d + 0.5f));
                }
            }

            public void RoundRect(float x0f, float y0f, float x1f, float y1f, float rad, Color c)
            {
                float cx = (x0f + x1f) * 0.5f, cy = (y0f + y1f) * 0.5f;
                float hx = (x1f - x0f) * 0.5f - rad, hy = (y1f - y0f) * 0.5f - rad;
                for (int y = Mathf.FloorToInt(y0f) - 1; y <= Mathf.CeilToInt(y1f) + 1; y++)
                for (int x = Mathf.FloorToInt(x0f) - 1; x <= Mathf.CeilToInt(x1f) + 1; x++)
                {
                    float qx = Mathf.Abs(x + 0.5f - cx) - hx, qy = Mathf.Abs(y + 0.5f - cy) - hy;
                    float outside = new Vector2(Mathf.Max(qx, 0), Mathf.Max(qy, 0)).magnitude + Mathf.Min(Mathf.Max(qx, qy), 0f) - rad;
                    Blend(x, y, c, Mathf.Clamp01(0.5f - outside));
                }
            }

            public void RectOutline(float x0, float y0, float x1, float y1, float th, Color c)
            {
                Line(x0, y0, x1, y0, th, c); Line(x1, y0, x1, y1, th, c);
                Line(x1, y1, x0, y1, th, c); Line(x0, y1, x0, y0, th, c);
            }

            public void Triangle(Vector2 a, Vector2 b, Vector2 c, Color col)
            {
                int x0 = Mathf.FloorToInt(Mathf.Min(a.x, Mathf.Min(b.x, c.x))), x1 = Mathf.CeilToInt(Mathf.Max(a.x, Mathf.Max(b.x, c.x)));
                int y0 = Mathf.FloorToInt(Mathf.Min(a.y, Mathf.Min(b.y, c.y))), y1 = Mathf.CeilToInt(Mathf.Max(a.y, Mathf.Max(b.y, c.y)));
                float area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
                if (Mathf.Abs(area) < 1e-3f) return;
                for (int y = y0; y <= y1; y++)
                for (int x = x0; x <= x1; x++)
                {
                    var p = new Vector2(x + 0.5f, y + 0.5f);
                    float w0 = ((b.x - p.x) * (c.y - p.y) - (c.x - p.x) * (b.y - p.y)) / area;
                    float w1 = ((c.x - p.x) * (a.y - p.y) - (a.x - p.x) * (c.y - p.y)) / area;
                    float w2 = 1f - w0 - w1;
                    if (w0 >= 0 && w1 >= 0 && w2 >= 0) Blend(x, y, col, 1f);
                }
            }

            public void WriteTo(Texture2D tex)
            {
                tex.SetPixels(px);
                tex.Apply(false);
            }
        }

        static Texture2D EnsureTexture(ref Texture2D tex, int size, string name)
        {
            if (tex == null || tex.width != size)
            {
                tex = new Texture2D(size, size, TextureFormat.RGBA32, false)
                {
                    name = name, wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear
                };
            }
            return tex;
        }

        // ------------------------------------------------------------ 1) textura feței 3D
        public static Texture2D GenerateFaceTexture(AvatarProfile p, Texture2D reuse = null, int size = 256)
        {
            var tex = EnsureTexture(ref reuse, size, "FaceTex");
            var cv = new Canvas2D(size, size, new Color(0, 0, 0, 0));
            float S = size;
            Color glow = p.ResolvedGlow;

            // voal discret de ton de piele, cu margini moi
            var wash = p.skinTone; wash.a = 0.35f;
            cv.Ellipse(S * 0.5f, S * 0.52f, S * 0.46f, S * 0.5f, wash, S * 0.12f);

            Vector2 eyeL = AvatarPartFactory.FaceUV(AvatarPartFactory.EyeY, -0.42f) * S;
            Vector2 eyeR = AvatarPartFactory.FaceUV(AvatarPartFactory.EyeY, 0.42f) * S;
            Vector2 mouth = AvatarPartFactory.FaceUV(-0.45f, 0f) * S;
            Vector2 nose = AvatarPartFactory.FaceUV(-0.12f, 0f) * S;

            foreach (var e in new[] { eyeL, eyeR })
            {
                var halo = glow; halo.a = 0.55f;
                cv.Ellipse(e.x, e.y, S * 0.085f, S * 0.07f, halo, S * 0.04f);
                cv.Ellipse(e.x, e.y, S * 0.05f, S * 0.038f, new Color(0.95f, 1f, 1f, 1f), 1.5f);
                var iris = p.eyeColor; iris.a = 1f;
                cv.Circle(e.x, e.y - S * 0.003f, S * 0.03f, iris);                                   // irisul în culoarea aleasă
                cv.Circle(e.x, e.y - S * 0.003f, S * 0.013f, new Color(0.04f, 0.04f, 0.07f, 1f));      // pupila
                cv.Circle(e.x + S * 0.01f, e.y + S * 0.01f, S * 0.006f, Color.white);                 // reflexia
                // sprânceana, în culoarea părului
                var brow = p.hairStyle == HairStyle.Bald ? Color.Lerp(p.skinTone, Color.black, 0.5f) : p.hairColor;
                cv.Line(e.x - S * 0.055f, e.y + S * 0.085f, e.x + S * 0.055f, e.y + S * 0.095f, S * 0.022f, brow);
            }

            cv.Line(nose.x, nose.y + S * 0.08f, nose.x + S * 0.012f, nose.y, S * 0.012f, Color.Lerp(p.skinTone, Color.black, 0.35f));

            // zâmbet
            var lip = new Color(0.85f, 0.25f, 0.35f, 1f);
            Vector2 prev = Vector2.zero;
            for (int i = 0; i <= 12; i++)
            {
                float a = Mathf.Lerp(200f, 340f, i / 12f) * Mathf.Deg2Rad;
                var pt = new Vector2(mouth.x + Mathf.Cos(a) * S * 0.09f, mouth.y + S * 0.05f + Mathf.Sin(a) * S * 0.07f);
                if (i > 0) cv.Line(prev.x, prev.y, pt.x, pt.y, S * 0.016f, lip);
                prev = pt;
            }

            if (p.freckles)
            {
                var rng = new System.Random(p.Seed);
                var frk = new Color(0.78f, 0.45f, 0.25f, 0.95f);
                for (int i = 0; i < 26; i++)
                {
                    float u = Mathf.Lerp(0.22f, 0.78f, (float)rng.NextDouble());
                    if (Mathf.Abs(u - 0.5f) < 0.06f && rng.NextDouble() < 0.7) continue; // puțini pe nas
                    float v = Mathf.Lerp(nose.y / S - 0.07f, nose.y / S + 0.06f, (float)rng.NextDouble());
                    cv.Circle(u * S, v * S, S * (0.008f + 0.007f * (float)rng.NextDouble()), frk);
                }
            }

            cv.WriteTo(tex);
            return tex;
        }

        // ------------------------------------------------------------ 1b) fața „de joc”, proiectată direct pe cap
        /// <summary>
        /// Fața pentru look-ul de joc: textură transparentă în spațiul frontal al capului
        /// (u = 0.5 − x/2·rx, v = 0.5 + y/2, în unități de cap), proiectată pe capul robotului.
        /// Pielea vine din corp; aici sunt doar trăsăturile: ochi (forma + culoarea irisului), sprâncene,
        /// nas, gură (după expresie), obraji, pistrui, gene.
        /// </summary>
        public static Texture2D GenerateGameFace(AvatarProfile p, Texture2D reuse = null, int size = 512)
        {
            var tex = EnsureTexture(ref reuse, size, "GameFace");
            tex.wrapMode = TextureWrapMode.Clamp;
            var cv = new Canvas2D(size, size, new Color(0, 0, 0, 0));
            float S = size;
            Color skin = p.skinTone;
            Color ink = new Color(0.11f, 0.07f, 0.13f, 1f);
            Color browC = p.hairStyle == HairStyle.Bald ? Color.Lerp(skin, Color.black, 0.55f)
                        : Color.Lerp(p.hairColor, Color.black, 0.3f);
            browC.a = 1f;

            // obraji rumeni
            if (p.blush)
                foreach (float sx in new[] { -1f, 1f })
                    cv.Ellipse(S * (0.5f + sx * 0.27f), S * 0.36f, S * 0.08f, S * 0.042f, new Color(1f, 0.35f, 0.42f, 0.24f), S * 0.04f);

            float eyeV = 0.54f;
            foreach (float sx in new[] { -1f, 1f })
            {
                float ex = S * (0.5f + sx * 0.2f), ey = S * eyeV;
                float rx = S * 0.078f, ry = p.eyeShape == EyeShape.Sharp ? S * 0.042f : S * 0.054f;
                if (p.eyeShape == EyeShape.Calm)
                {
                    // ochi închiși, relaxați: un arc
                    Arc(cv, ex, ey + S * 0.01f, rx, S * 0.03f, 200f, 340f, S * 0.016f, ink);
                }
                else
                {
                    cv.Ellipse(ex, ey, rx, ry, Color.white, 1.5f);                                   // albul ochiului
                    float ir = Mathf.Min(S * 0.046f, ry * 0.95f);
                    float y0 = ey - ry * 0.97f, y1 = ey + ry * 0.97f;
                    Color iris = p.eyeColor; iris.a = 1f;
                    cv.Ellipse(ex, ey, ir, ir, Color.Lerp(iris, Color.black, 0.35f), 1.2f, y0, y1);  // marginea irisului
                    cv.Ellipse(ex, ey, ir * 0.84f, ir * 0.84f, iris, 1.2f, y0, y1);
                    cv.Ellipse(ex - ir * 0.15f, ey + ir * 0.2f, ir * 0.45f, ir * 0.45f, Color.Lerp(iris, Color.white, 0.35f), ir * 0.3f, y0, y1);
                    cv.Ellipse(ex, ey, ir * 0.42f, ir * 0.42f, new Color(0.05f, 0.03f, 0.07f, 1f), 1.2f, y0, y1);  // pupila
                    cv.Circle(ex + ir * 0.35f, ey + ir * 0.35f, ir * 0.24f, Color.white);                // reflexia
                    cv.Ellipse(ex, ey + ry * 0.75f, rx, ry * 0.35f, new Color(0f, 0f, 0f, 0.16f), ry * 0.2f, y0, y1); // umbra pleoapei
                    // pleoapa de sus (linia groasă) + cea de jos, fină
                    Arc(cv, ex, ey, rx * 1.03f, ry * 1.06f, 8f, 172f, S * (p.eyeShape == EyeShape.Sharp ? 0.017f : 0.014f), ink);
                    Arc(cv, ex, ey, rx * 0.98f, ry * 1.02f, 205f, 335f, S * 0.005f, new Color(ink.r, ink.g, ink.b, 0.35f));
                    if (p.lashes || p.eyeShape == EyeShape.Sharp)
                    {
                        // codiță de tuș spre exterior
                        float ox = ex + sx * rx * 1.02f, oy = ey + ry * 0.15f;
                        cv.Line(ox, oy, ox + sx * S * 0.03f, oy + S * 0.022f, S * 0.012f, ink);
                    }
                    if (p.lashes)
                        for (int k = 0; k < 3; k++)
                        {
                            float a = (sx > 0 ? 40f + k * 22f : 140f - k * 22f) * Mathf.Deg2Rad;
                            float lx = ex + Mathf.Cos(a) * rx, ly = ey + Mathf.Sin(a) * ry;
                            cv.Line(lx, ly, lx + Mathf.Cos(a) * S * 0.02f, ly + Mathf.Sin(a) * S * 0.022f, S * 0.007f, ink);
                        }
                }
                // sprânceana: groasă, curbată, în culoarea părului
                float lift = p.expression == Expression.Serious ? -0.012f : 0f;
                Quad(cv, new Vector2(ex - sx * S * 0.075f, ey + S * (0.1f + lift)),
                         new Vector2(ex, ey + S * (0.135f + (p.expression == Expression.Cool && sx > 0 ? 0.012f : 0f))),
                         new Vector2(ex + sx * S * 0.088f, ey + S * 0.095f), S * 0.026f, browC);
            }

            // nas: o curbă moale + o lumină pe vârf
            Color noseC = Color.Lerp(skin, Color.black, 0.32f); noseC.a = 0.9f;
            Quad(cv, new Vector2(S * 0.465f, S * 0.385f), new Vector2(S * 0.5f, S * 0.36f), new Vector2(S * 0.535f, S * 0.385f), S * 0.013f, noseC);
            cv.Ellipse(S * 0.5f, S * 0.43f, S * 0.013f, S * 0.04f, new Color(1f, 1f, 1f, 0.16f), S * 0.01f);

            // gura, după expresie
            Color lip = new Color(0.42f, 0.14f, 0.2f, 1f);
            Color lipSoft = Color.Lerp(skin, new Color(0.85f, 0.3f, 0.4f), 0.55f); lipSoft.a = 0.75f;
            switch (p.expression)
            {
                case Expression.Cool:      // zâmbet strâmb
                    Quad(cv, new Vector2(S * 0.42f, S * 0.245f), new Vector2(S * 0.52f, S * 0.225f), new Vector2(S * 0.6f, S * 0.27f), S * 0.016f, lip);
                    break;
                case Expression.Serious:   // linie dreaptă
                    Quad(cv, new Vector2(S * 0.43f, S * 0.245f), new Vector2(S * 0.5f, S * 0.24f), new Vector2(S * 0.57f, S * 0.245f), S * 0.015f, lip);
                    Quad(cv, new Vector2(S * 0.46f, S * 0.225f), new Vector2(S * 0.5f, S * 0.215f), new Vector2(S * 0.54f, S * 0.225f), S * 0.012f, lipSoft);
                    break;
                default:                   // zâmbet
                    Quad(cv, new Vector2(S * 0.41f, S * 0.265f), new Vector2(S * 0.5f, S * 0.2f), new Vector2(S * 0.59f, S * 0.265f), S * 0.017f, lip);
                    Quad(cv, new Vector2(S * 0.46f, S * 0.222f), new Vector2(S * 0.5f, S * 0.207f), new Vector2(S * 0.54f, S * 0.222f), S * 0.012f, lipSoft);
                    break;
            }

            if (p.freckles)
            {
                var rng = new System.Random(p.Seed);
                Color frk = Color.Lerp(skin, new Color(0.45f, 0.22f, 0.12f), 0.6f); frk.a = 0.9f;
                for (int i = 0; i < 34; i++)
                {
                    float u = Mathf.Lerp(0.28f, 0.72f, (float)rng.NextDouble());
                    float v = Mathf.Lerp(0.33f, 0.44f, (float)rng.NextDouble());
                    if (Mathf.Abs(u - 0.5f) < 0.05f) continue;
                    cv.Circle(u * S, v * S, S * (0.005f + 0.004f * (float)rng.NextDouble()), frk);
                }
            }

            cv.WriteTo(tex);
            return tex;
        }

        /// <summary>Arc de elipsă desenat ca linie groasă (unghiuri în grade, y în sus).</summary>
        static void Arc(Canvas2D cv, float cx, float cy, float rx, float ry, float a0, float a1, float th, Color c, int seg = 18)
        {
            Vector2 prev = Vector2.zero;
            for (int i = 0; i <= seg; i++)
            {
                float a = Mathf.Lerp(a0, a1, i / (float)seg) * Mathf.Deg2Rad;
                var pt = new Vector2(cx + Mathf.Cos(a) * rx, cy + Mathf.Sin(a) * ry);
                if (i > 0) cv.Line(prev.x, prev.y, pt.x, pt.y, th, c);
                prev = pt;
            }
        }

        /// <summary>Curbă pătratică (a → b, controlată de c) desenată ca linie groasă.</summary>
        static void Quad(Canvas2D cv, Vector2 a, Vector2 c, Vector2 b, float th, Color col, int seg = 14)
        {
            Vector2 prev = a;
            for (int i = 1; i <= seg; i++)
            {
                float t = i / (float)seg;
                var pt = (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
                cv.Line(prev.x, prev.y, pt.x, pt.y, th, col);
                prev = pt;
            }
        }

        // ------------------------------------------------------------ 2) avatarul 2D (preview Bitmoji)
        public static Texture2D GenerateAvatar2D(AvatarProfile p, Texture2D reuse = null, int size = 256)
        {
            var tex = EnsureTexture(ref reuse, size, "Avatar2D");
            float k = size / 256f; // tot desenul e gândit pe 256 px
            var cv = new Canvas2D(size, size, new Color(0, 0, 0, 0));
            Color hair = p.hairColor, skin = p.skinTone, hood = p.hoodieColor;
            Color hoodDark = Color.Lerp(hood, Color.black, 0.35f);
            Color glow = p.ResolvedGlow;

            // fundal rotund cu glow
            var bg = Color.Lerp(new Color(0.05f, 0.04f, 0.1f), glow, 0.25f);
            cv.Ellipse(128 * k, 128 * k, 124 * k, 124 * k, bg, 2f);

            // păr din spate
            if (p.hairStyle == HairStyle.Long) cv.RoundRect(58 * k, 62 * k, 198 * k, 205 * k, 40 * k, hair);
            if (p.hairStyle == HairStyle.Afro) cv.Circle(128 * k, 168 * k, 98 * k, hair);

            // corp + glugă
            cv.Ellipse(128 * k, 125 * k, 84 * k, 78 * k, hoodDark, 2f);
            cv.Ellipse(128 * k, 6 * k, 108 * k, 70 * k, hood, 2f);
            cv.RoundRect(108 * k, 62 * k, 148 * k, 96 * k, 8 * k, Color.Lerp(skin, Color.black, 0.12f));
            cv.Line(112 * k, 58 * k, 104 * k, 20 * k, 4 * k, Color.Lerp(hood, Color.white, 0.6f)); // șnururi
            cv.Line(144 * k, 58 * k, 152 * k, 20 * k, 4 * k, Color.Lerp(hood, Color.white, 0.6f));

            // cap
            cv.Ellipse(128 * k, 148 * k, 62 * k, 72 * k, skin, 1.5f);
            cv.Ellipse(66 * k, 146 * k, 9 * k, 14 * k, skin);  // urechi
            cv.Ellipse(190 * k, 146 * k, 9 * k, 14 * k, skin);

            // ochi, sprâncene, nas, gură
            foreach (float ex in new[] { 104f, 152f })
            {
                cv.Ellipse(ex * k, 150 * k, 11 * k, 13 * k, Color.white);
                cv.Circle((ex + 1) * k, 148 * k, 6.5f * k, new Color(0.12f, 0.1f, 0.12f));
                cv.Circle((ex + 3) * k, 152 * k, 2.2f * k, Color.white);
                var brow = p.hairStyle == HairStyle.Bald ? Color.Lerp(skin, Color.black, 0.5f) : hair;
                cv.Line((ex - 12) * k, 171 * k, (ex + 11) * k, 174 * k, 4.5f * k, brow);
            }
            cv.Line(128 * k, 138 * k, 131 * k, 127 * k, 3 * k, Color.Lerp(skin, Color.black, 0.3f));
            Vector2 prev = Vector2.zero;
            for (int i = 0; i <= 14; i++)
            {
                float a = Mathf.Lerp(200f, 340f, i / 14f) * Mathf.Deg2Rad;
                var pt = new Vector2((128 + Mathf.Cos(a) * 19) * k, (120 + Mathf.Sin(a) * 14) * k);
                if (i > 0) cv.Line(prev.x, prev.y, pt.x, pt.y, 3.5f * k, new Color(0.7f, 0.15f, 0.25f));
                prev = pt;
            }

            if (p.freckles)
            {
                var rng = new System.Random(p.Seed);
                var frk = new Color(0.72f, 0.42f, 0.25f);
                for (int i = 0; i < 18; i++)
                {
                    bool left = i % 2 == 0;
                    float x = (left ? 98 : 146) + (float)rng.NextDouble() * 16;
                    float y = 126 + (float)rng.NextDouble() * 12;
                    cv.Circle(x * k, y * k, (1.4f + (float)rng.NextDouble()) * k, frk);
                }
            }

            // păr din față
            switch (p.hairStyle)
            {
                case HairStyle.Short:
                    cv.Ellipse(128 * k, 178 * k, 68 * k, 48 * k, hair, 1.5f, 170 * k);
                    cv.Ellipse(104 * k, 180 * k, 40 * k, 16 * k, hair);
                    break;
                case HairStyle.Spiky:
                    cv.Ellipse(128 * k, 178 * k, 66 * k, 46 * k, hair, 1.5f, 172 * k);
                    for (int i = 0; i < 7; i++)
                    {
                        float a = Mathf.Lerp(160f, 20f, i / 6f) * Mathf.Deg2Rad;
                        var c = new Vector2(128 + Mathf.Cos(a) * 52, 186 + Mathf.Sin(a) * 34) * k;
                        var tip = new Vector2(128 + Mathf.Cos(a) * 92, 186 + Mathf.Sin(a) * 66) * k;
                        var side = new Vector2(-Mathf.Sin(a), Mathf.Cos(a)) * 16 * k;
                        cv.Triangle(c + side, c - side, tip, hair);
                    }
                    break;
                case HairStyle.Mohawk:
                    cv.RoundRect(116 * k, 180 * k, 140 * k, 232 * k, 10 * k, hair);
                    for (int i = 0; i < 4; i++)
                        cv.Triangle(new Vector2(116, 196 + i * 12) * k, new Vector2(140, 196 + i * 12) * k, new Vector2(128, 246 - i * 2) * k, hair);
                    break;
                case HairStyle.Long:
                    cv.Ellipse(128 * k, 178 * k, 70 * k, 50 * k, hair, 1.5f, 166 * k);
                    cv.RoundRect(58 * k, 90 * k, 80 * k, 190 * k, 10 * k, hair);
                    cv.RoundRect(176 * k, 90 * k, 198 * k, 190 * k, 10 * k, hair);
                    break;
                case HairStyle.Bun:
                    cv.Ellipse(128 * k, 178 * k, 66 * k, 46 * k, hair, 1.5f, 172 * k);
                    cv.Circle(128 * k, 230 * k, 22 * k, hair);
                    break;
                case HairStyle.Afro:
                    cv.Ellipse(128 * k, 188 * k, 86 * k, 56 * k, hair, 1.5f, 176 * k);
                    break;
                case HairStyle.Curly:
                    cv.Ellipse(128 * k, 178 * k, 66 * k, 46 * k, hair, 1.5f, 172 * k);
                    for (int i = 0; i < 9; i++)
                    {
                        float a = Mathf.Lerp(170f, 10f, i / 8f) * Mathf.Deg2Rad;
                        cv.Circle((128 + Mathf.Cos(a) * 62) * k, (172 + Mathf.Sin(a) * 52) * k, 15 * k, hair);
                    }
                    break;
                case HairStyle.Bald:
                    cv.Ellipse(106 * k, 196 * k, 12 * k, 6 * k, new Color(1, 1, 1, 0.35f), 3f); // luciu
                    break;
            }

            // ochelari
            var frame = new Color(0.1f, 0.1f, 0.12f);
            switch (p.glassesType)
            {
                case GlassesType.Round:
                    cv.Ring(104 * k, 150 * k, 20 * k, 4.5f * k, frame);
                    cv.Ring(152 * k, 150 * k, 20 * k, 4.5f * k, frame);
                    cv.Line(124 * k, 153 * k, 132 * k, 153 * k, 4 * k, frame);
                    break;
                case GlassesType.Square:
                    cv.RectOutline(82 * k, 136 * k, 124 * k, 166 * k, 4.5f * k, frame);
                    cv.RectOutline(132 * k, 136 * k, 174 * k, 166 * k, 4.5f * k, frame);
                    cv.Line(124 * k, 156 * k, 132 * k, 156 * k, 4 * k, frame);
                    break;
                case GlassesType.Visor:
                    var vis = glow; vis.a = 0.9f;
                    cv.RoundRect(64 * k, 137 * k, 192 * k, 165 * k, 13 * k, vis);
                    cv.Line(76 * k, 158 * k, 120 * k, 158 * k, 3 * k, new Color(1, 1, 1, 0.7f));
                    break;
                case GlassesType.Shades:
                    cv.Circle(104 * k, 150 * k, 21 * k, new Color(0.05f, 0.05f, 0.07f));
                    cv.Circle(152 * k, 150 * k, 21 * k, new Color(0.05f, 0.05f, 0.07f));
                    cv.Line(124 * k, 154 * k, 132 * k, 154 * k, 4 * k, frame);
                    cv.Line(94 * k, 160 * k, 102 * k, 146 * k, 3 * k, new Color(1, 1, 1, 0.5f));
                    cv.Line(142 * k, 160 * k, 150 * k, 146 * k, 3 * k, new Color(1, 1, 1, 0.5f));
                    break;
            }

            cv.WriteTo(tex);
            return tex;
        }
    }
}
