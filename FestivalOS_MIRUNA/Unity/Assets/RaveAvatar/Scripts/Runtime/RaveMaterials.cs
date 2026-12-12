using UnityEngine;

namespace RaveAvatar
{
    /// <summary>Fabrica de materiale pentru scenă (create din cod, fără asset-uri .mat).</summary>
    public static class RaveMaterials
    {
        public static Shader Hologram, LED, Additive, Lit, Unlit;

        public static void Init(Shader holo, Shader led, Shader additive, Shader lit = null, Shader unlit = null)
        {
            Hologram = holo ? holo : Shader.Find("RaveAvatar/Hologram");
            LED = led ? led : Shader.Find("RaveAvatar/LEDScreen");
            Additive = additive ? additive : Shader.Find("RaveAvatar/AdditiveGlow");
            Lit = lit ? lit : Shader.Find("Universal Render Pipeline/Lit");
            Unlit = unlit ? unlit : Shader.Find("Universal Render Pipeline/Unlit");
        }

        public static Material AdditiveMat(Color c, float intensity = 1f, Texture tex = null, float softEdge = 0f)
        {
            var m = new Material(Additive) { name = "Additive" };
            m.SetColor("_TintColor", c);
            m.SetFloat("_Intensity", intensity);
            m.SetFloat("_SoftEdge", softEdge);
            if (tex) m.SetTexture("_MainTex", tex);
            return m;
        }

        public static Material UnlitMat(Color c)
        {
            var sh = Unlit ? Unlit : Shader.Find("Universal Render Pipeline/Unlit");
            var m = new Material(sh ? sh : Shader.Find("Sprites/Default")) { name = "Unlit", enableInstancing = true };
            m.SetColor("_BaseColor", c);
            m.color = c;
            return m;
        }

        public static Material LitMat(Color c, float smoothness = 0.5f, float metallic = 0f)
        {
            var sh = Lit ? Lit : Shader.Find("Universal Render Pipeline/Lit");
            if (!sh) return UnlitMat(c);
            var m = new Material(sh) { name = "Lit", enableInstancing = true };
            m.SetColor("_BaseColor", c);
            m.SetFloat("_Smoothness", smoothness);
            m.SetFloat("_Metallic", metallic);
            return m;
        }

        public static Material LEDMat(Color a, Color b, float intensity, Vector2 resolution)
        {
            var m = new Material(LED) { name = "LEDScreen" };
            m.SetColor("_ColorA", a);
            m.SetColor("_ColorB", b);
            m.SetFloat("_Intensity", intensity);
            m.SetVector("_Resolution", new Vector4(resolution.x, resolution.y, 0, 0));
            return m;
        }

        static Texture2D soft;
        /// <summary>Textură radială moale (pentru fum și halouri).</summary>
        public static Texture2D SoftDot
        {
            get
            {
                if (soft) return soft;
                const int n = 64;
                soft = new Texture2D(n, n, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, name = "SoftDot" };
                var px = new Color[n * n];
                for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(n / 2f, n / 2f)) / (n / 2f);
                    float a = Mathf.Pow(Mathf.Clamp01(1f - d), 2.2f);
                    px[y * n + x] = new Color(1, 1, 1, a);
                }
                soft.SetPixels(px);
                soft.Apply();
                return soft;
            }
        }

        public static GameObject Primitive(PrimitiveType type, string name, Transform parent, Vector3 pos, Vector3 scale, Material mat)
        {
            var go = GameObject.CreatePrimitive(type);
            go.name = name;
            var col = go.GetComponent<Collider>();
            if (col) Object.Destroy(col);
            go.transform.SetParent(parent, false);
            go.transform.localPosition = pos;
            go.transform.localScale = scale;
            var r = go.GetComponent<Renderer>();
            r.sharedMaterial = mat;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return go;
        }
    }
}
