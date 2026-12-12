using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

namespace RaveAvatar
{
    /// <summary>
    /// Încarcă imaginile avatarelor (PNG/JPG) și le ține minte, ca la a doua trecere prin coadă să apară instant.
    /// Acceptă: data URL („data:image/png;base64,…”, exact ce dă canvas.toDataURL() în aplicație),
    /// link http(s) (de ex. Supabase Storage) și cale de fișier (Downloads, pe desktop).
    /// Totul local, fără servicii externe.
    /// </summary>
    public class AvatarImageStore : MonoBehaviour
    {
        public int maxCached = 120;

        readonly Dictionary<string, Texture2D> cache = new Dictionary<string, Texture2D>();
        readonly List<string> order = new List<string>();
        readonly HashSet<string> loading = new HashSet<string>();

        public bool TryGet(string source, out Texture2D tex)
        {
            tex = null;
            return !string.IsNullOrEmpty(source) && cache.TryGetValue(Key(source), out tex) && tex;
        }

        /// <summary>Încarcă (sau ia din memorie) și cheamă done cu textura; null dacă nu s-a putut.</summary>
        public void Load(string source, Action<Texture2D> done)
        {
            if (string.IsNullOrEmpty(source)) { done?.Invoke(null); return; }
            if (TryGet(source, out var t)) { done?.Invoke(t); return; }
            StartCoroutine(LoadCo(source, done));
        }

        /// <summary>Pune direct în memorie o imagine deja decodată (de ex. trimisă ca bytes).</summary>
        public void Put(string source, Texture2D tex)
        {
            if (string.IsNullOrEmpty(source) || !tex) return;
            string k = Key(source);
            if (cache.ContainsKey(k)) { cache[k] = tex; return; }
            cache[k] = tex; order.Add(k);
            while (order.Count > maxCached)
            {
                string old = order[0]; order.RemoveAt(0);
                if (cache.TryGetValue(old, out var ot) && ot) Destroy(ot);
                cache.Remove(old);
            }
        }

        IEnumerator LoadCo(string source, Action<Texture2D> done)
        {
            string k = Key(source);
            while (loading.Contains(k)) yield return null;   // aceeași imagine cerută de două ori: așteptăm prima încărcare
            if (TryGet(source, out var ready)) { done?.Invoke(ready); yield break; }
            loading.Add(k);
            Texture2D tex = null;
            string error = null;

            if (source.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                int comma = source.IndexOf(',');
                try { tex = Decode(Convert.FromBase64String(source.Substring(comma + 1))); }
                catch (Exception e) { error = e.Message; }
            }
            else if (source.StartsWith("http", StringComparison.OrdinalIgnoreCase) || source.StartsWith("blob:", StringComparison.OrdinalIgnoreCase))
            {
                using (var req = UnityWebRequest.Get(source))
                {
                    yield return req.SendWebRequest();
                    if (req.result == UnityWebRequest.Result.Success) tex = Decode(req.downloadHandler.data);
                    else error = req.error;
                }
            }
            else
            {
                // fișier local; dacă abia a apărut în Downloads, poate încă se scrie: mai încercăm de câteva ori
                for (int attempt = 0; attempt < 5 && tex == null; attempt++)
                {
                    try { tex = Decode(File.ReadAllBytes(source)); }
                    catch (Exception e) { error = e.Message; }
                    if (tex == null) yield return new WaitForSeconds(0.3f);
                }
            }

            loading.Remove(k);
            if (tex == null)
            {
                Debug.LogWarning("[RaveAvatar] Nu am putut încărca imaginea avatarului: " + Short(source) + (error != null ? " (" + error + ")" : ""));
                done?.Invoke(null);
                yield break;
            }
            Put(source, tex);
            done?.Invoke(tex);
        }

        static Texture2D Decode(byte[] bytes)
        {
            if (bytes == null || bytes.Length < 16) return null;
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            if (!t.LoadImage(bytes, false)) { Destroy(t); return null; }   // rămâne citibilă (GetPixel) pentru analiză
            t.wrapMode = TextureWrapMode.Clamp;
            t.filterMode = FilterMode.Bilinear;
            t.name = "AvatarImage";
            return t;
        }

        // data URL-urile sunt lungi: cheia e un hash, nu tot textul
        static string Key(string s) => s.Length < 300 ? s : "h" + s.Length + "_" + Hash(s);
        static string Hash(string s)
        {
            unchecked
            {
                ulong h = 1469598103934665603UL;
                for (int i = 0; i < s.Length; i += Mathf.Max(1, s.Length / 4096)) { h ^= s[i]; h *= 1099511628211UL; }
                return h.ToString("x");
            }
        }
        static string Short(string s) => s.Length > 80 ? s.Substring(0, 77) + "…" : s;
    }
}
