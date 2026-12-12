using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Construiește din cod scena de rave (prefab-ul „RaveStage” logic):
    /// podea, platformă, ecran LED uriaș în spate, truss, lasere, fum, lumini, cabina DJ,
    /// silueta DJ-ului (aceeași bază umanoidă, în negru) și publicul.
    /// Layout (metri): umanoidul uriaș în (0, 1.2, 0) cu fața spre +Z; publicul și camera pe +Z.
    /// </summary>
    public static class RaveStageBuilder
    {
        public const float StageHeight = 1.2f;
        public static readonly Vector3 HeroPosition = new Vector3(0f, StageHeight, 0f);

        public class StageRefs
        {
            public GameObject root;
            public StageLightsDriver lights;
            public LaserRig lasers;
            public CrowdController crowd;
            public DanceController dj;
            public Transform djLookTarget;
        }

        public static StageRefs Build(Transform parent, BeatClock clock, GameObject characterPrefab, DanceLibrary library, Color glow)
        {
            var refs = new StageRefs();
            var root = new GameObject("RaveStage").transform;
            root.SetParent(parent, false);
            refs.root = root.gameObject;

            var black = RaveMaterials.LitMat(new Color(0.015f, 0.015f, 0.02f), 0.85f, 0.2f);
            var truss = RaveMaterials.LitMat(new Color(0.08f, 0.08f, 0.09f), 0.6f, 0.8f);

            // podea + platformă
            RaveMaterials.Primitive(PrimitiveType.Plane, "Floor", root, Vector3.zero, new Vector3(14, 1, 14), black);
            RaveMaterials.Primitive(PrimitiveType.Cube, "StagePlatform", root, new Vector3(0, StageHeight * 0.5f, 2f), new Vector3(40, StageHeight, 16), black);

            // ecranul LED (52 x 29 m)
            var screen = RaveMaterials.Primitive(PrimitiveType.Quad, "LEDScreen", root, new Vector3(0, 15.2f, -5.5f), new Vector3(52, 29.25f, 1),
                RaveMaterials.LEDMat(glow, new Color(1f, 0.2f, 0.75f), 1.3f, new Vector2(208, 117)));
            screen.transform.localRotation = Quaternion.Euler(0, 180, 0); // fața quad-ului spre +Z (spre public)

            // truss în jurul ecranului
            RaveMaterials.Primitive(PrimitiveType.Cube, "TrussTop", root, new Vector3(0, 30.3f, -5.3f), new Vector3(56, 0.8f, 0.8f), truss);
            RaveMaterials.Primitive(PrimitiveType.Cube, "TrussL", root, new Vector3(-27.6f, 15.2f, -5.3f), new Vector3(0.8f, 30.4f, 0.8f), truss);
            RaveMaterials.Primitive(PrimitiveType.Cube, "TrussR", root, new Vector3(27.6f, 15.2f, -5.3f), new Vector3(0.8f, 30.4f, 0.8f), truss);

            // bandă LED pe marginea scenei
            var stripMat = RaveMaterials.AdditiveMat(glow, 2.5f);
            RaveMaterials.Primitive(PrimitiveType.Cube, "StageEdgeLED", root, new Vector3(0, StageHeight - 0.15f, 10.02f), new Vector3(40, 0.12f, 0.04f), stripMat);

            // cabina DJ (mică, în fața uriașului)
            var booth = new GameObject("DJBooth").transform;
            booth.SetParent(root, false);
            booth.localPosition = new Vector3(0, StageHeight, 7.5f);
            RaveMaterials.Primitive(PrimitiveType.Cube, "Desk", booth, new Vector3(0, 0.55f, 0), new Vector3(3.2f, 1.1f, 1.0f), black);
            var boothStrip = RaveMaterials.AdditiveMat(glow, 3f);
            RaveMaterials.Primitive(PrimitiveType.Cube, "DeskLED", booth, new Vector3(0, 0.95f, 0.51f), new Vector3(3.1f, 0.06f, 0.02f), boothStrip);
            var deckMat = RaveMaterials.LitMat(new Color(0.05f, 0.05f, 0.06f), 0.9f, 0.6f);
            RaveMaterials.Primitive(PrimitiveType.Cylinder, "DeckL", booth, new Vector3(-0.55f, 1.12f, -0.1f), new Vector3(0.4f, 0.02f, 0.4f), deckMat);
            RaveMaterials.Primitive(PrimitiveType.Cylinder, "DeckR", booth, new Vector3(0.55f, 1.12f, -0.1f), new Vector3(0.4f, 0.02f, 0.4f), deckMat);
            var handL = new GameObject("DJHandTargetL").transform; handL.SetParent(booth, false); handL.localPosition = new Vector3(-0.5f, 1.16f, -0.15f);
            var handR = new GameObject("DJHandTargetR").transform; handR.SetParent(booth, false); handR.localPosition = new Vector3(0.5f, 1.16f, -0.15f);
            var djLook = new GameObject("DJLook").transform; djLook.SetParent(booth, false); djLook.localPosition = new Vector3(0, 1.0f, 0.4f);
            refs.djLookTarget = djLook;

            // DJ-ul: aceeași bază umanoidă, transformată în siluetă
            if (characterPrefab)
            {
                var djGo = Object.Instantiate(characterPrefab, root);
                djGo.name = "DJ_Silhouette";
                djGo.transform.localPosition = new Vector3(0, StageHeight, 6.75f);
                djGo.transform.localRotation = Quaternion.identity;
                var djHolo = djGo.GetComponent<HologramEffect>();
                if (djHolo) { djHolo.enabled = false; Object.Destroy(djHolo); }
                var djBuilder = djGo.GetComponent<CharacterBuilder>();
                if (djBuilder)
                {
                    djBuilder.applyOnStart = false;
                    var djProfile = new AvatarProfile { displayName = "DJ", hairStyle = HairStyle.Short, glassesType = GlassesType.None };
                    djBuilder.Apply(djProfile);
                    djBuilder.MakeSilhouette(glow * 0.8f);
                }
                var dj = djGo.GetComponent<DanceController>();
                if (dj)
                {
                    dj.library = library;
                    dj.clock = clock;
                    dj.enableReach = false;
                    dj.leftHandTarget = handL;
                    dj.rightHandTarget = handR;
                    dj.lookTargetOverride = djLook;
                    dj.bounceAmount = 0.05f;
                    dj.barsPerMove = 8;
                    dj.randomOrder = true;
                    dj.music = MusicAnalyzer.Instance;
                    var djGroove = djGo.GetComponent<ProceduralGroove>();
                    if (!djGroove) djGroove = djGo.AddComponent<ProceduralGroove>();
                    djGroove.clock = clock;
                    djGroove.intensity = 1.3f;
                }
                refs.dj = dj;
            }

            // lasere
            var laserGo = new GameObject("Lasers");
            laserGo.transform.SetParent(root, false);
            refs.lasers = laserGo.AddComponent<LaserRig>();
            refs.lasers.clock = clock;
            refs.lasers.Build(glow);

            // fum
            BuildFog(root, glow);

            // lumini
            var lightsGo = new GameObject("Lights");
            lightsGo.transform.SetParent(root, false);
            refs.lights = lightsGo.AddComponent<StageLightsDriver>();
            refs.lights.clock = clock;
            refs.lights.screenMaterial = screen.GetComponent<Renderer>().sharedMaterial;
            refs.lights.stripMaterials = new[] { stripMat, boothStrip };
            refs.lights.BuildLights(glow);

            // public
            var crowdGo = new GameObject("Crowd");
            crowdGo.transform.SetParent(root, false);
            refs.crowd = crowdGo.AddComponent<CrowdController>();
            refs.crowd.clock = clock;
            refs.crowd.Build();

            return refs;
        }

        static void BuildFog(Transform root, Color glow)
        {
            var go = new GameObject("Fog");
            go.transform.SetParent(root, false);
            go.transform.localPosition = new Vector3(0, 3f, 8f);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

            var main = ps.main;
            main.duration = 10f;
            main.loop = true;
            main.prewarm = true;
            main.startLifetime = new ParticleSystem.MinMaxCurve(10f, 16f);
            main.startSpeed = new ParticleSystem.MinMaxCurve(0.1f, 0.4f);
            main.startSize = new ParticleSystem.MinMaxCurve(9f, 18f);
            main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            main.startColor = new Color(0.55f, 0.6f, 0.8f, 0.07f);
            main.maxParticles = 140;
            main.simulationSpace = ParticleSystemSimulationSpace.World;

            var emission = ps.emission;
            emission.rateOverTime = 10f;

            var shape = ps.shape;
            shape.shapeType = ParticleSystemShapeType.Box;
            shape.scale = new Vector3(60f, 5f, 34f);

            var rot = ps.rotationOverLifetime;
            rot.enabled = true;
            rot.z = new ParticleSystem.MinMaxCurve(-0.1f, 0.1f);

            var col = ps.colorOverLifetime;
            col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(1f, 0.3f), new GradientAlphaKey(1f, 0.7f), new GradientAlphaKey(0f, 1f) });
            col.color = g;

            var r = go.GetComponent<ParticleSystemRenderer>();
            r.material = RaveMaterials.AdditiveMat(Color.Lerp(Color.white, glow, 0.3f), 1f, RaveMaterials.SoftDot);
            r.renderMode = ParticleSystemRenderMode.Billboard;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            ps.Play();
        }

        /// <summary>„Camera” editorului de avatar: podea întunecată, inel luminos, un ecran mic în spate.</summary>
        public static GameObject BuildEditorRoom(Transform parent, Vector3 origin, Color glow)
        {
            var root = new GameObject("AvatarEditorRoom").transform;
            root.SetParent(parent, false);
            root.position = origin;
            RaveMaterials.Primitive(PrimitiveType.Cylinder, "Floor", root, new Vector3(0, -0.02f, 0), new Vector3(8, 0.02f, 8),
                RaveMaterials.LitMat(new Color(0.02f, 0.02f, 0.03f), 0.8f, 0.3f));

            var mb = new MeshBuilder();
            mb.AddTorus(Matrix4x4.identity, 0.9f, 0.015f, 64, 6);
            var ring = new GameObject("GlowRing");
            ring.transform.SetParent(root, false);
            ring.transform.localPosition = new Vector3(0, 0.01f, 0);
            ring.AddComponent<MeshFilter>().sharedMesh = mb.ToMesh("Ring");
            ring.AddComponent<MeshRenderer>().sharedMaterial = RaveMaterials.AdditiveMat(glow, 4f);

            var back = RaveMaterials.Primitive(PrimitiveType.Quad, "Backdrop", root, new Vector3(0, 2.2f, -3f), new Vector3(9, 5, 1),
                RaveMaterials.LEDMat(glow * 0.6f, new Color(0.6f, 0.2f, 1f) * 0.6f, 0.35f, new Vector2(90, 50)));
            back.transform.localRotation = Quaternion.Euler(0, 180, 0);

            var lightGo = new GameObject("KeyLight");
            lightGo.transform.SetParent(root, false);
            lightGo.transform.localPosition = new Vector3(0, 3f, 2f);
            var l = lightGo.AddComponent<Light>();
            l.type = LightType.Point; l.range = 8f; l.intensity = 1.5f; l.color = Color.Lerp(Color.white, glow, 0.4f);
            return root.gameObject;
        }
    }
}
