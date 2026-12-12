using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace RaveAvatar
{
    /// <summary>
    /// Aplică un AvatarProfile pe modelul umanoid de bază (același pentru toți).
    ///
    /// Ce face singur, fără configurare manuală:
    ///  • Împarte corpul în regiuni (piele / hanorac / pantaloni) după greutățile oaselor Humanoid
    ///    și le scrie în culoarea vertecșilor → shader-ul colorează hanoracul, pielea, pantalonii.
    ///  • Măsoară capul (din vertecșii legați de osul Head) și creează un „HeadSpace” atașat de os.
    ///  • Generează păr, ochelari, glugă și plăcuța feței (cu textură generată) în HeadSpace.
    ///  • Creează materialele holografice per instanță.
    /// Nimic din toate astea nu atinge scheletul: schimbarea caracterului = schimbare de skin.
    /// </summary>
    [RequireComponent(typeof(Animator))]
    [DefaultExecutionOrder(-50)]
    public class CharacterBuilder : MonoBehaviour
    {
        [Serializable] public class HairOverride { public HairStyle style; public GameObject prefab; }
        [Serializable] public class GlassesOverride { public GlassesType type; public GameObject prefab; }

        public enum SkinStyle { Hologram, CyberMarble, Neon, Game }   // valori noi doar la final

        public Shader hologramShader;
        [Tooltip("Shader-ul „statuie de marmură cyber” (look-ul Anyma).")]
        public Shader statueShader;
        [Tooltip("Shader-ul „neon” lizibil: suprafețe opace, duotone, contur neon (ca în referințele holografice).")]
        public Shader neonShader;
        [Tooltip("Shader-ul „personaj de joc”: culori reale, față desenată, contur, lumină moale.")]
        public Shader gameShader;
        [Tooltip("Neon = hologramă opacă cu contur (recomandat); Hologram = transparent aditiv; CyberMarble = statuie de marmură.")]
        public SkinStyle skinStyle = SkinStyle.Game;
        public AvatarProfile profile = new AvatarProfile();
        public bool applyOnStart = true;

        [Header("Ajustare cap (dacă piesele nu stau bine pe alt model)")]
        [Tooltip("Deplasare a centrului capului, în unități de cap (x, y, z).")]
        public Vector3 headCenterOffset = new Vector3(0f, 0.05f, 0f);
        [Tooltip("Multiplicator pentru dimensiunile capului măsurate automat.")]
        public Vector3 headSizeMultiplier = Vector3.one;
        public bool showHood = true;
        public bool showFacePlate = true;

        [Header("Opțional: mesh-uri făcute în Blender (au prioritate față de cele procedurale)")]
        [Tooltip("Prefab modelat în spațiul capului: origine = centrul capului, 1 unitate = jumătate din înălțimea capului, +Z = față.")]
        public List<HairOverride> hairOverrides = new List<HairOverride>();
        public List<GlassesOverride> glassesOverrides = new List<GlassesOverride>();

        public event Action<AvatarProfile> OnApplied;

        public Animator Animator { get; private set; }
        public Transform HeadSpace { get; private set; }
        public Vector3 HeadRadii { get; private set; } = new Vector3(0.7f, 1f, 0.85f);
        public float BodyHeight { get; private set; } = 1.8f; // în unități locale ale rădăcinii
        public IReadOnlyList<Material> AllMaterials => allMaterials;
        public IReadOnlyList<Renderer> AllRenderers => allRenderers;

        enum Region { Skin, Top, Bottom }

        Material bodyMat, hairMat, frameMat, lensMat, faceMat, hoodMat, accMat, metalMat;
        readonly List<Material> allMaterials = new List<Material>();
        readonly List<Renderer> allRenderers = new List<Renderer>();
        Transform hairSlot, glassesSlot, faceSlot, hoodSlot, beardSlot, accSlot, neckSlot;
        public Transform NeckSpace { get; private set; }
        Texture2D faceTex;
        readonly Dictionary<string, Mesh> meshCache = new Dictionary<string, Mesh>();
        [Tooltip("Păr din șuvițe 3D (recomandat). Dezactivat = formele simple vechi.")]
        public bool strandHair = true;
        readonly Dictionary<GlassesType, Mesh[]> glassesCache = new Dictionary<GlassesType, Mesh[]>();
        bool prepared;

        static readonly int IdBase = Shader.PropertyToID("_BaseColor");
        static readonly int IdSkin = Shader.PropertyToID("_SkinColor");
        static readonly int IdTop = Shader.PropertyToID("_TopColor");
        static readonly int IdBottom = Shader.PropertyToID("_BottomColor");
        static readonly int IdUseRegions = Shader.PropertyToID("_UseRegions");
        static readonly int IdUnitScale = Shader.PropertyToID("_UnitScale");
        static readonly int IdMinOpacity = Shader.PropertyToID("_MinOpacity");
        static readonly int IdCull = Shader.PropertyToID("_Cull");
        static readonly int IdMainTex = Shader.PropertyToID("_MainTex");
        static readonly int IdCircuit = Shader.PropertyToID("_CircuitIntensity");
        static readonly int IdTintStrength = Shader.PropertyToID("_TintStrength");
        static readonly int IdBump = Shader.PropertyToID("_Bump");
        static readonly int IdBumpScale = Shader.PropertyToID("_BumpScale");
        static readonly int IdCrackAmount = Shader.PropertyToID("_CrackAmount");
        static readonly int IdEmissiveBase = Shader.PropertyToID("_EmissiveBase");
        static readonly int IdUVFlow = Shader.PropertyToID("_UVFlow");
        static readonly int IdProjTex = Shader.PropertyToID("_ProjTex");
        static readonly int IdProjStrength = Shader.PropertyToID("_ProjStrength");
        static readonly int IdProjVertexWeight = Shader.PropertyToID("_ProjVertexWeight");
        static readonly int IdShoe = Shader.PropertyToID("_ShoeColor");
        static readonly int IdOutfitStyle = Shader.PropertyToID("_OutfitStyle");
        static readonly int IdAccent = Shader.PropertyToID("_AccentColor");

        void Awake() => Prepare();

        void Start()
        {
            if (applyOnStart) Apply(profile);
        }

        // ====================================================================== PREGĂTIRE (o singură dată)
        public void Prepare()
        {
            if (prepared) return;
            Animator = GetComponent<Animator>();
            if (Animator.avatar == null || !Animator.isHuman)
            {
                Debug.LogError($"[RaveAvatar] {name}: Animator-ul nu are un Avatar Humanoid valid. Setează Rig ▸ Animation Type = Humanoid pe FBX.", this);
                return;
            }
            if (hologramShader == null) hologramShader = Shader.Find("RaveAvatar/Hologram");
            if (statueShader == null) statueShader = Shader.Find("RaveAvatar/CyberMarble");
            if (neonShader == null) neonShader = Shader.Find("RaveAvatar/NeonTwin");
            if (gameShader == null) gameShader = Shader.Find("RaveAvatar/GameToon");
            if (hologramShader == null)
            {
                Debug.LogError("[RaveAvatar] Nu găsesc shader-ul RaveAvatar/Hologram. Verifică dacă proiectul folosește URP.", this);
                return;
            }

            Transform headBone = Animator.GetBoneTransform(HumanBodyBones.Head);
            var boneRegion = BuildBoneRegionMap(out HashSet<Transform> headBones);

            // Materialul corpului: unul pentru toate SkinnedMeshRenderer-ele modelului de bază
            bodyMat = NewMaterial("Body", CullMode.Back);
            bodyMat.SetFloat(IdUseRegions, 1f);

            Vector3 headMin = Vector3.one * float.MaxValue, headMax = Vector3.one * float.MinValue;
            float minY = float.MaxValue, maxY = float.MinValue;
            int headVerts = 0;
            float meshHeight = 0f;
            var baked = new Mesh();
            bool regionsOk = true;

            foreach (var smr in GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                if (smr.sharedMesh == null) continue;
                var mesh = Instantiate(smr.sharedMesh);
                mesh.name = smr.sharedMesh.name + "_Regions";
                var weights = mesh.boneWeights;
                var bones = smr.bones;
                var colors = new Color[mesh.vertexCount];
                var isHeadVert = new bool[mesh.vertexCount];

                for (int v = 0; v < colors.Length; v++)
                {
                    if (weights.Length != colors.Length) { colors[v] = new Color(0, 1, 0, 1); continue; }
                    var bw = weights[v];
                    Color c = Color.clear;
                    c += RegionColor(Resolve(bones, bw.boneIndex0, boneRegion)) * bw.weight0;
                    c += RegionColor(Resolve(bones, bw.boneIndex1, boneRegion)) * bw.weight1;
                    c += RegionColor(Resolve(bones, bw.boneIndex2, boneRegion)) * bw.weight2;
                    c += RegionColor(Resolve(bones, bw.boneIndex3, boneRegion)) * bw.weight3;
                    c.a = 1f;
                    colors[v] = c;

                    int dom = bw.boneIndex0; float dw = bw.weight0;
                    if (bw.weight1 > dw) { dom = bw.boneIndex1; dw = bw.weight1; }
                    if (bw.weight2 > dw) { dom = bw.boneIndex2; dw = bw.weight2; }
                    if (bw.weight3 > dw) { dom = bw.boneIndex3; }
                    isHeadVert[v] = dom >= 0 && dom < bones.Length && IsUnder(bones[dom], headBones);
                }
                if (mesh.isReadable)
                {
                    mesh.colors = colors;
                    smr.sharedMesh = mesh;
                }
                else
                {
                    regionsOk = false;
                    Destroy(mesh);
                    mesh = smr.sharedMesh;
                }
                meshHeight = Mathf.Max(meshHeight, mesh.bounds.size.y);

                // Poziția actuală a vertecșilor (T-pose la instanțiere) → măsurăm capul și înălțimea
                smr.BakeMesh(baked, true);
                var bv = baked.vertices;
                var bn = baked.normals;
                var toWorld = Matrix4x4.TRS(smr.transform.position, smr.transform.rotation, Vector3.one);
                var geo = new BodyGeo { smr = smr, mesh = mesh, colors = colors, head = isHeadVert,
                                        pos = new Vector3[bv.Length], nrm = new Vector3[bv.Length] };
                bodyGeo.Add(geo);
                for (int v = 0; v < bv.Length; v++)
                {
                    Vector3 local = transform.InverseTransformPoint(toWorld.MultiplyPoint3x4(bv[v]));
                    geo.pos[v] = local;
                    if (v < bn.Length) geo.nrm[v] = transform.InverseTransformDirection(smr.transform.rotation * bn[v]).normalized;
                    minY = Mathf.Min(minY, local.y); maxY = Mathf.Max(maxY, local.y);
                    if (v < isHeadVert.Length && isHeadVert[v])
                    {
                        headMin = Vector3.Min(headMin, local); headMax = Vector3.Max(headMax, local);
                        headVerts++;
                    }
                }

                var mats = new Material[smr.sharedMaterials.Length];
                for (int i = 0; i < mats.Length; i++) mats[i] = bodyMat;
                smr.sharedMaterials = mats;
                smr.updateWhenOffscreen = true;           // personajul uriaș + IK nu trebuie decupat greșit
                smr.shadowCastingMode = ShadowCastingMode.Off;
                smr.receiveShadows = false;
                allRenderers.Add(smr);
            }
            Destroy(baked);
            if (!regionsOk)
            {
                // fără Read/Write nu putem colora hanoracul separat de piele: tot corpul primește culoarea hainelor
                bodyMat.SetFloat(IdUseRegions, 0f);
                Debug.LogWarning("[RaveAvatar] Modelul nu are Read/Write activat, deci corpul are o singură culoare. " +
                                 "Rezolvare: selectează Y Bot ▸ tabul Model ▸ bifează Read/Write ▸ Apply (sau rulează din nou Setup complet).", this);
            }

            BodyHeight = maxY > minY ? maxY - minY : 1.8f;
            if (meshHeight < 1e-3f) meshHeight = 1f;
            bodyMat.SetFloat(IdUnitScale, 1f / meshHeight);

            // HeadSpace: centrul și dimensiunile capului, atașat de osul Head
            Vector3 center, ext;
            if (headVerts > 20)
            {
                center = (headMin + headMax) * 0.5f;
                ext = (headMax - headMin) * 0.5f;
            }
            else
            {
                // fallback: estimare din poziția osului
                Vector3 hb = transform.InverseTransformPoint(headBone.position);
                ext = new Vector3(0.075f, 0.12f, 0.1f) * (BodyHeight / 1.8f);
                center = hb + Vector3.up * ext.y * 0.8f;
                Debug.LogWarning("[RaveAvatar] Nu am găsit vertecși legați de cap; folosesc o estimare.", this);
            }
            ext = Vector3.Scale(ext, headSizeMultiplier);
            float unit = Mathf.Max(ext.y, 1e-4f);
            HeadRadii = new Vector3(ext.x / unit, 1f, ext.z / unit);
            center += Vector3.Scale(headCenterOffset, ext);
            headCenterLocal = center;
            headUnitLocal = unit;
            var lArm = Animator.GetBoneTransform(HumanBodyBones.LeftUpperArm);
            var rArm = Animator.GetBoneTransform(HumanBodyBones.RightUpperArm);
            if (lArm && rArm)
            {
                Vector3 l = transform.InverseTransformPoint(lArm.position), r = transform.InverseTransformPoint(rArm.position);
                shoulderHalfLocal = Mathf.Abs(r.x - l.x) * 0.5f;
                neckXLocal = (r.x + l.x) * 0.5f;
            }
            else { shoulderHalfLocal = BodyHeight * 0.11f; neckXLocal = center.x; }

            HeadSpace = new GameObject("HeadSpace").transform;
            HeadSpace.SetPositionAndRotation(transform.TransformPoint(center), transform.rotation);
            HeadSpace.SetParent(headBone, true);
            float parentScale = Mathf.Max(headBone.lossyScale.x, 1e-6f);
            float rootScale = transform.lossyScale.x;
            HeadSpace.localScale = Vector3.one * (unit * rootScale / parentScale);

            hairSlot = NewSlot("HairVariants");
            glassesSlot = NewSlot("Glasses");
            faceSlot = NewSlot("Face");
            hoodSlot = NewSlot("Hood");
            beardSlot = NewSlot("FacialHair");
            accSlot = NewSlot("Accessories");

            // spațiul gâtului (pentru lanț): legat de piept, ca să nu se clatine cu capul
            Transform chestBone = Animator.GetBoneTransform(HumanBodyBones.UpperChest);
            if (!chestBone) chestBone = Animator.GetBoneTransform(HumanBodyBones.Chest);
            Transform neckBone = Animator.GetBoneTransform(HumanBodyBones.Neck);
            if (chestBone)
            {
                NeckSpace = new GameObject("NeckSpace").transform;
                Vector3 neckPos = neckBone ? neckBone.position : headBone.position;
                NeckSpace.SetPositionAndRotation(neckPos, transform.rotation);
                NeckSpace.SetParent(chestBone, true);
                NeckSpace.localScale = Vector3.one * (unit * rootScale / Mathf.Max(chestBone.lossyScale.x, 1e-6f));
                neckSlot = new GameObject("Neck").transform;
                neckSlot.SetParent(NeckSpace, false);
            }

            hairMat = NewMaterial("Hair", CullMode.Off);
            frameMat = NewMaterial("GlassesFrame", CullMode.Off);
            lensMat = NewMaterial("GlassesLens", CullMode.Off);
            faceMat = NewMaterial("Face", CullMode.Back);
            hoodMat = NewMaterial("Hood", CullMode.Off);
            accMat = NewMaterial("Accessory", CullMode.Off);
            metalMat = NewMaterial("Metal", CullMode.Off);
            foreach (var m in new[] { hairMat, frameMat, lensMat, faceMat, hoodMat, accMat, metalMat }) m.SetFloat(IdUnitScale, 0.5f);
            hairMat.SetFloat(IdUVFlow, 1f); // lumina curge pe fire, de la rădăcină spre vârf
            faceMat.SetFloat(IdMinOpacity, 0.75f);  // ochii și pistruii trebuie să se vadă și în modul holo
            faceMat.SetFloat(IdCircuit, 0f);
            lensMat.SetFloat(IdMinOpacity, 0.5f);

            if (showHood) AddPart(hoodSlot, AvatarPartFactory.BuildHood(HeadRadii), hoodMat, "HoodMesh");
            if (showFacePlate) AddPart(faceSlot, AvatarPartFactory.BuildFacePlate(HeadRadii), faceMat, "FacePlate");
            ConfigureStatueParams();
            if (faceMat) faceMat.shader = hologramShader;
            if (faceSlot) faceSlot.gameObject.SetActive(showFacePlate);

            prepared = true;
        }

        // ====================================================================== APLICARE PROFIL (oricând, instant)
        public void Apply(AvatarProfile p) => Apply(p, null);

        /// <summary>
        /// Aplică profilul. Dacă primește și IMAGINEA avatarului (PNG din aplicație), o analizează și o „transpune” pe robot:
        /// fața și hanoracul desenate sunt proiectate pe cap și piept, iar părul (sau căciula) devine un volum 3D
        /// reconstruit din contur. Fără imagine (sau dacă analiza nu reușește) → piesele procedurale.
        /// </summary>
        public void Apply(AvatarProfile p, Texture2D image)
        {
            Prepare();
            if (!prepared || p == null) return;
            profile = p.Clone();

            AvatarImageLayout layout = null;
            if (image != null)
            {
                layout = AvatarImageAnalyzer.Analyze(image, p);
                Debug.Log("[RaveAvatar] Analiza imaginii avatarului: " + layout.report);
                if (!layout.ok) layout = null;
            }

            bodyMat.SetColor(IdSkin, p.skinTone);
            bodyMat.SetColor(IdTop, p.hoodieColor);
            bodyMat.SetColor(IdBottom, p.PantsColor);
            bodyMat.SetColor(IdBase, p.hoodieColor); // folosită doar dacă modelul nu are Read/Write
            hairMat.SetColor(IdBase, p.hairColor);
            hoodMat.SetColor(IdBase, p.hoodieColor);
            frameMat.SetColor(IdBase, new Color(0.12f, 0.12f, 0.14f));
            var lensCol = p.glassesType == GlassesType.Shades ? new Color(0.03f, 0.03f, 0.05f, 1f)
                        : p.glassesType == GlassesType.Visor ? p.ResolvedGlow
                        : new Color(0.7f, 0.9f, 1f, 0.35f);
            lensMat.SetColor(IdBase, lensCol);
            lensMat.SetFloat(IdEmissiveBase, p.glassesType == GlassesType.Visor ? 1.5f : 0f); // vizorul luminează și pe statuie

            faceTex = AvatarTextureGenerator.GenerateFaceTexture(p, faceTex);
            faceMat.SetTexture(IdMainTex, faceTex);
            faceMat.SetColor(IdBase, Color.white);

            accMat.SetColor(IdBase, p.ResolvedAccessory);
            metalMat.SetColor(IdBase, new Color(0.95f, 0.82f, 0.45f)); // auriu

            // look de joc: pantofi, tipul hainei, accentul hainei
            bool darkPants = p.PantsColor.grayscale < 0.35f;
            bodyMat.SetColor(IdShoe, darkPants ? new Color(0.94f, 0.94f, 0.96f) : new Color(0.08f, 0.07f, 0.1f));
            bodyMat.SetFloat(IdOutfitStyle, (float)p.outfitStyle);
            bodyMat.SetColor(IdAccent, p.ResolvedAccessory);

            if (layout != null)
            {
                ApplyImageProjection(image, layout);
                OnApplied?.Invoke(profile);
                return;
            }

            // mod procedural
            ImageMode = false;
            hairMat.SetTexture(IdMainTex, Texture2D.whiteTexture);
            hairMat.SetFloat(IdUVFlow, 1f);
            if (hoodSlot) hoodSlot.gameObject.SetActive(showHood && p.outfitStyle == OutfitStyle.Hoodie);
            if (faceSlot) faceSlot.gameObject.SetActive(false);   // fața e desenată direct pe cap (mai jos)
            ApplyFaceProjection(p);
            BuildHair(p.hairStyle, p.HatCoversHair);
            BuildGlasses(p.glassesType);
            BuildAccessories(p);

            OnApplied?.Invoke(profile);
        }

        // ====================================================================== IMAGINE → ROBOT (reconstrucție proprie)
        class BodyGeo
        {
            public SkinnedMeshRenderer smr;
            public Mesh mesh;
            public Vector3[] pos, nrm;   // în spațiul rădăcinii, în poza de repaus
            public bool[] head;
            public Color[] colors;
        }
        readonly List<BodyGeo> bodyGeo = new List<BodyGeo>();
        Mesh imageHairMesh;
        Vector3 headCenterLocal;
        float headUnitLocal = 0.1f, shoulderHalfLocal = 0.2f, neckXLocal;

        // spațiul capului (unități de cap) ↔ pixeli în imagine: fața desenată (bărbie → linia părului) ↔ fața robotului.
        // Robotul privește spre +Z, camera îl vede din față, deci +X al robotului apare în STÂNGA imaginii (oglindă).
        const float ChinY = -0.95f, HairlineY = 0.55f;
        static Vector2 HeadToImage(AvatarImageLayout L, Vector3 r, float x, float y)
        {
            float sx = r.x * 0.92f / L.faceHalfW;
            float sy = (HairlineY - ChinY) / Mathf.Max(1f, L.faceTopY - L.chinY);
            return new Vector2(L.faceCx - x / sx, L.chinY + (y - ChinY) / sy);
        }
        static float HeadYFromImage(AvatarImageLayout L, float py)
        {
            float sy = (HairlineY - ChinY) / Mathf.Max(1f, L.faceTopY - L.chinY);
            return ChinY + (py - L.chinY) * sy;
        }

        Texture2D gameFaceTex;

        /// <summary>
        /// Fața „de joc”: textura cu trăsăturile (ochi, sprâncene, gură, pistrui) proiectată din față pe capul robotului,
        /// prin UV2 + greutate în alpha-ul culorii de vertex (aceeași cale ca desenul din PNG). Fără plăcuță separată.
        /// </summary>
        void ApplyFaceProjection(AvatarProfile p)
        {
            gameFaceTex = AvatarTextureGenerator.GenerateGameFace(p, gameFaceTex);
            var r = HeadRadii;
            var uv2 = new List<Vector2>();
            foreach (var g in bodyGeo)
            {
                if (!g.mesh || !g.mesh.isReadable) continue;
                uv2.Clear();
                for (int v = 0; v < g.pos.Length; v++)
                {
                    bool isHead = v < g.head.Length && g.head[v];
                    Vector3 h = (g.pos[v] - headCenterLocal) / headUnitLocal;
                    // robotul privește spre +Z; +X al lui apare în stânga imaginii văzute din față
                    uv2.Add(new Vector2(0.5f - h.x / (2f * Mathf.Max(r.x, 0.1f)), 0.5f + h.y * 0.5f));
                    var c = g.colors[v];
                    c.a = isHead ? Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.1f, 0.5f, g.nrm[v].z)) : 0f;
                    g.colors[v] = c;
                }
                g.mesh.SetUVs(1, uv2);
                g.mesh.colors = g.colors;
            }
            bodyMat.SetTexture(IdProjTex, gameFaceTex);
            bodyMat.SetFloat(IdProjStrength, 1f);
            bodyMat.SetFloat(IdProjVertexWeight, 1f);
        }

        /// <summary>True când pe robot e desenul persoanei (din PNG), nu piesele procedurale.</summary>
        public bool ImageMode { get; private set; }

        void ApplyImageProjection(Texture2D image, AvatarImageLayout L)
        {
            ImageMode = true;
            var r = HeadRadii;
            // ---------- 1) fața + bustul desenat → proiectate pe corpul robotului (UV2 + greutate în alpha)
            float chinRootY = headCenterLocal.y + ChinY * headUnitLocal;
            float t = shoulderHalfLocal / Mathf.Max(1f, L.shoulderHalfW);   // unități rădăcină per pixel
            var uv2 = new List<Vector2>();
            foreach (var g in bodyGeo)
            {
                if (!g.mesh || !g.mesh.isReadable) continue;
                uv2.Clear();
                for (int v = 0; v < g.pos.Length; v++)
                {
                    Vector3 lp = g.pos[v];
                    bool isHead = v < g.head.Length && g.head[v];
                    Vector2 ip;
                    if (isHead)
                    {
                        Vector3 h = (lp - headCenterLocal) / headUnitLocal;
                        ip = HeadToImage(L, r, h.x, h.y);
                    }
                    else ip = new Vector2(L.faceCx - (lp.x - neckXLocal) / t, L.chinY + (lp.y - chinRootY) / t);
                    uv2.Add(new Vector2((ip.x + 0.5f) / L.W, (ip.y + 0.5f) / L.H));

                    float front = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(-0.05f, 0.4f, g.nrm[v].z));
                    int ix = Mathf.RoundToInt(ip.x), iy = Mathf.RoundToInt(ip.y);
                    bool inside = isHead ? (L.Head(ix, iy) || L.Fg(ix, iy)) : (L.Fg(ix, iy) && iy <= L.chinY + 2);
                    var c = g.colors[v];
                    c.a = inside ? front : 0f;
                    g.colors[v] = c;
                }
                g.mesh.SetUVs(1, uv2);
                g.mesh.colors = g.colors;
            }
            // brațele, mâinile și picioarele nu se văd în desen: le dăm culorile citite din el
            bodyMat.SetColor(IdSkin, L.skinColor);
            if (L.hasTopColor) { bodyMat.SetColor(IdTop, L.topColor); bodyMat.SetColor(IdBase, L.topColor); }
            bodyMat.SetTexture(IdProjTex, image);
            bodyMat.SetFloat(IdProjStrength, 1f);
            bodyMat.SetFloat(IdProjVertexWeight, 1f);

            // ---------- 2) părul / ce e pe cap → volum 3D reconstruit din contur
            Clear(hairSlot); Clear(glassesSlot); Clear(beardSlot); Clear(accSlot);
            if (neckSlot) Clear(neckSlot);
            if (hoodSlot) hoodSlot.gameObject.SetActive(false);   // gluga, fața, ochelarii vin din desen
            if (faceSlot) faceSlot.gameObject.SetActive(false);
            if (imageHairMesh) Destroy(imageHairMesh);
            var shell = imageHairMesh = BuildHairShell(L, r);
            if (shell != null)
            {
                hairMat.SetTexture(IdMainTex, image);
                hairMat.SetColor(IdBase, Color.white);
                hairMat.SetFloat(IdUVFlow, 0.4f);
                AddPart(hairSlot, shell, hairMat, "HairFromImage");
            }
        }

        /// <summary>Pixelii „din interiorul” părului pe fiecare rând (fără margini → fără culoare de piele/contur pe fire).</summary>
        static List<int>[] HairInterior(AvatarImageLayout L)
        {
            var rowsX = new List<int>[L.H];
            for (int y = 0; y < L.H; y++)
            {
                rowsX[y] = new List<int>();
                for (int x = 0; x < L.W; x++)
                {
                    if (!L.Hair(x, y)) continue;
                    bool inner = true;
                    for (int dy = -1; dy <= 1 && inner; dy++)
                        for (int dx = -1; dx <= 1; dx++)
                            if (!L.Hair(x + dx, y + dy)) { inner = false; break; }
                    if (inner) rowsX[y].Add(x);
                }
            }
            // păr foarte subțire (fără interior): folosim pixelii de păr simpli
            bool any = false; foreach (var r in rowsX) if (r.Count > 0) { any = true; break; }
            if (!any)
                for (int y = 0; y < L.H; y++) for (int x = 0; x < L.W; x++) if (L.Hair(x, y)) rowsX[y].Add(x);
            // doar pixelii cu culoarea „tipică” a părului (fără urechi, umbre sau accente care ar face dungi pe spate)
            Vector3 mean = Vector3.zero; int n = 0;
            for (int y = 0; y < L.H; y++) foreach (int x in rowsX[y]) { var c = L.px[y * L.W + x]; mean += new Vector3(c.r, c.g, c.b); n++; }
            if (n == 0) return rowsX;
            mean /= n;
            var typical = new List<int>[L.H]; int kept = 0;
            for (int y = 0; y < L.H; y++)
            {
                typical[y] = new List<int>();
                foreach (int x in rowsX[y])
                {
                    var c = L.px[y * L.W + x];
                    if ((new Vector3(c.r, c.g, c.b) - mean).magnitude < 0.15f) { typical[y].Add(x); kept++; }
                }
            }
            return kept > n * 0.25f ? typical : rowsX;
        }

        static Vector2 NearestHairPixel(List<int>[] rowsX, int iy, float x)
        {
            int H = rowsX.Length;
            for (int d = 0; d < H; d++)
                for (int k = 0; k < 2; k++)
                {
                    int yy = k == 0 ? iy + d : iy - d;
                    if (yy < 0 || yy >= H || rowsX[yy].Count == 0) continue;
                    int best = rowsX[yy][0];
                    foreach (int xx in rowsX[yy]) if (Mathf.Abs(xx - x) < Mathf.Abs(best - x)) best = xx;
                    return new Vector2(best, yy);
                }
            return new Vector2(x, iy);
        }

        /// <summary>
        /// Volum de păr dintr-o singură imagine din față: pentru fiecare rând al conturului, lățimea părului dă raza
        /// unui „inel” în jurul capului (nu mai mic decât capul). În față păstrăm doar punctele care cad pe păr în desen,
        /// deci fața rămâne liberă, iar breton/șuvițe laterale/păr lung apar exact cum au fost desenate.
        /// Spatele (care nu se vede în desen) e completat până la ceafă cu firele cele mai apropiate.
        /// Textura = desenul însuși, proiectat din față.
        /// </summary>
        Mesh BuildHairShell(AvatarImageLayout L, Vector3 r)
        {
            if (L.hairTopY <= L.hairBottomY) return null;
            var interior = HairInterior(L);
            // pentru spatele capului: cel mai lung segment continuu de păr dintr-un rând (fără să sărim peste frunte)
            int backRow = L.hairTopY, runA = Mathf.RoundToInt(L.faceCx), runB = runA, bestLen = -1;
            for (int y = 0; y < L.H; y++)
            {
                var xs = interior[y]; if (xs.Count == 0) continue;
                int a = xs[0];
                for (int k = 1; k <= xs.Count; k++)
                    if (k == xs.Count || xs[k] != xs[k - 1] + 1)
                    {
                        int b = xs[k - 1];
                        if (b - a > bestLen) { bestLen = b - a; backRow = y; runA = a; runB = b; }
                        if (k < xs.Count) a = xs[k];
                    }
            }
            float syImg = (HairlineY - ChinY) / Mathf.Max(1f, L.faceTopY - L.chinY);
            float napePy = L.chinY + (-0.35f - ChinY) / syImg;          // ceafa: cam la nivelul urechilor
            float bottomPy = Mathf.Max(0f, Mathf.Min(L.hairBottomY, napePy));
            int rows = Mathf.Clamp(Mathf.RoundToInt(L.hairTopY - bottomPy) + 1, 4, 64);
            const int A = 56;
            var verts = new List<Vector3>(); var uvs = new List<Vector2>(); var valid = new List<bool>();
            var rowHasHair = new bool[rows];
            for (int ri = 0; ri < rows; ri++)
            {
                float py = Mathf.Lerp(bottomPy, L.hairTopY, ri / (float)(rows - 1));
                int iy = Mathf.RoundToInt(py);
                float y = HeadYFromImage(L, py);
                int minX = int.MaxValue, maxX = int.MinValue;
                for (int x = 0; x < L.W; x++)
                {
                    if (!L.Hair(x, iy)) continue;
                    rowHasHair[ri] = true;
                    minX = Mathf.Min(minX, x); maxX = Mathf.Max(maxX, x);
                }
                float sx = r.x * 0.92f / L.faceHalfW;
                float hx = maxX >= minX ? Mathf.Max(L.faceCx - minX, maxX - L.faceCx) * sx : 0f;
                float ell = Mathf.Abs(y) < 1f ? r.x * Mathf.Sqrt(1f - y * y) : 0f;
                float rx = Mathf.Max(hx, ell * 1.08f, 0.05f);
                float rz = rx * (r.z / Mathf.Max(r.x, 1e-3f)) * 1.04f;
                if (Mathf.Abs(y) < 1f) rz = Mathf.Max(rz, r.z * Mathf.Sqrt(1f - y * y) * 1.08f);
                float zShift = y < -0.7f ? -r.z * 0.35f : 0f;           // părul lung cade în spatele gâtului
                bool hasHeadHair = rowHasHair[ri];
                for (int j = 0; j < A; j++)
                {
                    float phi = -Mathf.PI + 2f * Mathf.PI * j / A;
                    float x = Mathf.Sin(phi) * rx, z = Mathf.Cos(phi) * rz + zShift;
                    var ip = HeadToImage(L, r, x, y);
                    bool ok = hasHeadHair ? (Mathf.Cos(phi) <= 0.3f || L.HairNear(ip.x, py))
                                          : Mathf.Cos(phi) <= -0.15f;   // sub desen: doar spatele capului
                    verts.Add(new Vector3(x, y, z));
                    Vector2 uvPix = L.Hair(Mathf.RoundToInt(ip.x), iy) && Mathf.Cos(phi) > 0.3f
                        ? new Vector2(ip.x, py)
                        : Mathf.Cos(phi) < -0.2f
                            ? new Vector2(Mathf.Clamp(ip.x, runA, runB), backRow)     // spate: fire „trase” în jos
                            : NearestHairPixel(interior, Mathf.Clamp(iy, L.hairBottomY, L.hairTopY), ip.x);
                    uvs.Add(new Vector2((uvPix.x + 0.5f) / L.W, (uvPix.y + 0.5f) / L.H));
                    valid.Add(ok);
                }
            }
            var tris = new List<int>();
            for (int ri = 0; ri < rows - 1; ri++)
                for (int j = 0; j < A; j++)
                {
                    int a = ri * A + j, b = ri * A + (j + 1) % A, c = a + A, d = b + A;
                    if (valid[a] && valid[b] && valid[c] && valid[d]) { tris.Add(a); tris.Add(c); tris.Add(b); tris.Add(b); tris.Add(c); tris.Add(d); }
                }
            // calota de sus
            int top = (rows - 1) * A;
            if (rowHasHair[rows - 1])
            {
                var apex = verts[top]; apex = new Vector3(0f, apex.y + 0.04f, 0f);
                int ai = verts.Count;
                verts.Add(apex);
                var apix = NearestHairPixel(interior, L.hairTopY, L.faceCx);
                uvs.Add(new Vector2((apix.x + 0.5f) / L.W, (apix.y + 0.5f) / L.H));
                valid.Add(true);
                for (int j = 0; j < A; j++)
                {
                    int a = top + j, b = top + (j + 1) % A;
                    if (valid[a] && valid[b]) { tris.Add(ai); tris.Add(a); tris.Add(b); }
                }
            }
            if (tris.Count == 0) return null;
            var mesh = new Mesh { name = "HairFromImage" };
            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        Mesh Cached(string key, System.Func<Mesh> make)
        {
            if (!meshCache.TryGetValue(key, out var m)) meshCache[key] = m = make();
            return m;
        }

        void BuildAccessories(AvatarProfile p)
        {
            Clear(beardSlot);
            Clear(accSlot);
            if (neckSlot) Clear(neckSlot);
            var r = HeadRadii;
            var beard = Cached("beard_" + p.facialHair, () => HairStrandBuilder.BuildFacialHair(p.facialHair, r));
            if (beard) AddPart(beardSlot, beard, hairMat, "FacialHair");
            var hat = Cached("hat_" + p.headwear, () => AccessoryFactory.BuildHeadwear(p.headwear, r));
            if (hat) AddPart(accSlot, hat, accMat, "Headwear");
            if (p.headphones) AddPart(accSlot, Cached("headphones", () => AccessoryFactory.BuildHeadphones(r)), frameMat, "Headphones");
            if (p.earrings) AddPart(accSlot, Cached("earrings", () => AccessoryFactory.BuildEarrings(r)), metalMat, "Earrings");
            if (p.chain && neckSlot) AddPart(neckSlot, Cached("chain", () => AccessoryFactory.BuildChain(r)), metalMat, "Chain");
        }

        void BuildHair(HairStyle style, bool underHat = false)
        {
            Clear(hairSlot);
            var ov = hairOverrides.Find(o => o != null && o.style == style && o.prefab != null);
            if (ov != null) { SpawnOverride(ov.prefab, hairSlot, hairMat); return; }
            var mesh = strandHair
                ? Cached($"strands_{style}_{underHat}", () => HairStrandBuilder.BuildHair(style, HeadRadii, underHat))
                : Cached($"hair_{style}", () => AvatarPartFactory.BuildHair(style, HeadRadii));
            if (mesh != null) AddPart(hairSlot, mesh, hairMat, "Hair_" + style);
        }

        void BuildGlasses(GlassesType type)
        {
            Clear(glassesSlot);
            var ov = glassesOverrides.Find(o => o != null && o.type == type && o.prefab != null);
            if (ov != null) { SpawnOverride(ov.prefab, glassesSlot, frameMat); return; }
            if (!glassesCache.TryGetValue(type, out var meshes))
            {
                AvatarPartFactory.BuildGlasses(type, HeadRadii, out var frame, out var lens);
                glassesCache[type] = meshes = new[] { frame, lens };
            }
            if (meshes[0] != null) AddPart(glassesSlot, meshes[0], frameMat, "Frame");
            if (meshes[1] != null) AddPart(glassesSlot, meshes[1], lensMat, "Lens");
        }

        // ====================================================================== SILUETA (DJ)
        /// <summary>Transformă instanța într-o siluetă întunecată cu un rim subțire (pentru DJ).</summary>
        public void MakeSilhouette(Color rim)
        {
            Prepare();
            SetSkinStyle(SkinStyle.Hologram);
            foreach (var m in allMaterials)
            {
                m.SetColor(IdBase, Color.black);
                m.SetColor(IdSkin, Color.black); m.SetColor(IdTop, Color.black); m.SetColor(IdBottom, Color.black);
                m.SetFloat("_Opacity", 1f);
                m.SetColor("_GlowColor", rim);
                m.SetFloat("_GlowIntensity", 1.2f);
                m.SetFloat("_CircuitIntensity", 0f);
                m.SetFloat("_ScanIntensity", 0f);
                m.SetFloat("_RimIntensity", 1f);
                m.SetFloat("_RimPower", 4f);
            }
            if (faceSlot) faceSlot.gameObject.SetActive(false);
            if (glassesSlot) Clear(glassesSlot);
        }

        // ====================================================================== STIL: hologramă ↔ statuie
        Shader ShaderFor(SkinStyle s)
        {
            if (s == SkinStyle.CyberMarble && statueShader != null) return statueShader;
            if (s == SkinStyle.Neon && neonShader != null) return neonShader;
            if (s == SkinStyle.Game && gameShader != null) return gameShader;
            return hologramShader;
        }

        /// <summary>Comută instant între hologramă și statuie de marmură (aceleași materiale, alt shader).</summary>
        public void SetSkinStyle(SkinStyle s)
        {
            skinStyle = s;
            var sh = ShaderFor(s);
            foreach (var m in allMaterials)
            {
                if (!m) continue;
                if (m == faceMat) { m.shader = hologramShader; m.renderQueue = -1; continue; } // ochii holografici strălucesc și pe statuie
                if (m == lensMat && s == SkinStyle.Game) { m.shader = hologramShader; m.renderQueue = -1; continue; } // lentilele rămân transparente
                m.shader = sh;
                m.renderQueue = -1;
            }
            ConfigureStatueParams();
            if (faceSlot) faceSlot.gameObject.SetActive(false);   // fața e desenată direct pe cap
        }

        /// <summary>Parametri per piesă pentru statuie (ignorați de shader-ul hologramă).</summary>
        void ConfigureStatueParams()
        {
            if (bodyMat == null) return;
            // neon: culorile alese de persoană rămân vizibile (duotone mic), conturul mai fin la păr
            bodyMat.SetFloat("_Duotone", 0.35f);
            if (hairMat) { hairMat.SetFloat("_Duotone", 0.2f); hairMat.SetFloat("_OutlineWidth", skinStyle == SkinStyle.Game ? 0.35f : 0.25f); }
            bodyMat.SetFloat("_OutlineWidth", skinStyle == SkinStyle.Game ? 0.7f : 0.55f);
            foreach (var m in new[] { frameMat, lensMat, accMat, metalMat, hoodMat })
                if (m) { m.SetFloat("_Duotone", 0.15f); m.SetFloat("_OutlineWidth", 0.4f); }
            SetStatue(bodyMat, tint: 0.3f, bump: 0.25f, bumpScale: 18f, crack: 0.15f);
            SetStatue(hairMat, tint: 0.7f, bump: 1.3f, bumpScale: 9f, crack: 0.03f);   // păr sculptat, în culoarea aleasă
            SetStatue(hoodMat, tint: 0.5f, bump: 0.5f, bumpScale: 12f, crack: 0.12f);
            SetStatue(frameMat, tint: 1f, bump: 0f, bumpScale: 10f, crack: 0f);
            SetStatue(lensMat, tint: 1f, bump: 0f, bumpScale: 10f, crack: 0f);
            SetStatue(faceMat, tint: 0.3f, bump: 0f, bumpScale: 10f, crack: 0f);
            SetStatue(accMat, tint: 0.85f, bump: 0.3f, bumpScale: 14f, crack: 0f);
            SetStatue(metalMat, tint: 1f, bump: 0f, bumpScale: 10f, crack: 0f);
        }

        static void SetStatue(Material m, float tint, float bump, float bumpScale, float crack)
        {
            if (!m) return;
            m.SetFloat(IdTintStrength, tint);
            m.SetFloat(IdBump, bump);
            m.SetFloat(IdBumpScale, bumpScale);
            m.SetFloat(IdCrackAmount, crack);
        }

        // ====================================================================== utilitare
        Material NewMaterial(string label, CullMode cull)
        {
            var m = new Material(ShaderFor(skinStyle)) { name = $"{name}_{label}_Holo" };
            m.SetFloat(IdCull, (float)cull);
            m.renderQueue = -1; // coada implicită a shader-ului (Transparent la hologramă, Geometry la statuie)
            allMaterials.Add(m);
            return m;
        }

        Transform NewSlot(string slotName)
        {
            var t = new GameObject(slotName).transform;
            t.SetParent(HeadSpace, false);
            return t;
        }

        void AddPart(Transform parent, Mesh mesh, Material mat, string partName)
        {
            var go = new GameObject(partName);
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
            allRenderers.Add(mr);
        }

        void SpawnOverride(GameObject prefab, Transform parent, Material mat)
        {
            var go = Instantiate(prefab, parent, false);
            foreach (var r in go.GetComponentsInChildren<Renderer>())
            {
                var mats = new Material[r.sharedMaterials.Length];
                for (int i = 0; i < mats.Length; i++) mats[i] = mat;
                r.sharedMaterials = mats;
                r.shadowCastingMode = ShadowCastingMode.Off;
                allRenderers.Add(r);
            }
        }

        void Clear(Transform slot)
        {
            if (!slot) return;
            for (int i = slot.childCount - 1; i >= 0; i--)
            {
                var child = slot.GetChild(i);
                foreach (var r in child.GetComponentsInChildren<Renderer>(true)) allRenderers.Remove(r);
                Destroy(child.gameObject);
            }
        }

        static Color RegionColor(Region r) =>
            r == Region.Skin ? new Color(1, 0, 0, 0) : r == Region.Top ? new Color(0, 1, 0, 0) : new Color(0, 0, 1, 0);

        Dictionary<Transform, Region> BuildBoneRegionMap(out HashSet<Transform> headBones)
        {
            var map = new Dictionary<Transform, Region>();
            headBones = new HashSet<Transform>();
            for (int i = 0; i < (int)HumanBodyBones.LastBone; i++)
            {
                var hb = (HumanBodyBones)i;
                var t = Animator.GetBoneTransform(hb);
                if (t == null) continue;
                map[t] = RegionOf(hb);
                if (hb == HumanBodyBones.Head || hb == HumanBodyBones.Jaw ||
                    hb == HumanBodyBones.LeftEye || hb == HumanBodyBones.RightEye)
                    headBones.Add(t);
            }
            return map;
        }

        static Region RegionOf(HumanBodyBones hb)
        {
            string n = hb.ToString();
            if (hb == HumanBodyBones.Head || hb == HumanBodyBones.Neck || hb == HumanBodyBones.Jaw ||
                hb == HumanBodyBones.LeftEye || hb == HumanBodyBones.RightEye ||
                hb == HumanBodyBones.LeftHand || hb == HumanBodyBones.RightHand ||
                n.Contains("Thumb") || n.Contains("Index") || n.Contains("Middle") || n.Contains("Ring") || n.Contains("Little"))
                return Region.Skin;
            if (hb == HumanBodyBones.Hips || n.Contains("Leg") || n.Contains("Foot") || n.Contains("Toes"))
                return Region.Bottom;
            return Region.Top; // coloană, piept, umeri, brațe → hanorac
        }

        readonly Dictionary<Transform, Region> resolvedCache = new Dictionary<Transform, Region>();

        Region Resolve(Transform[] bones, int index, Dictionary<Transform, Region> map)
        {
            if (index < 0 || index >= bones.Length || bones[index] == null) return Region.Top;
            var t = bones[index];
            if (resolvedCache.TryGetValue(t, out var r)) return r;
            var cur = t;
            r = Region.Top;
            while (cur != null && cur != transform)
            {
                if (map.TryGetValue(cur, out r)) break;
                cur = cur.parent;
                r = Region.Top;
            }
            resolvedCache[t] = r;
            return r;
        }

        static bool IsUnder(Transform t, HashSet<Transform> set)
        {
            for (var cur = t; cur != null; cur = cur.parent)
                if (set.Contains(cur)) return true;
            return false;
        }

        void OnDestroy()
        {
            foreach (var m in allMaterials) if (m) Destroy(m);
            if (faceTex) Destroy(faceTex);
            if (gameFaceTex) Destroy(gameFaceTex);
        }
    }
}
