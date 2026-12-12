using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

namespace RaveAvatar
{
    /// <summary>
    /// Opțional: citește avatarele de la un server (de ex. tabelul de avatare din Supabase, prin REST),
    /// ca ecranul mare să primească avatarele create de oameni pe telefoanele LOR.
    /// URL-ul trebuie să întoarcă un array JSON [ {...avatar...}, ... ] sau un obiect cu un array înăuntru.
    /// Avatarele noi intră în coadă; cele deja văzute (același id) doar se actualizează.
    /// </summary>
    public class RemoteAvatarFeed : MonoBehaviour
    {
        [Tooltip("Ex.: https://xyz.supabase.co/rest/v1/avatars?select=*&order=created_at.asc")]
        public string url = "";
        [Tooltip("Ex.: apikey (Supabase). Gol = fără header.")]
        public string headerName = "";
        public string headerValue = "";
        [Tooltip("Al doilea header (ex. X-Demo-Role: moderator pentru serverul demo FestivalOS).")]
        public string header2Name = "";
        public string header2Value = "";
        public float pollSeconds = 5f;

        public event Action<string, AvatarProfile, string> OnAvatar; // id, profil, imagine (sau null)
        /// <summary>A pornit un lot nou pe scenă (FestivalOS): coada se înlocuiește cu el.</summary>
        public event Action<string, List<AvatarJsonMapper.Result>> OnBatch;
        string lastBatchSignature;

        readonly Dictionary<string, string> seen = new Dictionary<string, string>();

        void OnEnable() { if (!string.IsNullOrEmpty(url)) StartCoroutine(Poll()); }

        IEnumerator Poll()
        {
            while (enabled && !string.IsNullOrEmpty(url))
            {
                using (var req = UnityWebRequest.Get(url))
                {
                    if (!string.IsNullOrEmpty(headerName)) req.SetRequestHeader(headerName, headerValue);
                    if (headerName.ToLowerInvariant() == "apikey") req.SetRequestHeader("Authorization", "Bearer " + headerValue);
                    if (!string.IsNullOrEmpty(header2Name)) req.SetRequestHeader(header2Name, header2Value);
                    yield return req.SendWebRequest();
                    if (req.result == UnityWebRequest.Result.Success) Handle(req.downloadHandler.text);
                    else Debug.LogWarning("[RaveAvatar] Feed avatare: " + req.error);
                }
                yield return new WaitForSeconds(pollSeconds);
            }
        }

        void Handle(string text)
        {
            object root;
            try { root = MiniJson.Parse(text); } catch { return; }
            // FestivalOS: lista înscrierilor live (sau un lot) → lotul întreg înlocuiește coada, o singură dată per lot
            if (FestivalSpecMapper.TryExpand(root, out var batch, out var batchId) && batch.Count > 0 && batchId != null)
            {
                var sig = new System.Text.StringBuilder(batchId);
                foreach (var r0 in batch) sig.Append('|').Append(r0.id).Append(r0.profile.ToJson());
                if (sig.ToString() == lastBatchSignature) return;
                lastBatchSignature = sig.ToString();
                OnBatch?.Invoke(batchId, batch);
                return;
            }
            var list = root as List<object>;
            if (list == null && root is Dictionary<string, object> d)
                foreach (var kv in d) if (kv.Value is List<object> l) { list = l; break; }
            if (list == null) return;
            foreach (var item in list)
            {
                // suportă și rânduri de tip { id, avatar: {...} } sau { id, data: "json ca text" }
                object payload = item;
                if (item is Dictionary<string, object> row)
                {
                    foreach (var key in new[] { "avatar", "data", "payload", "spec" })
                        if (row.TryGetValue(key, out var inner))
                        {
                            payload = inner is string s ? MiniJson.Parse(s) : inner;
                            break;
                        }
                }
                var r = AvatarJsonMapper.MapObject(payload);
                if (item is Dictionary<string, object> row2 && row2.TryGetValue("id", out var rid) && rid != null) r.id = rid.ToString();
                if (r.matchedFields < 2 && string.IsNullOrEmpty(r.imageUrl)) continue;
                string signature = r.profile.ToJson();
                if (seen.TryGetValue(r.id, out var prev) && prev == signature) continue;
                seen[r.id] = signature;
                OnAvatar?.Invoke(r.id, r.profile, r.imageUrl);
            }
        }
    }
}
