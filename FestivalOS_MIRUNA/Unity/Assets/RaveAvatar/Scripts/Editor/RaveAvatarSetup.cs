using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace RaveAvatar.EditorTools
{
    /// <summary>
    /// Meniul Tools ▸ Rave Avatar. Face automat pașii repetitivi din Unity:
    ///  1. Animator Controller-ul comun (o stare per clip de dans, IK Pass bifat) + DanceLibrary.
    ///  2. Prefab-ul CharacterRoot (modelul de bază + Animator + CharacterBuilder + DanceController + HologramEffect).
    ///  3. Scena demo (camera + GameObject-ul App cu toate referințele completate) și o adaugă în Build Settings.
    /// </summary>
    public static class RaveAvatarSetup
    {
        const string Root = RaveAvatarImporter.Root;
        const string ControllerPath = Root + "Animation/RaveDance.controller";
        const string LibraryPath = Root + "Animation/DanceLibrary.asset";
        const string PrefabPath = Root + "Prefabs/CharacterRoot.prefab";
        const string ScenePath = Root + "Scenes/RaveAvatar.unity";

        [MenuItem("Tools/Rave Avatar/Setup complet (1 + 2 + 3)", priority = 0)]
        public static void SetupAll()
        {
            if (!BuildAnimator()) return;
            if (!BuildPrefab()) return;
            BuildScene();
        }

        // ------------------------------------------------------------------ 1
        [MenuItem("Tools/Rave Avatar/1. Construiește Animator + DanceLibrary", priority = 11)]
        public static bool BuildAnimator()
        {
            ConfigureDanceImports();
            var clips = FindDanceClips();
            if (clips.Count == 0)
            {
                EditorUtility.DisplayDialog("Rave Avatar",
                    $"Nu am găsit animații în {RaveAvatarImporter.AnimFolder}.\nPune acolo FBX-urile de dans descărcate de pe Mixamo.", "OK");
                return false;
            }
            EnsureFolder(Root + "Animation");

            var lib = AssetDatabase.LoadAssetAtPath<DanceLibrary>(LibraryPath);
            var previous = new Dictionary<AnimationClip, DanceMove>();
            if (lib != null)
            {
                foreach (var m in lib.moves)
                    if (m.clip != null) previous[m.clip] = m;
            }
            else
            {
                lib = ScriptableObject.CreateInstance<DanceLibrary>();
                AssetDatabase.CreateAsset(lib, LibraryPath);
            }

            if (AssetDatabase.LoadAssetAtPath<AnimatorController>(ControllerPath) != null)
                AssetDatabase.DeleteAsset(ControllerPath);
            var ctrl = AnimatorController.CreateAnimatorControllerAtPath(ControllerPath);
            var layers = ctrl.layers;
            layers[0].iKPass = true; // necesar pentru „mâinile spre public” și pentru DJ
            ctrl.layers = layers;
            var sm = ctrl.layers[0].stateMachine;

            lib.moves.Clear();
            var used = new HashSet<string>();
            var rawEnergy = new List<float>();
            var isNew = new List<bool>();
            for (int i = 0; i < clips.Count; i++)
            {
                var clip = clips[i];
                // numele stării = numele fișierului (clipurile Mixamo se numesc toate „mixamo.com”,
                // iar punctul din nume nu e permis în numele stărilor din Animator)
                string stateName = Path.GetFileNameWithoutExtension(AssetDatabase.GetAssetPath(clip)).Replace('.', ' ').Trim();
                if (string.IsNullOrEmpty(stateName)) stateName = clip.name.Replace('.', ' ');
                while (!used.Add(stateName)) stateName += " 2";
                var st = sm.AddState(stateName, new Vector3(320, 60 * i, 0));
                st.motion = clip;
                st.writeDefaultValues = true;
                if (i == 0) sm.defaultState = st;
                // varianta în oglindă: aceeași mișcare, stânga ↔ dreapta (diversitate gratis)
                var mirror = sm.AddState(stateName + "_M", new Vector3(620, 60 * i, 0));
                mirror.motion = clip;
                mirror.mirror = true;
                mirror.writeDefaultValues = true;

                if (!previous.TryGetValue(clip, out var move))
                    move = new DanceMove { beatsPerLoop = GuessBeatsPerLoop(clip.length), energy = 0.5f };
                move.stateName = stateName;
                move.clip = clip;
                lib.moves.Add(move);
                rawEnergy.Add(EstimateMotionEnergy(clip));
                isNew.Add(!previous.ContainsKey(clip));

                if (!clip.isHumanMotion)
                    Debug.LogWarning($"[RaveAvatar] Clipul '{clip.name}' nu e Humanoid. Verifică Rig ▸ Animation Type = Humanoid pe FBX.", clip);
            }

            // energia fiecărei mișcări (0 = cea mai calmă, 1 = cea mai energică), din viteza mușchilor în clip
            var sorted = new List<float>(rawEnergy); sorted.Sort();
            for (int i = 0; i < lib.moves.Count; i++)
            {
                if (!isNew[i]) continue; // păstrăm ce ai reglat tu
                int rank = sorted.IndexOf(rawEnergy[i]);
                lib.moves[i].energy = sorted.Count > 1 ? rank / (float)(sorted.Count - 1) : 0.5f;
            }

            EditorUtility.SetDirty(lib);
            EditorUtility.SetDirty(ctrl);
            AssetDatabase.SaveAssets();
            Debug.Log($"[RaveAvatar] Animator cu {clips.Count} mișcări: {ControllerPath}. Ajustează beatsPerLoop în {LibraryPath} dacă o mișcare pare decalată.");
            return true;
        }

        /// <summary>
        /// Repară setările de import ale dansurilor, indiferent cum au fost importate prima dată:
        /// Humanoid + Avatar creat din fișier, Loop Time/Pose, rădăcina „Bake Into Pose”, numele clipului = numele fișierului.
        /// </summary>
        static void ConfigureDanceImports()
        {
            var paths = new List<string>();
            foreach (var guid in AssetDatabase.FindAssets("t:Model", new[] { RaveAvatarImporter.AnimFolder }))
                paths.Add(AssetDatabase.GUIDToAssetPath(guid));
            int fixedCount = 0;
            foreach (var path in paths)
            {
                if (!(AssetImporter.GetAtPath(path) is ModelImporter mi)) continue;
                mi.animationType = ModelImporterAnimationType.Human;
                mi.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
                mi.importAnimation = true;
                mi.materialImportMode = ModelImporterMaterialImportMode.None;
                var clips = mi.clipAnimations != null && mi.clipAnimations.Length > 0 ? mi.clipAnimations : mi.defaultClipAnimations;
                string baseName = Path.GetFileNameWithoutExtension(path).Replace('.', ' ').Trim();
                for (int i = 0; i < clips.Length; i++)
                {
                    var c = clips[i];
                    c.name = clips.Length == 1 ? baseName : baseName + " " + (i + 1);
                    c.loopTime = true;
                    c.loopPose = true;
                    c.lockRootRotation = true;      c.keepOriginalOrientation = true;
                    c.lockRootHeightY = true;       c.keepOriginalPositionY = true;
                    c.lockRootPositionXZ = true;    c.keepOriginalPositionXZ = true;
                }
                mi.clipAnimations = clips;
                mi.SaveAndReimport();
                fixedCount++;
            }
            Debug.Log($"[RaveAvatar] Setări de import verificate pentru {fixedCount} fișiere de dans.");
        }

        static void EnsureModelReadable(string path)
        {
            if (AssetImporter.GetAtPath(path) is ModelImporter mi && !mi.isReadable)
            {
                mi.isReadable = true;
                mi.SaveAndReimport();
                Debug.Log("[RaveAvatar] Am activat Read/Write pe " + path);
            }
        }

        static List<AnimationClip> FindDanceClips()
        {
            var result = new List<AnimationClip>();
            var paths = new HashSet<string>();
            foreach (var guid in AssetDatabase.FindAssets("t:AnimationClip", new[] { RaveAvatarImporter.AnimFolder }))
                paths.Add(AssetDatabase.GUIDToAssetPath(guid));
            foreach (var path in paths.OrderBy(p => p))
                foreach (var o in AssetDatabase.LoadAllAssetsAtPath(path))
                    if (o is AnimationClip c && !c.name.StartsWith("__preview__") && !result.Contains(c))
                        result.Add(c);
            return result;
        }

        /// <summary>
        /// Cât de „energică” e o mișcare: viteza medie a curbelor de mușchi Humanoid (fără degete și rădăcină).
        /// Folosit ca dansul să aleagă mișcări calme în breakdown și explozive la drop.
        /// </summary>
        static float EstimateMotionEnergy(AnimationClip clip)
        {
            double sum = 0; int n = 0;
            const int steps = 60;
            foreach (var b in AnimationUtility.GetCurveBindings(clip))
            {
                if (b.type != typeof(Animator)) continue;
                string p = b.propertyName;
                if (p.StartsWith("Root") || p.StartsWith("Motion") || p.Contains("T.") || p.Contains("Q.")) continue;
                if (p.Contains("Thumb") || p.Contains("Index") || p.Contains("Middle") || p.Contains("Ring") || p.Contains("Little")) continue;
                var curve = AnimationUtility.GetEditorCurve(clip, b);
                if (curve == null) continue;
                float dt = Mathf.Max(clip.length, 0.1f) / steps;
                float prev = curve.Evaluate(0f);
                for (int i = 1; i <= steps; i++)
                {
                    float v = curve.Evaluate(i * dt);
                    sum += Mathf.Abs(v - prev) / dt;
                    prev = v;
                    n++;
                }
            }
            return n > 0 ? (float)(sum / n) : 0f;
        }

        /// <summary>Ghicește câte beat-uri are bucla (presupunând un tempo nativ în jur de 120 BPM).</summary>
        static int GuessBeatsPerLoop(float length)
        {
            int[] candidates = { 2, 4, 6, 8, 12, 16, 24, 32 };
            int best = Mathf.Max(2, Mathf.RoundToInt(length * 2f));
            float bestErr = float.MaxValue;
            foreach (int c in candidates)
            {
                float nativeBpm = c * 60f / Mathf.Max(0.1f, length);
                if (nativeBpm < 85f || nativeBpm > 165f) continue;
                float err = Mathf.Abs(Mathf.Log(nativeBpm / 120f));
                if (err < bestErr) { bestErr = err; best = c; }
            }
            return best;
        }

        // ------------------------------------------------------------------ 2
        [MenuItem("Tools/Rave Avatar/2. Creează prefab CharacterRoot", priority = 12)]
        public static bool BuildPrefab()
        {
            var model = FindBaseModel(out var avatar);
            if (model != null)
            {
                EnsureModelReadable(AssetDatabase.GetAssetPath(model));
                model = FindBaseModel(out avatar); // reîncărcat după reimport
            }
            if (model == null)
            {
                EditorUtility.DisplayDialog("Rave Avatar",
                    $"Nu am găsit un model Humanoid în {RaveAvatarImporter.ModelsFolder}.\nPune acolo Y Bot (Mixamo, FBX for Unity, T-pose).", "OK");
                return false;
            }
            var ctrl = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(ControllerPath);
            if (ctrl == null && BuildAnimator()) ctrl = AssetDatabase.LoadAssetAtPath<RuntimeAnimatorController>(ControllerPath);
            var lib = AssetDatabase.LoadAssetAtPath<DanceLibrary>(LibraryPath);

            var go = (GameObject)Object.Instantiate(model);
            go.name = "CharacterRoot";
            var anim = go.GetComponent<Animator>();
            if (anim == null) anim = go.AddComponent<Animator>();
            anim.avatar = avatar;
            anim.runtimeAnimatorController = ctrl;
            anim.applyRootMotion = false;
            anim.cullingMode = AnimatorCullingMode.AlwaysAnimate;

            var builder = go.AddComponent<CharacterBuilder>();
            builder.hologramShader = Shader.Find("RaveAvatar/Hologram");
            builder.statueShader = Shader.Find("RaveAvatar/CyberMarble");
            builder.neonShader = Shader.Find("RaveAvatar/NeonTwin");
            builder.gameShader = Shader.Find("RaveAvatar/GameToon");
            var dance = go.AddComponent<DanceController>();
            dance.library = lib;
            go.AddComponent<HologramEffect>();
            go.AddComponent<ProceduralGroove>();

            EnsureFolder(Root + "Prefabs");
            PrefabUtility.SaveAsPrefabAsset(go, PrefabPath);
            Object.DestroyImmediate(go);
            Debug.Log($"[RaveAvatar] Prefab creat: {PrefabPath}");
            return true;
        }

        static GameObject FindBaseModel(out Avatar avatar)
        {
            avatar = null;
            foreach (var guid in AssetDatabase.FindAssets("t:Model", new[] { RaveAvatarImporter.ModelsFolder }))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                foreach (var o in AssetDatabase.LoadAllAssetsAtPath(path))
                {
                    if (o is Avatar av && av.isHuman && av.isValid)
                    {
                        avatar = av;
                        return AssetDatabase.LoadAssetAtPath<GameObject>(path);
                    }
                }
            }
            return null;
        }

        // ------------------------------------------------------------------ 3
        [MenuItem("Tools/Rave Avatar/3. Creează scena demo", priority = 13)]
        public static void BuildScene()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            camGo.AddComponent<Camera>();
            camGo.AddComponent<AudioListener>();
            camGo.AddComponent<CameraRig>();
            camGo.transform.position = new Vector3(0, 1.7f, 30f);

            var app = new GameObject("App").AddComponent<AppController>();
            app.characterPrefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            app.danceLibrary = AssetDatabase.LoadAssetAtPath<DanceLibrary>(LibraryPath);
            app.hologramShader = Shader.Find("RaveAvatar/Hologram");
            app.ledShader = Shader.Find("RaveAvatar/LEDScreen");
            app.additiveShader = Shader.Find("RaveAvatar/AdditiveGlow");
            app.neonShader = Shader.Find("RaveAvatar/NeonTwin");
            app.litShader = Shader.Find("Universal Render Pipeline/Lit");
            app.unlitShader = Shader.Find("Universal Render Pipeline/Unlit");
            app.music = FindFirstAudioClip();

            EnsureFolder(Root + "Scenes");
            EditorSceneManager.SaveScene(scene, ScenePath);

            var list = EditorBuildSettings.scenes.ToList();
            if (!list.Any(s => s.path == ScenePath)) list.Insert(0, new EditorBuildSettingsScene(ScenePath, true));
            EditorBuildSettings.scenes = list.ToArray();

            Debug.Log($"[RaveAvatar] Scena demo: {ScenePath}. Apasă Play." +
                      (app.music ? $" Muzică: {app.music.name}" : " Fără melodie în Audio/ → se folosește beat-ul generat din cod."));
        }

        // ------------------------------------------------------------------ 4
        [MenuItem("Tools/Rave Avatar/4. Pregătește build-ul Web (pentru aplicație)", priority = 14)]
        /// <summary>Shaderele căutate din cod (Shader.Find) trebuie incluse explicit în build, altfel Unity le scoate.</summary>
        static void AlwaysIncludeShaders(params string[] names)
        {
            var assets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
            if (assets == null || assets.Length == 0) return;
            var so = new SerializedObject(assets[0]);
            var arr = so.FindProperty("m_AlwaysIncludedShaders");
            if (arr == null) return;
            foreach (var n in names)
            {
                var sh = Shader.Find(n);
                if (sh == null) continue;
                bool found = false;
                for (int i = 0; i < arr.arraySize; i++) if (arr.GetArrayElementAtIndex(i).objectReferenceValue == sh) { found = true; break; }
                if (found) continue;
                arr.InsertArrayElementAtIndex(arr.arraySize);
                arr.GetArrayElementAtIndex(arr.arraySize - 1).objectReferenceValue = sh;
            }
            so.ApplyModifiedProperties();
        }

        public static void PrepareWebBuild()
        {
            PlayerSettings.WebGL.template = "PROJECT:RaveAvatar";               // Assets/WebGLTemplates/RaveAvatar
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
            PlayerSettings.WebGL.decompressionFallback = true;                  // merge pe orice hosting, fără setări de server
            PlayerSettings.runInBackground = true;
            AlwaysIncludeShaders("RaveAvatar/GameToon", "RaveAvatar/NeonTwin", "RaveAvatar/Hologram", "RaveAvatar/CyberMarble",
                                 "RaveAvatar/LEDScreen", "RaveAvatar/AdditiveGlow");

            var list = EditorBuildSettings.scenes.ToList();
            if (AssetDatabase.LoadAssetAtPath<SceneAsset>(ScenePath) != null && !list.Any(sc => sc.path == ScenePath))
            {
                list.Insert(0, new EditorBuildSettingsScene(ScenePath, true));
                EditorBuildSettings.scenes = list.ToArray();
            }
            AssetDatabase.SaveAssets();
            EditorUtility.DisplayDialog("Rave Avatar – build Web",
                "Setările pentru Web sunt gata (template RaveAvatar, compresie Gzip cu fallback).\n\n" +
                "Acum: File ▸ Build Profiles ▸ Web ▸ Switch Platform (prima dată durează) ▸ Build.\n" +
                "Alege un folder gol numit „raveavatar”. Acel folder îl dai colegei pentru aplicație.", "OK");
        }

        // ------------------------------------------------------------------ 5
        [MenuItem("Tools/Rave Avatar/5. Testează un PNG de avatar (în Play)", priority = 15)]
        public static void TestAvatarImage()
        {
            if (!Application.isPlaying)
            {
                EditorUtility.DisplayDialog("Rave Avatar", "Apasă întâi Play, apoi alege din nou acest meniu.", "OK");
                return;
            }
            var app = Object.FindFirstObjectByType<AppController>();
            if (!app) { EditorUtility.DisplayDialog("Rave Avatar", "Nu găsesc AppController în scenă (rulează Setup complet).", "OK"); return; }
            string start = System.IO.Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.UserProfile), "Downloads");
            string path = EditorUtility.OpenFilePanel("Alege imaginea avatarului (PNG exportat din aplicație)", start, "png,jpg,jpeg");
            if (string.IsNullOrEmpty(path)) return;
            app.ShowImageNow(path, System.IO.Path.GetFileNameWithoutExtension(path));
        }

        static AudioClip FindFirstAudioClip()
        {
            foreach (var guid in AssetDatabase.FindAssets("t:AudioClip", new[] { RaveAvatarImporter.AudioFolder }))
                return AssetDatabase.LoadAssetAtPath<AudioClip>(AssetDatabase.GUIDToAssetPath(guid));
            return null;
        }

        static void EnsureFolder(string path)
        {
            path = path.TrimEnd('/');
            if (AssetDatabase.IsValidFolder(path)) return;
            string parent = Path.GetDirectoryName(path)?.Replace('\\', '/');
            if (!string.IsNullOrEmpty(parent) && !AssetDatabase.IsValidFolder(parent)) EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, Path.GetFileName(path));
        }
    }
}
