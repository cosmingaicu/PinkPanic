using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Punctul de intrare. Un singur GameObject „App” cu acest script (creat de Tools ▸ Rave Avatar ▸ Setup) → Play.
    ///
    /// Modul implicit (RobotOnly):
    ///   • doar robotul-statuie dansând pe melodie, pe un fundal de culoarea aplicației (fără public, fum, lasere);
    ///   • ascultă microfonul (melodia din cameră, de ex. de pe telefon);
    ///   • avatarele vin din aplicație (WebBridge / postMessage), din Downloads (desktop) sau de la un server;
    ///   • coadă: la fiecare 10 s trece la persoana următoare, pe începutul de măsură.
    /// Modul FullStage păstrează scena completă (ecran LED, lasere, public, DJ), dacă o vrei vreodată.
    /// </summary>
    public class AppController : MonoBehaviour
    {
        public enum SceneMode { RobotOnly, FullStage }

        [Header("Asset-uri (completate automat de Tools ▸ Rave Avatar ▸ Setup)")]
        public GameObject characterPrefab;
        public DanceLibrary danceLibrary;
        public Shader hologramShader;
        public Shader ledShader;
        public Shader additiveShader;
        [Tooltip("Referințe explicite ca shaderele URP să fie incluse în build.")]
        public Shader litShader;
        public Shader unlitShader;

        [Header("Ce se vede")]
        public SceneMode sceneMode = SceneMode.RobotOnly;
        [Tooltip("Game = personaj de joc (culori reale, față desenată, contur). Neon = sticlă neon. Hologram = transparent. CyberMarble = statuie. Tasta L comută.")]
        public CharacterBuilder.SkinStyle skinStyle = CharacterBuilder.SkinStyle.Game;
        [SerializeField, HideInInspector] bool gameLookDefaultApplied;
        [Tooltip("Shader-ul Neon (completat de setup; altfel îl caută după nume).")]
        public Shader neonShader;
        [Tooltip("Fundalul, ca să se potrivească cu interfața aplicației. Se poate schimba și din pagină (SetBackground).")]
        public Color backgroundColor = new Color(0.055f, 0.035f, 0.09f);
        [Tooltip("O lumină moale pe podea, sub robot.")]
        public bool floorGlow = true;
        [Tooltip("Până vine primul avatar, robotul e simplu (fără păr/ochelari).")]
        public bool startAsPlainRobot = true;
        public bool showHudInEditor = true;
        public bool showHudInWebBuild = false;

        [Header("Audio")]
        [Tooltip("Microphone = ascultă ce se aude în cameră. AudioClip = melodia de mai jos sau piesa demo. Pe web microfonul pornește doar după un click (StartMicrophone).")]
        public BeatSource startAudio = BeatSource.Microphone;
        [Tooltip("Melodia pentru modul AudioClip. Dacă e gol, se generează din cod o piesă demo cu drop.")]
        public AudioClip music;
        public float demoBeatBpm = 126f;
        [Range(0f, 1f)] public float musicVolume = 0.8f;

        [Header("Coada de avatare")]
        public float queueSeconds = 10f;
        public bool queueAlignToBar = true;

        [Header("De unde vin avatarele")]
        [Tooltip("Desktop: urmărește Downloads pentru .json exportate din aplicație (nu există pe web).")]
        public bool watchDownloadsForAvatars = true;
        public string extraAvatarFolder = "";
        [Tooltip("Opțional: server cu lista de avatare (ex. Supabase REST). Gol = oprit.")]
        public string remoteFeedUrl = "";
        [Tooltip("Serverul aplicației FestivalOS (ex. http://localhost:4173). Dacă e setat, Unity ia singur lotul LIVE (până la 10 persoane) din /api/submissions?status=live.")]
        public string festivalOsServer = "";
        public string remoteHeaderName = "";
        public string remoteHeaderValue = "";

        [Header("Scena mare (doar FullStage)")]
        public float giantScale = 9f;

        public BeatClock Clock { get; private set; }
        public MusicAnalyzer Music => analyzer;
        public AvatarQueue Queue => queue;
        public string OnScreenName => onScreen != null ? onScreen.displayName : "-";
        public string CurrentMoveName => heroDance ? heroDance.CurrentMoveName : "-";
        public bool IsReaching => heroDance && heroDance.IsReaching;
        public bool MicRunning => mic && mic.IsRunning;
        public string LastAvatarFile => queue && queue.Count > 0 ? $"coadă {queue.CurrentIndex + 1}/{queue.Count}" : "";

        Camera cam;
        CameraRig rig;
        CharacterBuilder hero;
        DanceController heroDance;
        HologramEffect heroHolo;
        RaveStageBuilder.StageRefs stage;
        StageHUD hud;
        LiveBeatDetector mic;
        MusicAnalyzer analyzer;
        AvatarQueue queue;
        AvatarInbox inbox;
        AvatarImageStore images;
        AudioSource audioSource;
        AudioClip clip;
        float[] clipSamples;
        AvatarProfile onScreen;
        Coroutine swapCo;

        static bool IsWeb => Application.platform == RuntimePlatform.WebGLPlayer;

        void Start()
        {
            if (!characterPrefab)
            {
                Debug.LogError("[RaveAvatar] Lipsește characterPrefab. Rulează Tools ▸ Rave Avatar ▸ Setup complet.", this);
                enabled = false;
                return;
            }
            RaveMaterials.Init(hologramShader, ledShader, additiveShader, litShader, unlitShader);
            var startProfile = startAsPlainRobot ? DemoPresets.Robot() : new AvatarProfile();

            RenderSettings.skybox = null;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.03f, 0.03f, 0.05f);
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogColor = new Color(0.01f, 0.01f, 0.03f);
            RenderSettings.fogDensity = 0.008f;
            RenderSettings.fog = sceneMode == SceneMode.FullStage;

            // camera
            cam = Camera.main;
            if (!cam)
            {
                var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
                cam = camGo.AddComponent<Camera>();
                camGo.AddComponent<AudioListener>();
            }
            rig = cam.GetComponent<CameraRig>();
            if (!rig) rig = cam.gameObject.AddComponent<CameraRig>();
            rig.SetBackground(sceneMode == SceneMode.FullStage ? Color.black : backgroundColor);

            // beat + audio + „urechea”
            audioSource = gameObject.AddComponent<AudioSource>();
            audioSource.playOnAwake = false;
            audioSource.spatialBlend = 0f;
            audioSource.volume = musicVolume;
            Clock = gameObject.AddComponent<BeatClock>();
            Clock.musicSource = audioSource;
            Clock.bpm = demoBeatBpm;
            rig.clock = Clock;
            analyzer = gameObject.AddComponent<MusicAnalyzer>();
            analyzer.clock = Clock;
            analyzer.source = audioSource;
            analyzer.OnDrop += () => { if (heroHolo) heroHolo.GlitchBurst(1f, 0.4f); };
            analyzer.OnSectionChanged += (o, n) => WebBridge.Notify("section", "{\"section\":" + WebBridge.Q(n.ToString()) + "}");
            Clock.OnTempoChanged += bpm => WebBridge.Notify("tempo", "{\"bpm\":" + bpm.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "}");
            mic = gameObject.AddComponent<LiveBeatDetector>();
            mic.clock = Clock;
            mic.music = analyzer;
            PostFXDriver.Create(cam, transform).clock = Clock;

            // robotul
            var heroGo = Instantiate(characterPrefab);
            heroGo.name = "Hero";
            hero = heroGo.GetComponent<CharacterBuilder>();
            heroDance = heroGo.GetComponent<DanceController>();
            heroHolo = heroGo.GetComponent<HologramEffect>();
            if (!hero || !heroDance || !heroHolo)
            {
                Debug.LogError("[RaveAvatar] Prefab-ul trebuie să aibă CharacterBuilder, DanceController și HologramEffect.", heroGo);
                enabled = false;
                return;
            }
            hero.applyOnStart = false;
            hero.SetSkinStyle(skinStyle);
            heroDance.library = danceLibrary;
            heroDance.clock = Clock;
            heroDance.audienceTarget = cam.transform;
            heroDance.music = analyzer;
            heroHolo.clock = Clock;
            heroHolo.SetLook(HoloLook.Stage);
            var groove = heroGo.GetComponent<ProceduralGroove>();
            if (!groove) groove = heroGo.AddComponent<ProceduralGroove>();
            groove.clock = Clock;
            groove.music = analyzer;
            hero.Apply(startProfile);
            onScreen = startProfile.Clone();

            // scena
            if (sceneMode == SceneMode.FullStage)
            {
                stage = RaveStageBuilder.Build(transform, Clock, characterPrefab, danceLibrary, startProfile.ResolvedGlow);
                PlaceHero(RaveStageBuilder.HeroPosition, giantScale);
                rig.SetMode(CameraRig.Mode.Stage);
                ApplyStageColors(startProfile.ResolvedGlow);
                ApplyScreenForStyle();
            }
            else
            {
                PlaceHero(Vector3.zero, 1f);
                rig.SetMode(CameraRig.Mode.Solo);
                if (floorGlow) BuildFloorGlow();
            }

            // imaginile avatarelor (PNG din aplicație), încărcate și ținute minte local
            images = gameObject.AddComponent<AvatarImageStore>();

            // coada + sursele de avatare
            queue = gameObject.AddComponent<AvatarQueue>();
            queue.clock = Clock;
            queue.intervalSeconds = queueSeconds;
            queue.alignToBar = queueAlignToBar;
            queue.OnImageAttached += (entry, isCurrent) =>
            {
                if (isCurrent) ShowEntry(entry);
                else images.Load(entry.imageUrl, null);   // o pregătim pentru când îi vine rândul
            };
            queue.OnShow += (entry, index, count) =>
            {
                ShowEntry(entry);
                WebBridge.Notify("avatarShown", "{\"name\":" + WebBridge.Q(entry.profile.displayName) + ",\"id\":" + WebBridge.Q(entry.id) +
                                                ",\"index\":" + index + ",\"count\":" + count + "}");
            };
            queue.OnChanged += count => WebBridge.Notify("queueChanged", "{\"count\":" + count + "}");

            var bridgeGo = new GameObject(WebBridge.ObjectName);
            bridgeGo.AddComponent<WebBridge>().app = this;

            if (!IsWeb && (watchDownloadsForAvatars || !string.IsNullOrEmpty(extraAvatarFolder)))
            {
                inbox = gameObject.AddComponent<AvatarInbox>();
                inbox.watchDownloads = watchDownloadsForAvatars;
                inbox.extraFolder = extraAvatarFolder;
                inbox.OnAvatar += (id, p, img) => queue.ShowNow(id, p, img);
                inbox.OnBatch += LoadBatch;
                inbox.OnImage += (id, path) =>
                {
                    if (id != null) AttachImage(id, path);
                    else ShowImageNow(path, System.IO.Path.GetFileNameWithoutExtension(path)); // doar imaginea, fără JSON
                };
            }
            if (!string.IsNullOrEmpty(festivalOsServer))
            {
                // serverul demo al Mariei: rolul de moderator vine din header (doar local, nu în producție)
                var fos = gameObject.AddComponent<RemoteAvatarFeed>();
                fos.headerName = "X-Demo-User"; fos.headerValue = "unity-stage";
                fos.header2Name = "X-Demo-Role"; fos.header2Value = "moderator";
                fos.pollSeconds = 3f;
                fos.OnBatch += LoadBatch;
                fos.OnAvatar += (id, p, img) => queue.Enqueue(id, p, img);
                fos.url = festivalOsServer.TrimEnd('/') + "/api/submissions?status=live";
                fos.enabled = false; fos.enabled = true;
            }
            if (!string.IsNullOrEmpty(remoteFeedUrl))
            {
                var feed = gameObject.AddComponent<RemoteAvatarFeed>();
                feed.headerName = remoteHeaderName;
                feed.headerValue = remoteHeaderValue;
                feed.OnAvatar += (id, p, img) => queue.Enqueue(id, p, img);
                feed.OnBatch += LoadBatch;
                feed.url = remoteFeedUrl; // setat ultimul: OnEnable a rulat deja, deci pornim manual
                feed.enabled = false; feed.enabled = true;
            }

            hud = StageHUD.Create(this);
            hud.SetVisible(IsWeb ? showHudInWebBuild : showHudInEditor);

            // audio
            clip = music;
            if (!clip) clip = DemoBeatSynth.Create(demoBeatBpm, out clipSamples);
            if (IsWeb && startAudio == BeatSource.Microphone)
            {
                // browserele cer un click înainte de microfon: dansăm pe tempo-ul implicit până pagina cere StartMicrophone
                Clock.SetSource(BeatSource.Manual);
                Clock.SetManualBpm(demoBeatBpm);
                WebBridge.Notify("needsMicrophone", "{}");
            }
            else SetAudioMode(startAudio);

            heroHolo.GlitchBurst(1f, 0.6f);
            heroDance.TriggerReach(2);
        }

        // ================================================================== audio
        public void SetAudioMode(BeatSource s)
        {
            switch (s)
            {
                case BeatSource.Microphone:
                    Clock.StopMusic();
                    if (!mic.StartMic())
                    {
                        Debug.LogWarning("[RaveAvatar] Microfonul nu a pornit (permisiune sau niciun microfon). Pun piesa demo.");
                        PlayClip();
                    }
                    else Debug.Log("[RaveAvatar] Ascult microfonul. Pune o melodie lângă dispozitiv; robotul o prinde în ~5–8 s.");
                    break;
                case BeatSource.Manual:
                    mic.StopMic();
                    Clock.StopMusic();
                    Clock.SetSource(BeatSource.Manual);
                    break;
                default:
                    mic.StopMic();
                    PlayClip();
                    break;
            }
            analyzer.ResetAdaptation();
            heroDance.Restart();
        }

        void PlayClip()
        {
            if (clipSamples != null) Clock.PlayGenerated(clip, clipSamples, clip.frequency, demoBeatBpm);
            else Clock.PlayClip(clip, true);
        }

        // ================================================================== avatare
        /// <summary>Din pagină: now = true → apare imediat (persoana care tocmai și-a creat avatarul), altfel la coadă.</summary>
        /// <summary>Un lot FestivalOS (până la 10 persoane) înlocuiește coada; prima persoană apare imediat.</summary>
        public void LoadBatch(string batchId, List<AvatarJsonMapper.Result> avatars)
        {
            if (avatars == null || avatars.Count == 0) return;
            Debug.Log($"[RaveAvatar] Pe scenă: lotul „{batchId}”, {avatars.Count} persoane, câte {queue.intervalSeconds:0} s fiecare.");
            queue.Clear();
            foreach (var r in avatars)
            {
                queue.Enqueue(r.id, r.profile, r.imageUrl);
                images.Load(r.imageUrl, null);
            }
            WebBridge.Notify("batchLoaded", "{\"batchId\":" + WebBridge.Q(batchId) + ",\"count\":" + avatars.Count + "}");
        }

        public void ShowAvatarJson(string json, bool now)
        {
            object root = null;
            try { root = MiniJson.Parse(json); } catch { }
            if (FestivalSpecMapper.TryExpand(root, out var fos, out var batchId) && batchId != null) { LoadBatch(batchId, fos); return; }
            var r = AvatarJsonMapper.Map(json);
            if (r.matchedFields < 2 && string.IsNullOrEmpty(r.imageUrl))
            {
                Debug.LogWarning("[RaveAvatar] JSON primit, dar nu recunosc câmpuri de avatar:\n" + json);
                WebBridge.Notify("avatarRejected", "{\"reason\":\"unrecognized\"}");
                return;
            }
            Debug.Log($"[RaveAvatar] Avatar primit din aplicație: {r.profile.displayName}" + (string.IsNullOrEmpty(r.imageUrl) ? " (fără imagine)" : " (cu imagine)") + $"\n{r.report}");
            if (now) queue.ShowNow(r.id, r.profile, r.imageUrl);
            else { queue.Enqueue(r.id, r.profile, r.imageUrl); images.Load(r.imageUrl, null); }
        }

        public void EnqueueJsonArray(string jsonArray)
        {
            if (!(MiniJson.Parse(jsonArray) is List<object> list)) return;
            foreach (var item in list)
            {
                var r = AvatarJsonMapper.MapObject(item);
                if (r.matchedFields < 2 && string.IsNullOrEmpty(r.imageUrl)) continue;
                queue.Enqueue(r.id, r.profile, r.imageUrl);
                images.Load(r.imageUrl, null);
            }
        }

        /// <summary>Imaginea (PNG) unei persoane, trimisă separat de JSON: data URL, link sau cale de fișier.</summary>
        public void AttachImage(string id, string imageUrl)
        {
            if (string.IsNullOrEmpty(imageUrl)) return;
            queue.AttachImage(string.IsNullOrEmpty(id) ? "img_" + imageUrl.GetHashCode().ToString("x") : id, imageUrl, DemoPresets.Robot());
        }

        /// <summary>Arată imediat o persoană doar din imagine (fișier, link sau data URL); culorile se citesc din desen.</summary>
        public void ShowImageNow(string imageSource, string displayName)
        {
            var p = DemoPresets.Robot();
            p.displayName = string.IsNullOrEmpty(displayName) ? "Avatar" : displayName;
            queue.ShowNow("img_" + p.displayName.ToLowerInvariant(), p, imageSource);
        }

        /// <summary>Arată o intrare din coadă: robotul cu desenul persoanei transpus pe el (sau doar cu trăsăturile din JSON).</summary>
        void ShowEntry(AvatarQueue.Entry entry)
        {
            if (string.IsNullOrEmpty(entry.imageUrl)) { Swap(entry.profile, null); return; }
            if (images.TryGet(entry.imageUrl, out var ready)) { Swap(entry.profile, ready); return; }
            // imaginea se încarcă (de obicei câteva milisecunde); persoana de dinainte mai dansează până atunci
            images.Load(entry.imageUrl, tex =>
            {
                if (queue.Current != entry) return;   // între timp a venit rândul altcuiva
                Swap(entry.profile, tex);
                if (tex == null) WebBridge.Notify("imageFailed", "{\"id\":" + WebBridge.Q(entry.id) + "}");
            });
        }

        void Swap(AvatarProfile p, Texture2D image)
        {
            var target = p.Clone();
            if (swapCo != null) { StopCoroutine(swapCo); heroHolo.ResetFade(); }
            swapCo = StartCoroutine(SwapCo(target, image));
        }

        IEnumerator SwapCo(AvatarProfile target, Texture2D image)
        {
            yield return heroHolo.SwapRoutine(() =>
            {
                hero.Apply(target, image);
                onScreen = target;
                ApplyStageColors(target.ResolvedGlow);
            });
            swapCo = null;
        }

        // ================================================================== aspect
        public void SetBackground(Color c)
        {
            backgroundColor = c;
            if (sceneMode == SceneMode.RobotOnly) rig.SetBackground(c);
        }

        public void SetSkinStyle(CharacterBuilder.SkinStyle s)
        {
            skinStyle = s;
            heroHolo.GlitchBurst(1f, 0.4f);
            hero.SetSkinStyle(s);
            ApplyScreenForStyle();
        }

        /// <summary>Neon → Hologramă → Statuie → Neon.</summary>
        public void ToggleSkinStyle() => SetSkinStyle(
              skinStyle == CharacterBuilder.SkinStyle.Game ? CharacterBuilder.SkinStyle.Neon
            : skinStyle == CharacterBuilder.SkinStyle.Neon ? CharacterBuilder.SkinStyle.Hologram
            : skinStyle == CharacterBuilder.SkinStyle.Hologram ? CharacterBuilder.SkinStyle.CyberMarble
            : CharacterBuilder.SkinStyle.Game);

        // scenele vechi aveau Neon salvat: trecem o singură dată pe noul look implicit (Game)
        void OnValidate()
        {
            if (gameLookDefaultApplied) return;
            gameLookDefaultApplied = true;
            skinStyle = CharacterBuilder.SkinStyle.Game;
        }

        public void SetHudVisible(bool v) { if (hud) hud.SetVisible(v); }

        void PlaceHero(Vector3 pos, float scale)
        {
            hero.transform.SetPositionAndRotation(pos, Quaternion.identity);
            hero.transform.localScale = Vector3.one * scale;
        }

        void BuildFloorGlow()
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
            go.name = "FloorGlow";
            Destroy(go.GetComponent<Collider>());
            go.transform.SetParent(transform, false);
            go.transform.localPosition = new Vector3(0f, 0.01f, 0f);
            go.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            go.transform.localScale = new Vector3(3.2f, 3.2f, 1f);
            var r = go.GetComponent<Renderer>();
            r.sharedMaterial = RaveMaterials.AdditiveMat(new Color(0.5f, 0.6f, 0.9f), 0.35f, RaveMaterials.SoftDot);
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        void ApplyStageColors(Color glow)
        {
            if (stage == null) return;
            if (stage.lights) stage.lights.SetColor(glow);
            if (stage.lasers) stage.lasers.SetColors(glow);
        }

        void ApplyScreenForStyle()
        {
            if (stage == null || !stage.lights || !stage.lights.screenMaterial) return;
            bool statue = skinStyle == CharacterBuilder.SkinStyle.CyberMarble;
            stage.lights.screenMaterial.SetFloat("_Intensity", statue ? 0.55f : 1.3f);
            stage.lights.screenMaterial.SetFloat("_CenterDark", statue ? 0.75f : 0.35f);
        }

        // ================================================================== API folosit de HUD / taste
        public void SwapToPreset(int index)
        {
            var all = DemoPresets.All();
            var p = all[Mathf.Clamp(index, 0, all.Length - 1)];
            queue.ShowNow("preset_" + index, p);
        }

        public void SwapToMine() => queue.Advance();
        public void SwapToRobot() => Swap(DemoPresets.Robot(), null);
        public void ToggleReach() => heroDance.ToggleManualReach();
        public void TriggerReach(int bars) => heroDance.TriggerReach(bars);
        public void NextMove() => heroDance.NextMove();
        public void Tap() { mic.StopMic(); Clock.StopMusic(); Clock.Tap(); }
        public void NudgeBpm(float delta) => Clock.SetManualBpm(Clock.bpm + delta);
        public void Glitch() => heroHolo.GlitchBurst(1f, 0.5f);

        /// <summary>Microfon → piesa demo → manual → microfon.</summary>
        public void CycleSource()
        {
            switch (Clock.source)
            {
                case BeatSource.Microphone: SetAudioMode(BeatSource.AudioClip); break;
                case BeatSource.AudioClip: SetAudioMode(BeatSource.Manual); break;
                default: SetAudioMode(BeatSource.Microphone); break;
            }
        }

        // ================================================================== taste (pentru test în Unity)
        void Update()
        {
            if (Clock == null) return;
            if (KeyInput.Down(KeyCode.Alpha1)) SwapToPreset(0);
            if (KeyInput.Down(KeyCode.Alpha2)) SwapToPreset(1);
            if (KeyInput.Down(KeyCode.Alpha3)) SwapToPreset(2);
            if (KeyInput.Down(KeyCode.Alpha4)) SwapToMine();
            if (KeyInput.Down(KeyCode.R)) SwapToRobot();
            if (KeyInput.Down(KeyCode.Space)) ToggleReach();
            if (KeyInput.Down(KeyCode.N)) NextMove();
            if (KeyInput.Down(KeyCode.T)) Tap();
            if (KeyInput.Down(KeyCode.UpArrow)) NudgeBpm(1f);
            if (KeyInput.Down(KeyCode.DownArrow)) NudgeBpm(-1f);
            if (KeyInput.Down(KeyCode.M)) CycleSource();
            if (KeyInput.Down(KeyCode.G)) Glitch();
            if (KeyInput.Down(KeyCode.L)) ToggleSkinStyle();
            if (KeyInput.Down(KeyCode.H) && hud) hud.SetVisible(!hud.Visible);
            if (KeyInput.Down(KeyCode.D)) analyzer.ForceSection(MusicSection.Drop);
            if (KeyInput.Down(KeyCode.B)) analyzer.ForceSection(MusicSection.Breakdown);

            if (stage != null)
            {
                bool hype = heroDance.IsReaching;
                if (stage.lasers) stage.lasers.hype = hype;
                if (stage.crowd)
                {
                    stage.crowd.hype = hype || analyzer.Section == MusicSection.Breakdown;
                    stage.crowd.energy = analyzer.Section == MusicSection.Drop ? 1.3f : 0.3f + analyzer.Energy;
                }
            }
        }
    }
}
