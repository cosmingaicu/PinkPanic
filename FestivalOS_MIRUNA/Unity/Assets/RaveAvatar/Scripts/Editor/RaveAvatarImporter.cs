using System.IO;
using UnityEditor;
using UnityEngine;

namespace RaveAvatar.EditorTools
{
    /// <summary>
    /// Setări automate de import, doar pentru fișierele puse în folderele RaveAvatar:
    ///   Models/      → Rig = Humanoid, Avatar creat din model, fără materiale importate.
    ///   Animations/  → Rig = Humanoid (Avatar creat din fiecare fișier; descarcă dansurile „With Skin”),
    ///                  Loop Time + Loop Pose, rădăcina „Bake Into Pose” (dansează pe loc), numele clipului = numele fișierului.
    ///   Audio/       → Decompress On Load (necesar pentru detectarea BPM la pornire).
    /// Se aplică doar la primul import, ca să nu-ți suprascrie modificările manuale.
    /// </summary>
    public class RaveAvatarImporter : AssetPostprocessor
    {
        public const string Root = "Assets/RaveAvatar/";
        public const string ModelsFolder = Root + "Models";
        public const string AnimFolder = Root + "Animations";
        public const string AudioFolder = Root + "Audio";

        void OnPreprocessModel()
        {
            bool isModel = assetPath.StartsWith(ModelsFolder);
            bool isAnim = assetPath.StartsWith(AnimFolder);
            if (!isModel && !isAnim) return;
            if (!assetImporter.importSettingsMissing) return;

            var mi = (ModelImporter)assetImporter;
            mi.animationType = ModelImporterAnimationType.Human;
            mi.materialImportMode = ModelImporterMaterialImportMode.None;

            // Fiecare FBX își creează propriul Avatar Humanoid (dansurile se descarcă „With Skin”, deci au schelet).
            // Notă: copierea Avatar-ului de la Y Bot (sourceAvatar) din preprocesare dă „No human bone found”
            // la primul import, așa că nu o mai folosim.
            mi.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
            mi.importAnimation = isAnim;
            if (isModel) mi.isReadable = true; // necesar ca să colorăm hanoracul / pielea separat (vertex colors)
        }

        void OnPreprocessAnimation()
        {
            if (!assetPath.StartsWith(AnimFolder)) return;
            if (!assetImporter.importSettingsMissing) return;
            var mi = (ModelImporter)assetImporter;
            var clips = mi.defaultClipAnimations;
            if (clips == null || clips.Length == 0) return;
            string baseName = Path.GetFileNameWithoutExtension(assetPath);
            for (int i = 0; i < clips.Length; i++)
            {
                var c = clips[i];
                c.name = clips.Length == 1 ? baseName : baseName + "_" + i;
                c.loopTime = true;
                c.loopPose = true;
                c.lockRootRotation = true;      c.keepOriginalOrientation = true;
                c.lockRootHeightY = true;       c.keepOriginalPositionY = true;
                c.lockRootPositionXZ = true;    c.keepOriginalPositionXZ = true;
            }
            mi.clipAnimations = clips;
        }

        void OnPreprocessAudio()
        {
            if (!assetPath.StartsWith(AudioFolder)) return;
            if (!assetImporter.importSettingsMissing) return;
            var ai = (AudioImporter)assetImporter;
            var s = ai.defaultSampleSettings;
            s.loadType = AudioClipLoadType.DecompressOnLoad;
            ai.defaultSampleSettings = s;
        }

        public static Avatar FindBaseAvatar()
        {
            foreach (var guid in AssetDatabase.FindAssets("t:Avatar", new[] { ModelsFolder }))
            {
                var path = AssetDatabase.GUIDToAssetPath(guid);
                foreach (var o in AssetDatabase.LoadAllAssetsAtPath(path))
                    if (o is Avatar av && av.isHuman && av.isValid) return av;
            }
            return null;
        }
    }
}
