using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Coada de avatare pentru ecran: la fiecare intervalSeconds (implicit 10 s) trece la persoana următoare.
    /// Schimbarea se face pe începutul următoarei măsuri (pe muzică), nu la mijlocul unui beat.
    ///  • Enqueue: la coadă (apare la rândul lui).
    ///  • ShowNow: persoana care tocmai și-a creat avatarul apare imediat, apoi coada continuă de la ea.
    ///  • Același id (aceeași persoană care își modifică avatarul) nu se dublează: se actualizează.
    ///  • După ultimul, o ia de la capăt (loop), ca ecranul să nu rămână niciodată gol.
    /// </summary>
    public class AvatarQueue : MonoBehaviour
    {
        public BeatClock clock;
        [Tooltip("Câte secunde stă fiecare persoană pe ecran.")]
        public float intervalSeconds = 10f;
        [Tooltip("Schimbă pe începutul de măsură (pe muzică).")]
        public bool alignToBar = true;
        [Tooltip("Rotește automat prin coadă.")]
        public bool rotate = true;
        public bool loop = true;
        public int maxItems = 300;

        public class Entry { public string id; public AvatarProfile profile; public string imageUrl; }

        public event Action<Entry, int, int> OnShow;      // intrare, poziție, total
        public event Action<int> OnChanged;               // total
        public event Action<Entry, bool> OnImageAttached; // intrare, e pe ecran acum?

        readonly List<Entry> items = new List<Entry>();
        int current = -1;
        float timer;
        bool pending;
        bool subscribed;

        public int Count => items.Count;
        public int CurrentIndex => current;
        public Entry Current => current >= 0 && current < items.Count ? items[current] : null;

        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBar += HandleBar;
            subscribed = true;
        }

        void OnDisable()
        {
            if (subscribed && clock) clock.OnBar -= HandleBar;
            subscribed = false;
        }

        public void Enqueue(string id, AvatarProfile p, string imageUrl = null)
        {
            int existing = items.FindIndex(e => e.id == id);
            if (existing >= 0)
            {
                items[existing].profile = p.Clone();
                if (!string.IsNullOrEmpty(imageUrl)) items[existing].imageUrl = imageUrl;
                if (existing == current) Show(current); // persoana de pe ecran și-a schimbat avatarul
                return;
            }
            items.Add(new Entry { id = id, profile = p.Clone(), imageUrl = imageUrl });
            if (items.Count > maxItems) { items.RemoveAt(0); if (current > 0) current--; }
            OnChanged?.Invoke(items.Count);
            if (current < 0) Show(items.Count - 1); // primul avatar apare imediat
        }

        public void ShowNow(string id, AvatarProfile p, string imageUrl = null)
        {
            int existing = items.FindIndex(e => e.id == id);
            if (existing >= 0)
            {
                items[existing].profile = p.Clone();
                if (!string.IsNullOrEmpty(imageUrl)) items[existing].imageUrl = imageUrl;
                Show(existing);
                return;
            }
            int insertAt = Mathf.Clamp(current + 1, 0, items.Count);
            items.Insert(insertAt, new Entry { id = id, profile = p.Clone(), imageUrl = imageUrl });
            if (items.Count > maxItems) { items.RemoveAt(insertAt == 0 ? items.Count - 1 : 0); if (insertAt > 0) insertAt--; }
            OnChanged?.Invoke(items.Count);
            Show(insertAt);
        }

        /// <summary>Imaginea (PNG) unei persoane a sosit separat de JSON: o legăm de intrarea ei (sau creăm una nouă).</summary>
        public void AttachImage(string id, string url, AvatarProfile fallbackProfile = null)
        {
            int i = items.FindIndex(e => e.id == id);
            if (i < 0)
            {
                items.Add(new Entry { id = id, profile = (fallbackProfile ?? DemoPresets.Robot()).Clone(), imageUrl = url });
                OnChanged?.Invoke(items.Count);
                i = items.Count - 1;
                if (current < 0) { Show(i); return; }
            }
            else items[i].imageUrl = url;
            OnImageAttached?.Invoke(items[i], i == current);
        }

        public void Clear()
        {
            items.Clear();
            current = -1;
            pending = false;
            OnChanged?.Invoke(0);
        }

        public void Advance()
        {
            if (items.Count == 0) return;
            int next = current + 1;
            if (next >= items.Count)
            {
                if (!loop) return;
                next = 0;
            }
            if (next == current && items.Count == 1) { timer = 0; return; }
            Show(next);
        }

        void Show(int index)
        {
            current = index;
            timer = 0f;
            pending = false;
            OnShow?.Invoke(items[index], index, items.Count);
        }

        void HandleBar(int bar)
        {
            if (pending) Advance();
        }

        void Update()
        {
            TrySubscribe();
            if (!rotate || items.Count < 2) return;
            timer += Time.deltaTime;
            if (timer < intervalSeconds || pending) return;
            if (alignToBar && clock) pending = true; // se schimbă pe următorul început de măsură
            else Advance();
        }
    }
}
