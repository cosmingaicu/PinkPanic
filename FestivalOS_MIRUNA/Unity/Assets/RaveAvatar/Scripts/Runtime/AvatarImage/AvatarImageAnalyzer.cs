using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// „Vederea” aplicației: înțelege imaginea avatarului (PNG-ul exportat din aplicația de avatar), fără AI extern.
    ///  1) fundalul: transparența PNG-ului sau creștere de regiune din margini (merge și pe gradient);
    ///  2) pielea și FAȚA: componenta de piele cea mai mare din partea de sus + bucățile lipite (frunte, urechi), bărbia;
    ///  3) PĂRUL (sau căciula, căștile, tot ce e pe cap): pixeli de culoarea părului / ne-piele lipiți de cap,
    ///     fără ce e în interiorul feței (ochi, ochelari) și fără contururi subțiri;
    ///  4) gâtul și umerii (bustul), ca să știm unde e hanoracul.
    /// Lucrează pe o copie de ~256 px lățime (câteva milisecunde). Coordonate în pixeli, y în sus (ca Texture2D).
    /// </summary>
    public class AvatarImageLayout
    {
        public int W, H;
        public Color[] px;
        public bool[] fg, face, hair;
        public int chinY, faceTopY, hairTopY, hairBottomY, bustBottomY;
        public float faceCx, faceHalfW;
        public float shoulderHalfW;
        /// <summary>Culorile citite din desen: pielea, părul, hanoracul (pentru brațe, mâini, restul corpului).</summary>
        public Color skinColor, hairColor, topColor;
        public bool hasTopColor;
        public bool ok;
        public string report = "";

        public bool In(int x, int y) => x >= 0 && y >= 0 && x < W && y < H;
        public bool Fg(int x, int y) => In(x, y) && fg[y * W + x];
        public bool Hair(int x, int y) => In(x, y) && hair[y * W + x];
        public bool Head(int x, int y) => In(x, y) && (hair[y * W + x] || face[y * W + x]);

        /// <summary>Păr „îngroșat” cu 1 px (la marginea dintre fire și fundal).</summary>
        public bool HairNear(float fx, float fy)
        {
            int x = Mathf.RoundToInt(fx), y = Mathf.RoundToInt(fy);
            for (int dy = -1; dy <= 1; dy++)
                for (int dx = -1; dx <= 1; dx++)
                    if (Hair(x + dx, y + dy)) return true;
            return false;
        }
    }

    public static class AvatarImageAnalyzer
    {
        static float Dist(Color a, Color b)
        {
            float dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
            return Mathf.Sqrt(dr * dr + dg * dg + db * db);
        }

        static readonly int[] DX = { 1, -1, 0, 0 }, DY = { 0, 0, 1, -1 };

        public static AvatarImageLayout Analyze(Texture2D tex, AvatarProfile hint, int workWidth = 256)
        {
            var L = new AvatarImageLayout();
            if (tex == null) { L.report = "fără imagine"; return L; }
            int W = Mathf.Min(workWidth, tex.width);
            int H = Mathf.Max(8, Mathf.RoundToInt(tex.height * (W / (float)tex.width)));
            L.W = W; L.H = H;
            int N = W * H;
            var p = new Color[N];
            for (int y = 0; y < H; y++)
                for (int x = 0; x < W; x++)
                    p[y * W + x] = tex.GetPixelBilinear((x + 0.5f) / W, (y + 0.5f) / H);
            L.px = p;

            // ---------------------------------------------------------------- 1) fundal
            var bg = new bool[N];
            bool hasAlpha = p[0].a < 0.1f && p[W - 1].a < 0.1f && p[N - 1].a < 0.1f && p[N - W].a < 0.1f;
            if (hasAlpha)
            {
                for (int i = 0; i < N; i++) bg[i] = p[i].a < 0.5f;
            }
            else
            {
                var q = new Queue<int>();
                for (int x = 0; x < W; x++) { Seed(bg, q, x); Seed(bg, q, (H - 1) * W + x); }
                for (int y = 0; y < H; y++) { Seed(bg, q, y * W); Seed(bg, q, y * W + W - 1); }
                while (q.Count > 0)
                {
                    int i = q.Dequeue(); int x = i % W, y = i / W;
                    for (int k = 0; k < 4; k++)
                    {
                        int nx = x + DX[k], ny = y + DY[k];
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        int j = ny * W + nx;
                        if (!bg[j] && Dist(p[j], p[i]) < 0.05f) { bg[j] = true; q.Enqueue(j); }
                    }
                }
            }
            // păstrăm doar cea mai mare componentă din prim-plan (avatarul), fără steluțe/puncte din fundal
            var fg = new bool[N];
            for (int i = 0; i < N; i++) fg[i] = !bg[i];
            var fgComps = Components(fg, W, H);
            var avatar = new bool[N];
            if (fgComps.Count > 0)
            {
                var biggest = fgComps[0];
                foreach (var c in fgComps) if (c.Count > biggest.Count) biggest = c;
                foreach (int i in biggest) avatar[i] = true;
            }
            L.fg = avatar;

            // ---------------------------------------------------------------- 2) piele + față
            Color skinC = EstimateSkin(p, avatar, W, H, hint);
            var skin = new bool[N];
            int skinCount = 0;
            for (int i = 0; i < N; i++) if (avatar[i] && Dist(p[i], skinC) < 0.13f) { skin[i] = true; skinCount++; }
            var comps = Components(skin, W, H);
            List<int> best = null; float bestScore = 0;
            foreach (var c in comps)
            {
                float cy = 0; foreach (int i in c) cy += i / W; cy /= c.Count;
                float score = c.Count * (cy > H * 0.35f ? 1f : 0.1f);
                if (score > bestScore) { bestScore = score; best = c; }
            }
            if (best == null || best.Count < 25) { L.report = "nu găsesc fața (verifică tonul pielii sau exportă PNG cu fundal transparent)"; return L; }

            // bărbia: primul rând sub mijlocul feței unde componenta se îngustează (începe gâtul)
            var rowMin = new Dictionary<int, int>(); var rowMax = new Dictionary<int, int>();
            float medY = 0; foreach (int i in best) medY += i / W; medY /= best.Count;
            foreach (int i in best)
            {
                int x = i % W, y = i / W;
                rowMin[y] = rowMin.TryGetValue(y, out int a) ? Mathf.Min(a, x) : x;
                rowMax[y] = rowMax.TryGetValue(y, out int b) ? Mathf.Max(b, x) : x;
            }
            int wmax = 0; foreach (var kv in rowMin) wmax = Mathf.Max(wmax, rowMax[kv.Key] - kv.Value);
            int chin = int.MaxValue; foreach (var y in rowMin.Keys) chin = Mathf.Min(chin, y);
            var ys = new List<int>(rowMin.Keys); ys.Sort(); ys.Reverse();
            foreach (int y in ys)
                if (y < medY && rowMax[y] - rowMin[y] < 0.6f * wmax) { chin = y; break; }

            var face = new bool[N];
            int x0 = W, x1 = 0, y0 = H, y1 = 0;
            foreach (int i in best) { int y = i / W; if (y <= chin) continue; face[i] = true; int x = i % W; x0 = Mathf.Min(x0, x); x1 = Mathf.Max(x1, x); y0 = Mathf.Min(y0, y); y1 = Mathf.Max(y1, y); }
            // frunte (separată de ochelari), urechi
            float fh = Mathf.Max(1, y1 - y0), fw = Mathf.Max(1, x1 - x0);
            foreach (var c in comps)
            {
                if (c == best || c.Count < 4) continue;
                float cx = 0, cy = 0; foreach (int i in c) { cx += i % W; cy += i / W; } cx /= c.Count; cy /= c.Count;
                if (cx >= x0 - fw * 0.4f && cx <= x1 + fw * 0.4f && cy >= y0 && cy <= y1 + fh * 1.2f)
                    foreach (int i in c) { int y = i / W; if (y <= chin) continue; face[i] = true; int x = i % W; x0 = Mathf.Min(x0, x); x1 = Mathf.Max(x1, x); y0 = Mathf.Min(y0, y); y1 = Mathf.Max(y1, y); }
            }
            L.face = face;
            L.chinY = chin;
            L.faceTopY = y1;
            L.faceCx = (x0 + x1) * 0.5f;
            L.faceHalfW = Mathf.Max(2f, (x1 - x0) * 0.5f);
            float fcy = (y0 + y1) * 0.5f, fhh = Mathf.Max(2f, (y1 - y0) * 0.5f);

            // ---------------------------------------------------------------- 3) păr / tot ce e pe cap
            Color hairC = hint != null ? hint.hairColor : Color.black;
            var hairlike = new bool[N];
            for (int i = 0; i < N; i++)
                hairlike[i] = (hint != null && Dist(p[i], hairC) < 0.075f) || (avatar[i] && !skin[i]);
            var hair = new bool[N];
            var hq = new Queue<int>();
            for (int i = 0; i < N; i++)
            {
                if (!face[i]) continue;
                int x = i % W, y = i / W;
                for (int k = 0; k < 4; k++)
                    for (int step = 1; step <= 2; step++)
                    {
                        int nx = x + DX[k] * step, ny = y + DY[k] * step;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        int j = ny * W + nx;
                        if (!face[j] && !hair[j] && hairlike[j] && ny > chin) { hair[j] = true; hq.Enqueue(j); }
                    }
            }
            while (hq.Count > 0)
            {
                int i = hq.Dequeue(); int x = i % W, y = i / W;
                for (int k = 0; k < 4; k++)
                {
                    int nx = x + DX[k], ny = y + DY[k];
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    int j = ny * W + nx;
                    if (hair[j] || face[j] || !hairlike[j]) continue;
                    if (Mathf.Abs(nx - L.faceCx) > L.faceHalfW * 2.6f) continue;   // nu fugim pe umeri / fundal
                    if (ny < chin - fhh * 3f) continue;                             // părul lung: până la umeri
                    // sub bărbie acceptăm doar culoarea exactă a părului (altfel am „curge” în hanorac)
                    if (ny <= chin && (hint == null || Dist(p[j], hairC) > 0.075f)) continue;
                    hair[j] = true; hq.Enqueue(j);
                }
            }
            // în interiorul feței (ochi, ochelari, gură) nu e păr; scoatem și contururile subțiri
            for (int i = 0; i < N; i++)
            {
                if (!hair[i]) continue;
                float ex = (i % W - L.faceCx) / (L.faceHalfW * 0.92f), ey = (i / W - fcy) / (fhh * 0.95f);
                if (ex * ex + ey * ey < 1f) hair[i] = false;
            }
            var thin = new bool[N];
            for (int y = 0; y < H; y++)
                for (int x = 0; x < W; x++)
                {
                    int i = y * W + x;
                    if (!hair[i]) continue;
                    int nb = 0;
                    for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) if (L.In(x + dx, y + dy) && hair[(y + dy) * W + x + dx]) nb++;
                    thin[i] = nb < 5;
                }
            for (int i = 0; i < N; i++) if (thin[i]) hair[i] = false;
            // bucățele rătăcite (contur, umbre pe gât) nu sunt păr: păstrăm doar bucățile mari
            var hairComps = Components(hair, W, H);
            int biggestHair = 0; foreach (var c in hairComps) biggestHair = Mathf.Max(biggestHair, c.Count);
            foreach (var c in hairComps) if (c.Count < biggestHair * 0.15f) foreach (int i in c) hair[i] = false;
            int hairCount = 0, hTop = -1, hBot = H;
            for (int i = 0; i < N; i++)
            {
                if (!hair[i]) continue;
                hairCount++;
                int y = i / W; hTop = Mathf.Max(hTop, y); hBot = Mathf.Min(hBot, y);
            }
            L.hair = hair;
            L.hairTopY = hTop >= 0 ? hTop : y1;
            L.hairBottomY = hTop >= 0 ? hBot : y1;

            // ---------------------------------------------------------------- 4) bust: umerii
            int bustBottom = 0;
            for (int i = 0; i < N; i++) if (avatar[i]) { bustBottom = i / W; break; }
            L.bustBottomY = bustBottom;
            int shoulderRow = Mathf.Clamp(Mathf.RoundToInt(chin - fhh * 1.4f), 0, H - 1);
            int sMin = W, sMax = -1;
            for (int x = 0; x < W; x++) if (avatar[shoulderRow * W + x]) { sMin = Mathf.Min(sMin, x); sMax = Mathf.Max(sMax, x); }
            L.shoulderHalfW = sMax > sMin ? (sMax - sMin) * 0.5f : L.faceHalfW * 2.2f;

            // culorile dominante din desen
            L.skinColor = skinC;
            L.hairColor = Dominant(p, hair, W, 0, H) ?? hairC;
            var bust = new bool[N];
            int bustTop = Mathf.RoundToInt(chin - fhh * 0.5f);
            for (int i = 0; i < N; i++) { int y = i / W; bust[i] = avatar[i] && !skin[i] && !hair[i] && y < bustTop; }
            var top = Dominant(p, bust, W, 0, H);
            L.hasTopColor = top.HasValue;
            L.topColor = top ?? (hint != null ? hint.hoodieColor : Color.gray);

            L.ok = true;
            L.report = $"imagine {tex.width}x{tex.height}: față {Mathf.RoundToInt(fw)}x{Mathf.RoundToInt(fh)} px, păr {hairCount} px, umeri ±{L.shoulderHalfW:0} px" +
                       (hasAlpha ? " (fundal transparent)" : " (fundal detectat)");
            return L;
        }

        /// <summary>Culoarea cea mai frecventă din mască (histogramă grosieră), ca medie a pixelilor din acea „cutie”.</summary>
        static Color? Dominant(Color[] p, bool[] mask, int W, int y0, int y1)
        {
            var count = new Dictionary<int, int>();
            var sum = new Dictionary<int, Vector3>();
            for (int i = y0 * W; i < Mathf.Min(p.Length, y1 * W); i++)
            {
                if (!mask[i]) continue;
                var c = p[i];
                int key = Mathf.FloorToInt(c.r * 7.99f) * 64 + Mathf.FloorToInt(c.g * 7.99f) * 8 + Mathf.FloorToInt(c.b * 7.99f);
                count[key] = count.TryGetValue(key, out int n) ? n + 1 : 1;
                sum[key] = (sum.TryGetValue(key, out var v) ? v : Vector3.zero) + new Vector3(c.r, c.g, c.b);
            }
            int best = -1, bestN = 0;
            foreach (var kv in count) if (kv.Value > bestN) { bestN = kv.Value; best = kv.Key; }
            if (best < 0 || bestN < 8) return null;
            var a = sum[best] / bestN;
            return new Color(a.x, a.y, a.z, 1f);
        }

        static void Seed(bool[] bg, Queue<int> q, int i) { if (!bg[i]) { bg[i] = true; q.Enqueue(i); } }

        static List<List<int>> Components(bool[] mask, int W, int H)
        {
            var label = new int[mask.Length];
            var comps = new List<List<int>>();
            var q = new Queue<int>();
            for (int s = 0; s < mask.Length; s++)
            {
                if (!mask[s] || label[s] != 0) continue;
                var c = new List<int>();
                label[s] = comps.Count + 1;
                q.Enqueue(s);
                while (q.Count > 0)
                {
                    int i = q.Dequeue(); c.Add(i);
                    int x = i % W, y = i / W;
                    for (int k = 0; k < 4; k++)
                    {
                        int nx = x + DX[k], ny = y + DY[k];
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        int j = ny * W + nx;
                        if (mask[j] && label[j] == 0) { label[j] = label[s]; q.Enqueue(j); }
                    }
                }
                comps.Add(c);
            }
            return comps;
        }

        /// <summary>Tonul pielii: din profil dacă se potrivește cu imaginea, altfel culoarea dominantă din zona feței.</summary>
        static Color EstimateSkin(Color[] p, bool[] avatar, int W, int H, AvatarProfile hint)
        {
            if (hint != null)
            {
                int matches = 0;
                for (int i = 0; i < p.Length; i++) if (avatar[i] && Dist(p[i], hint.skinTone) < 0.13f) matches++;
                if (matches > p.Length * 0.004f) return hint.skinTone;
            }
            // histogramă grosieră în zona centrală-sus (acolo e de obicei fața)
            var hist = new Dictionary<int, int>();
            var sum = new Dictionary<int, Vector3>();
            for (int y = Mathf.RoundToInt(H * 0.45f); y < Mathf.RoundToInt(H * 0.9f); y++)
                for (int x = Mathf.RoundToInt(W * 0.35f); x < Mathf.RoundToInt(W * 0.65f); x++)
                {
                    int i = y * W + x;
                    if (!avatar[i]) continue;
                    var c = p[i];
                    int key = Mathf.FloorToInt(c.r * 12) * 169 + Mathf.FloorToInt(c.g * 12) * 13 + Mathf.FloorToInt(c.b * 12);
                    hist[key] = hist.TryGetValue(key, out int n) ? n + 1 : 1;
                    sum[key] = (sum.TryGetValue(key, out var v) ? v : Vector3.zero) + new Vector3(c.r, c.g, c.b);
                }
            int bestKey = -1, bestN = 0;
            foreach (var kv in hist)
            {
                // pielea e mai deschisă decât părul/hainele închise și are R ≥ B
                var avg = sum[kv.Key] / kv.Value;
                float bonus = avg.x >= avg.z ? 1.5f : 0.5f;
                if (kv.Value * bonus > bestN) { bestN = Mathf.RoundToInt(kv.Value * bonus); bestKey = kv.Key; }
            }
            if (bestKey < 0) return hint != null ? hint.skinTone : new Color(0.8f, 0.6f, 0.5f);
            var a = sum[bestKey] / hist[bestKey];
            return new Color(a.x, a.y, a.z);
        }
    }
}
