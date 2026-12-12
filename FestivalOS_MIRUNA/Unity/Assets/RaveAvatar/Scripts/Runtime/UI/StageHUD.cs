using UnityEngine;
using UnityEngine.UI;

namespace RaveAvatar
{
    /// <summary>HUD-ul de pe scenă: BPM, sursa audio, mișcarea curentă, butoane pentru swap live și control.</summary>
    public class StageHUD : MonoBehaviour
    {
        AppController app;
        Canvas canvas;
        Text info;
        Image beatDot;
        Text reachLabel;

        public static StageHUD Create(AppController app)
        {
            var hud = new GameObject("StageHUD").AddComponent<StageHUD>();
            hud.app = app;
            hud.Build();
            return hud;
        }

        public void SetVisible(bool v) { if (canvas) canvas.gameObject.SetActive(v); }
        public bool Visible => canvas && canvas.gameObject.activeSelf;

        void Build()
        {
            canvas = UIFactory.CreateCanvas("StageHUDCanvas", 10);
            canvas.transform.SetParent(transform, false);

            var top = UIFactory.Panel(canvas.transform, "Info", new Color(0, 0, 0, 0.45f));
            UIFactory.Anchor(top, new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(24, -24), new Vector2(760, 175));
            var dotGo = new GameObject("BeatDot", typeof(RectTransform), typeof(Image));
            dotGo.transform.SetParent(top, false);
            beatDot = dotGo.GetComponent<Image>();
            UIFactory.Anchor((RectTransform)dotGo.transform, new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(16, -16), new Vector2(26, 26));
            info = UIFactory.Label(top, "", 22, TextAnchor.UpperLeft);
            UIFactory.Anchor((RectTransform)info.transform, Vector2.zero, Vector2.one, new Vector2(0, 1), new Vector2(54, -12), new Vector2(-66, -20));

            var bar = UIFactory.Panel(canvas.transform, "Controls", new Color(0, 0, 0, 0.45f));
            UIFactory.Anchor(bar, new Vector2(0, 0), new Vector2(1, 0), new Vector2(0.5f, 0), new Vector2(0, 16), new Vector2(-48, 76));
            var h = bar.gameObject.AddComponent<HorizontalLayoutGroup>();
            h.spacing = 8; h.padding = new RectOffset(12, 12, 11, 11);
            h.childControlWidth = true; h.childControlHeight = true; h.childForceExpandWidth = false; h.childForceExpandHeight = true;

            var presets = DemoPresets.All();
            for (int i = 0; i < presets.Length; i++)
            {
                int idx = i;
                UIFactory.MakeButton(bar, (i + 1) + " " + presets[i].displayName, () => app.SwapToPreset(idx), UIFactory.ButtonBg, 20, 110, 54);
            }
            UIFactory.MakeButton(bar, "4 Următorul", () => app.SwapToMine(), UIFactory.ButtonBg, 20, 150, 54);
            UIFactory.MakeButton(bar, "R Robot", () => app.SwapToRobot(), UIFactory.ButtonBg, 20, 120, 54);
            var rb = UIFactory.MakeButton(bar, "Mâini spre public", () => app.ToggleReach(), UIFactory.Accent, 20, 200, 54);
            reachLabel = UIFactory.ButtonLabel(rb);
            UIFactory.MakeButton(bar, "Next move", () => app.NextMove(), UIFactory.ButtonBg, 20, 140, 54);
            UIFactory.MakeButton(bar, "Tap", () => app.Tap(), UIFactory.ButtonBg, 20, 80, 54);
            UIFactory.MakeButton(bar, "BPM-", () => app.NudgeBpm(-1f), UIFactory.ButtonBg, 20, 90, 54);
            UIFactory.MakeButton(bar, "BPM+", () => app.NudgeBpm(1f), UIFactory.ButtonBg, 20, 90, 54);
            UIFactory.MakeButton(bar, "Sursă audio", () => app.CycleSource(), UIFactory.ButtonBg, 20, 160, 54);
            UIFactory.MakeButton(bar, "Glitch", () => app.Glitch(), UIFactory.ButtonBg, 20, 100, 54);
            UIFactory.MakeButton(bar, "L Statuie/Holo", () => app.ToggleSkinStyle(), UIFactory.ButtonBg, 20, 190, 54);

        }

        static string SectionName(MusicSection s)
        {
            switch (s)
            {
                case MusicSection.Breakdown: return "BREAKDOWN";
                case MusicSection.Build: return "BUILD-UP";
                case MusicSection.Drop: return "DROP!";
                default: return "GROOVE";
            }
        }

        static string Bar(float v)
        {
            int n = Mathf.Clamp(Mathf.RoundToInt(v * 10f), 0, 10);
            return new string('|', n) + new string('.', 10 - n);
        }

        void Update()
        {
            if (!app || !Visible) return;
            var c = app.Clock;
            if (c == null) return;
            string src = c.source == BeatSource.AudioClip ? "Piesă din Unity" : c.source == BeatSource.Microphone ? (app.MicRunning ? "MICROFON (ascult)" : "Microfon oprit") : "Manual / Tap";
            info.text = $"<b>{c.bpm:0.0} BPM</b>   beat {c.BeatInBar + 1}/{c.beatsPerBar}   sursă: {src}\n" +
                        $"{c.LastDetectionInfo}\n" +
                        $"Pe ecran: <b>{app.OnScreenName}</b>" + (string.IsNullOrEmpty(app.LastAvatarFile) ? "   (aștept avatare din aplicație)" : $"   · {app.LastAvatarFile}") +
                        $"\nMișcare: {app.CurrentMoveName}" +
                        (app.Music ? $"\nSecțiune: <b>{SectionName(app.Music.Section)}</b>   energie {Bar(app.Music.Energy)}   kick {(app.Music.KickPresent ? "da" : "nu")}" : "");
            info.supportRichText = true;
            float k = Mathf.Pow(1f - c.BeatPhase, 3f);
            beatDot.color = Color.Lerp(new Color(0.2f, 0.2f, 0.25f), c.BeatInBar == 0 ? UIFactory.Accent : Color.white, k);
            reachLabel.text = app.IsReaching ? "Mâini spre public ●" : "Mâini spre public";
        }
    }
}
