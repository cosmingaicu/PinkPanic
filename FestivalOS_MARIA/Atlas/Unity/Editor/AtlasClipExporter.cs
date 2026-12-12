#if UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEditor;
using UnityEngine.Playables;
using UnityEngine.Animations;
using System.Globalization;
using System.Text;

// Place in Assets/Editor. Assign an unposed, unoptimized Atlas_YBot FBX prefab.
public sealed class AtlasClipExporter : EditorWindow {
    GameObject avatar;
    AnimationClip clip;
    [MenuItem("Tools/FestivalOS/Export Atlas clip")]
    static void Open() { GetWindow<AtlasClipExporter>("Atlas motion"); }
    void OnGUI() {
        avatar = (GameObject)EditorGUILayout.ObjectField("Atlas FBX", avatar, typeof(GameObject), false);
        clip = (AnimationClip)EditorGUILayout.ObjectField("Clip", clip, typeof(AnimationClip), false);
        EditorGUILayout.HelpBox("Use the original Atlas_YBot FBX in T pose. Disable Optimize Game Objects. Export one in-place clip.", MessageType.Info);
        using (new EditorGUI.DisabledScope(!avatar || !clip)) {
            if (GUILayout.Button("Export .atlas.json")) {
                string path = EditorUtility.SaveFilePanel("Export motion", "", "show.atlas.json", "json");
                if (!String.IsNullOrEmpty(path)) {
                    try { Export(path); EditorUtility.DisplayDialog("FestivalOS", "Saved " + path, "OK"); }
                    catch (Exception ex) { EditorUtility.DisplayDialog("Atlas export",ex.Message,"OK"); Debug.LogException(ex); }
                }
            }
        }
    }
    static string Key(Transform t) { return t.name.Split(':').Last().Replace("mixamorig_", "").Replace("mixamorig", ""); }
    void Export(string path) {
        if (clip.length < .1f || clip.length > 180 || clip.legacy) throw new Exception("Choose a non-legacy clip between 0.1 and 180 seconds.");
        var copy = Instantiate(avatar);
        copy.hideFlags = HideFlags.HideAndDontSave;
        var graph = PlayableGraph.Create("Atlas bake");
        try {
            copy.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
            var animator = copy.GetComponentInChildren<Animator>();
            if (!animator || (clip.humanMotion && (!animator.avatar || !animator.avatar.isHuman || !animator.avatar.isValid)))
                throw new Exception("An Animator with a valid matching Avatar is required.");
            animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
            animator.applyRootMotion = false;
            var transforms = copy.GetComponentsInChildren<Transform>(true);
            Transform Find(string name) { return transforms.First(t => Key(t) == name); }
            var bones = Find("Hips").GetComponentsInChildren<Transform>(true);
            if (bones.Length < 51 || bones.Select(Key).Distinct().Count()!=bones.Length)
                throw new Exception("Use Atlas_YBot with bone optimization off.");
            // Build the glTF coordinate frame from the rest pose, including handedness.
            var x = (Find("LeftArm").position - Find("RightArm").position).normalized;
            var y = Vector3.up;
            var z = Vector3.Cross(x,y).normalized;
            if (Vector3.Dot(z, Find("LeftToeBase").position-Find("LeftFoot").position)<0) z=-z;
            var basis = Matrix4x4.identity;
            basis.SetColumn(0,x);basis.SetColumn(1,y);basis.SetColumn(2,z);
            basis.SetColumn(3,new Vector4(0,0,0,1));
            if (Mathf.Abs(basis.determinant)<.98f || Mathf.Abs(Find("Hips").position.y-.998f)>.04f)
                throw new Exception("Check T pose, vertical axis and scale (metres).");
            var inv = basis.inverse;
            var bind = bones.Select(b => b.worldToLocalMatrix * basis).ToArray();
            graph.SetTimeUpdateMode(DirectorUpdateMode.Manual);
            var output=AnimationPlayableOutput.Create(graph,"Pose",animator);
            var playable=AnimationClipPlayable.Create(graph,clip);
            playable.SetSpeed(0); playable.SetApplyFootIK(false);
            output.SetSourcePlayable(playable); graph.Play();
            int samples=Mathf.CeilToInt(clip.length*30f);
            var sb=new StringBuilder();
            var ci=CultureInfo.InvariantCulture;
            sb.Append("{\"format\":\"ATLAS1\",\"fps\":").Append((samples/clip.length).ToString("R",ci));
            sb.Append(",\"names\":[");
            for (int i=0;i<bones.Length;i++){
                string name=Key(bones[i]);
                if(name.Any(c=>!Char.IsLetterOrDigit(c)&&c!='_'))throw new Exception("Unexpected bone name "+name);
                if (i>0)sb.Append(',');
                sb.Append('"').Append(name).Append('"');
            }
            sb.Append("],\"frames\":[");
            bool motion=false;
            var initial = new Matrix4x4[bones.Length];
            for(int f=0;f<=samples;f++){
                playable.SetTime(Math.Min(clip.length-.00001,clip.length*(double)f/samples));
                graph.Evaluate(0);
                if(f>0)sb.Append(',');
                sb.Append('[');
                for(int i=0;i<bones.Length;i++){
                    var mat=inv*bones[i].localToWorldMatrix*bind[i];
                    if(f==0)initial[i]=mat;
                    if(Quaternion.Angle(initial[i].rotation,mat.rotation)>.1f)motion=true;
                    var q=mat.rotation.normalized;var p=mat.GetColumn(3);
                    if(i>0)sb.Append(',');
                    sb.Append(string.Join(",",new[]{q.x,q.y,q.z,q.w,p.x,p.y,p.z}.Select(v=>v.ToString("0.######",ci))));
                }
                sb.Append(']');
            }
            if(!motion)throw new Exception("The sampled skeleton did not move. Check the Avatar and clip bindings.");
            File.WriteAllText(path,sb.Append("]}").ToString(),new UTF8Encoding(false));
        } finally {
            if(graph.IsValid())graph.Destroy();
            DestroyImmediate(copy);
        }
    }
}
#endif
