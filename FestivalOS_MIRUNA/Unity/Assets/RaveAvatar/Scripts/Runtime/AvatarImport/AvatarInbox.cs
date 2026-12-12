using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// „Cutia poștală” de avatare: urmărește folderul Downloads (și opțional alt folder).
    /// Când în aplicația de avatar cineva apasă EXPORT AVATAR - JSON, fișierul ajunge în Downloads,
    /// iar aici e citit automat, transformat în skin (AvatarJsonMapper) și pus pe robot, fără niciun click în Unity.
    /// La fel cu imaginea: EXPORT PNG → robotul primește fața, părul și hanoracul din desen.
    /// PNG-ul se leagă de JSON-ul cu același nume de fișier, altfel de ultimul JSON sosit (în ultimele 2 minute),
    /// altfel devine o persoană nouă doar din imagine.
    /// Se iau în seamă doar fișierele apărute DUPĂ pornirea aplicației.
    /// </summary>
    public class AvatarInbox : MonoBehaviour
    {
        public bool watchDownloads = true;
        [Tooltip("Alt folder de urmărit (cale completă). Gol = niciunul.")]
        public string extraFolder = "";
        public float pollSeconds = 1f;
        [Tooltip("Minim de câmpuri recunoscute ca să considerăm fișierul un avatar.")]
        public int minMatchedFields = 2;

        public event Action<string, AvatarProfile, string> OnAvatar; // id, profil, imagine din JSON (sau null)
        /// <summary>Un lot FestivalOS (stage_batch.json, până la 10 persoane), în ordinea de pe scenă.</summary>
        public event Action<string, List<AvatarJsonMapper.Result>> OnBatch; // batchId, avatare
        /// <summary>O imagine de avatar (.png/.jpg) apărută în folder: id-ul persoanei căreia îi aparține (sau null dacă e nouă), cale.</summary>
        public event Action<string, string> OnImage; // id sau null, cale
        public string LastFile { get; private set; } = "";

        DateTime since;
        float timer;
        readonly Dictionary<string, DateTime> seen = new Dictionary<string, DateTime>();
        readonly Dictionary<string, string> idByBaseName = new Dictionary<string, string>();
        string lastJsonId; DateTime lastJsonTime;
        readonly HashSet<string> idsWithImage = new HashSet<string>();

        public static string DownloadsFolder =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

        void Start()
        {
            since = DateTime.Now.AddSeconds(-2);
            Debug.Log("[RaveAvatar] Aștept avatare exportate (JSON și/sau PNG) în: " +
                      (watchDownloads ? DownloadsFolder : "") + (string.IsNullOrEmpty(extraFolder) ? "" : " și " + extraFolder));
        }

        void Update()
        {
            timer += Time.unscaledDeltaTime;
            if (timer < pollSeconds) return;
            timer = 0f;
            if (watchDownloads) Scan(DownloadsFolder);
            if (!string.IsNullOrEmpty(extraFolder)) Scan(extraFolder);
        }

        void Scan(string folder)
        {
            if (!Directory.Exists(folder)) return;
            string[] files;
            try { files = Directory.GetFiles(folder, "*.json"); }
            catch { return; }
            foreach (var f in files)
            {
                DateTime t;
                try { t = File.GetLastWriteTime(f); } catch { continue; }
                if (t <= since) continue;
                if (seen.TryGetValue(f, out var prev) && prev == t) continue;
                string text;
                try { text = File.ReadAllText(f); }
                catch (IOException) { continue; } // încă se scrie; încercăm la următorul poll
                seen[f] = t;
                TryLoad(text, f);
            }
            // imaginile după JSON-uri, ca perechea „nume.json + nume.png” exportată deodată să se lege corect
            var images = new List<string>();
            foreach (var ext in new[] { "*.png", "*.jpg", "*.jpeg" })
                try { images.AddRange(Directory.GetFiles(folder, ext)); } catch { }
            foreach (var f in images)
            {
                DateTime tm;
                try { tm = File.GetLastWriteTime(f); } catch { continue; }
                if (tm <= since) continue;
                if (seen.TryGetValue(f, out var pm) && pm == tm) continue;
                try { if (new FileInfo(f).Length < 512) continue; } catch { continue; } // încă se scrie
                seen[f] = tm;
                string baseName = BaseName(f);
                // cardul de share din creatorul de avatar (cu fundal și ramă) nu e pentru robot
                if (baseName.EndsWith("-card") || baseName.EndsWith("_card")) continue;
                string id = null;
                if (idByBaseName.TryGetValue(baseName, out var byName)) id = byName;
                else if (lastJsonId != null && !idsWithImage.Contains(lastJsonId) && (DateTime.Now - lastJsonTime).TotalSeconds < 120) id = lastJsonId;
                if (id != null) idsWithImage.Add(id);
                Debug.Log("[RaveAvatar] Imagine de avatar găsită: " + Path.GetFileName(f) + (id != null ? " → legată de avatarul " + id : " → persoană nouă"));
                OnImage?.Invoke(id, f);
            }
        }

        /// <summary>„nova-avatar (1).png” și „nova-avatar.json” → „nova-avatar” (descărcările repetate primesc „ (1)”).</summary>
        static string BaseName(string path)
        {
            string n = Path.GetFileNameWithoutExtension(path).ToLowerInvariant().Trim();
            int paren = n.LastIndexOf(" (", StringComparison.Ordinal);
            if (paren > 0 && n.EndsWith(")")) n = n.Substring(0, paren);
            return n;
        }

        /// <summary>Încarcă manual un JSON (de ex. din alt cod sau dintr-un request).</summary>
        public bool TryLoad(string json, string sourceName)
        {
            object root = null;
            try { root = MiniJson.Parse(json); } catch { }
            if (FestivalSpecMapper.TryExpand(root, out var list, out var batchId) && batchId != null)
            {
                LastFile = Path.GetFileName(sourceName);
                Debug.Log($"[RaveAvatar] Lot FestivalOS „{batchId}” din {LastFile}: {list.Count} avatare.");
                OnBatch?.Invoke(batchId, list);
                return true;
            }
            var r = AvatarJsonMapper.Map(json);
            if (r.matchedFields < minMatchedFields && string.IsNullOrEmpty(r.imageUrl))
            {
                Debug.Log($"[RaveAvatar] Ignor {Path.GetFileName(sourceName)}: nu pare un avatar ({r.matchedFields} câmpuri recunoscute).");
                return false;
            }
            LastFile = Path.GetFileName(sourceName);
            Debug.Log($"[RaveAvatar] Avatar primit din {LastFile} → {r.profile.displayName}\n{r.report}");
            idByBaseName[BaseName(sourceName)] = r.id;
            lastJsonId = r.id; lastJsonTime = DateTime.Now;
            if (!string.IsNullOrEmpty(r.imageUrl)) idsWithImage.Add(r.id);
            OnAvatar?.Invoke(r.id, r.profile, r.imageUrl);   // imaginea poate fi chiar în JSON (data URL / link)
            return true;
        }
    }
}
