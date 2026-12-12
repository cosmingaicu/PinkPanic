// RaveAvatar/CyberMarble — look-ul „statuie Anyma”: marmură albă cu vene, plăci sparte (Voronoi) care lasă să se vadă
// un material negru „cyber” cu circuite ce luminează pe beat, relief sculptat (păr, piele), rim light de la ecranul din spate,
// lumină principală de sus-față (configurabilă), dizolvare cu margine luminoasă la schimbarea avatarului.
// Folosește ACELEAȘI nume de parametri ca Hologram.shader (_GlowColor, _Pulse, _Glitch, _Fade, culori pe regiuni),
// deci HologramEffect și CharacterBuilder îl controlează fără modificări; comutarea e doar material.shader = ...
Shader "RaveAvatar/CyberMarble"
{
    Properties
    {
        _BaseColor ("Culoarea piesei (păr, glugă…)", Color) = (1,1,1,1)
        [MaterialToggle] _UseRegions ("Culori pe regiuni (vertex color)", Float) = 0
        _SkinColor ("Piele (R)", Color) = (0.87,0.68,0.55,1)
        _TopColor ("Hanorac (G)", Color) = (0.1,0.55,1,1)
        _BottomColor ("Pantaloni (B)", Color) = (0.05,0.05,0.1,1)
        _TintStrength ("Cât din culoarea aleasă intră în piatră", Range(0,1)) = 0.3

        _MarbleColor ("Marmură", Color) = (0.93,0.92,0.89,1)
        _VeinColor ("Vene", Color) = (0.40,0.41,0.46,1)
        _MarbleScale ("Scară marmură", Float) = 3
        _CrackScale ("Scară plăci / fisuri", Float) = 9
        _CrackAmount ("Cât e spart (0–1)", Range(0,1)) = 0.35
        _CyberColor ("Materialul de sub marmură", Color) = (0.02,0.02,0.025,1)

        [HDR] _GlowColor ("Glow fisuri / circuite", Color) = (0.3,0.9,1,1)
        _GlowIntensity ("Intensitate glow", Range(0,10)) = 2.5
        _CircuitIntensity ("Circuite în plăcile sparte", Range(0,3)) = 1
        _CircuitDensity ("Densitate circuite", Float) = 22
        _EmissiveBase ("Piesa emite lumină (vizor)", Range(0,4)) = 0

        _Bump ("Relief sculptat", Range(0,2)) = 0.25
        _BumpScale ("Scară relief", Float) = 18

        _KeyDir ("Direcția luminii principale (spre lumină)", Vector) = (0.35,0.85,0.55,0)
        _KeyColor ("Lumina principală", Color) = (1.25,1.2,1.12,1)
        _AmbientColor ("Lumină ambientală", Color) = (0.10,0.11,0.15,1)
        _RimPower ("Rim power", Range(0.5,8)) = 3
        _RimIntensity ("Rim intensity", Range(0,5)) = 1.2

        _UnitScale ("Scară obiect (din cod)", Float) = 1
        _Pulse ("Pulsație beat (din cod)", Range(0,1)) = 0
        _PulseStrength ("Putere pulsație", Range(0,3)) = 1
        _Glitch ("Glitch (din cod)", Range(0,1)) = 0
        _Fade ("Materializare (din cod)", Range(0,1)) = 1
        _UVFlow ("Lumină care curge pe fire (păr)", Range(0,3)) = 0
        _ProjTex ("Desenul avatarului (proiectat, din cod)", 2D) = "white" {}
        _ProjStrength ("Cât din desen se vede (din cod)", Range(0,1)) = 0
        _ProjVertexWeight ("Greutatea proiecției în alpha vertex (din cod)", Range(0,1)) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" "RenderPipeline"="UniversalPipeline" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            half4 _BaseColor;
            float _UseRegions;
            half4 _SkinColor, _TopColor, _BottomColor;
            float _TintStrength;
            half4 _MarbleColor, _VeinColor;
            float _MarbleScale, _CrackScale, _CrackAmount;
            half4 _CyberColor;
            half4 _GlowColor;
            float _GlowIntensity, _CircuitIntensity, _CircuitDensity, _EmissiveBase;
            float _Bump, _BumpScale;
            float4 _KeyDir;
            half4 _KeyColor, _AmbientColor;
            float _RimPower, _RimIntensity;
            float _UnitScale, _Pulse, _PulseStrength, _Glitch, _Fade, _UVFlow;
            float _ProjStrength, _ProjVertexWeight;
            float _Cull;
        CBUFFER_END

        TEXTURE2D(_ProjTex); SAMPLER(sampler_ProjTex);

        struct Attributes
        {
            float4 positionOS : POSITION;
            float3 normalOS   : NORMAL;
            float2 uv         : TEXCOORD0;
            float2 uv2        : TEXCOORD1;
            float4 color      : COLOR;
        };

        struct Varyings
        {
            float4 positionCS : SV_POSITION;
            float3 positionWS : TEXCOORD0;
            float3 normalWS   : TEXCOORD1;
            float3 positionOS : TEXCOORD2;
            float3 normalOS   : TEXCOORD3;
            float2 uv         : TEXCOORD4;
            float2 uv2        : TEXCOORD5;
            float4 color      : COLOR;
        };

        // ---------------------------------------------------------------- zgomot
        float Hash11(float p) { p = frac(p * 0.1031); p *= p + 33.33; p *= p + p; return frac(p); }
        float Hash13(float3 p) { p = frac(p * 0.1031); p += dot(p, p.zyx + 31.32); return frac((p.x + p.y) * p.z); }
        float Hash21(float2 p) { float3 p3 = frac(float3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return frac((p3.x + p3.y) * p3.z); }
        float3 Hash33(float3 p)
        {
            p = frac(p * float3(0.1031, 0.1030, 0.0973));
            p += dot(p, p.yxz + 33.33);
            return frac((p.xxy + p.yxx) * p.zyx);
        }

        float VNoise(float3 p)
        {
            float3 i = floor(p); float3 f = frac(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = lerp(Hash13(i), Hash13(i + float3(1,0,0)), f.x);
            float b = lerp(Hash13(i + float3(0,1,0)), Hash13(i + float3(1,1,0)), f.x);
            float c = lerp(Hash13(i + float3(0,0,1)), Hash13(i + float3(1,0,1)), f.x);
            float d = lerp(Hash13(i + float3(0,1,1)), Hash13(i + float3(1,1,1)), f.x);
            return lerp(lerp(a, b, f.y), lerp(c, d, f.y), f.z);
        }

        float Fbm(float3 p)
        {
            float s = 0.0, a = 0.5;
            for (int k = 0; k < 4; k++) { s += a * VNoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
            return s;
        }

        // x = distanța la cel mai apropiat punct, y = la al doilea, z = id-ul celulei (0..1)
        float3 Voronoi(float3 p)
        {
            float3 i = floor(p); float3 f = frac(p);
            float d1 = 8.0, d2 = 8.0; float id = 0.0;
            for (int z = -1; z <= 1; z++)
            for (int y = -1; y <= 1; y++)
            for (int x = -1; x <= 1; x++)
            {
                float3 g = float3(x, y, z);
                float3 o = Hash33(i + g);
                float3 r = g + o - f;
                float d = dot(r, r);
                if (d < d1) { d2 = d1; d1 = d; id = Hash13(i + g + 7.7); }
                else if (d < d2) { d2 = d; }
            }
            return float3(sqrt(d1), sqrt(d2), id);
        }

        float CircuitLayer(float2 uv, float seed)
        {
            float2 cell = floor(uv); float2 f = frac(uv);
            float h = Hash21(cell + seed);
            float w = 0.06;
            float lineH = step(abs(f.y - 0.5), w) * step(0.35, h);
            float lineV = step(abs(f.x - 0.5), w) * step(h, 0.6);
            float pad = step(max(abs(f.x - 0.5), abs(f.y - 0.5)), 0.14) * step(0.8, h);
            return saturate(lineH + lineV + pad);
        }

        float Circuit(float3 p, float3 n)
        {
            float3 an = abs(n);
            float2 uv = (an.x > an.y && an.x > an.z) ? p.zy : ((an.y > an.z) ? p.xz : p.xy);
            return saturate(CircuitLayer(uv, 0.0) + 0.5 * CircuitLayer(uv * 2.2 + 5.3, 11.0));
        }

        // ---------------------------------------------------------------- vertex (comun tuturor pașilor)
        float3 ApplyGlitch(float3 posOS)
        {
            if (_Glitch <= 0.001) return posOS;
            float t = floor(_Time.y * 24.0);
            float band = floor(posOS.y * _UnitScale * 14.0 + t * 0.37);
            float on = step(0.72, Hash11(band * 1.7 + t));
            float offs = (Hash11(band + t * 3.1) - 0.5) * on * _Glitch;
            posOS.x += offs * 0.12 / max(_UnitScale, 1e-4);
            return posOS;
        }

        Varyings Vert(Attributes v)
        {
            Varyings o;
            float3 pos = ApplyGlitch(v.positionOS.xyz);
            VertexPositionInputs pi = GetVertexPositionInputs(pos);
            o.positionCS = pi.positionCS;
            o.positionWS = pi.positionWS;
            o.normalWS = TransformObjectToWorldNormal(v.normalOS);
            o.positionOS = v.positionOS.xyz;
            o.normalOS = v.normalOS;
            o.uv = v.uv;
            o.uv2 = v.uv2;
            o.color = v.color;
            return o;
        }

        // dizolvare la schimbarea avatarului: întoarce cât de aproape e pixelul de margine (pentru glow)
        float DissolveClip(float3 posOS)
        {
            if (_Fade >= 0.999) return 0.0;
            float n = VNoise(posOS * _UnitScale * 9.0);
            float th = 1.0 - _Fade;
            clip(n - th);
            return 1.0 - smoothstep(0.0, 0.08, n - th);
        }
        ENDHLSL

        Pass
        {
            Name "CyberMarbleForward"
            Tags { "LightMode"="UniversalForward" }
            ZWrite On
            Cull [_Cull]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex Vert
            #pragma fragment Frag

            half4 Frag(Varyings i, FRONT_FACE_TYPE isFront : FRONT_FACE_SEMANTIC) : SV_Target
            {
                float edge = DissolveClip(i.positionOS);
                float3 p = i.positionOS * _UnitScale;

                // culoarea aleasă de persoană (piele / hanorac / pantaloni sau culoarea piesei)
                half3 region = _SkinColor.rgb * i.color.r + _TopColor.rgb * i.color.g + _BottomColor.rgb * i.color.b;
                half3 tint = lerp(_BaseColor.rgb, region, _UseRegions);
                if (_ProjStrength > 0.001)
                {
                    half4 proj = SAMPLE_TEXTURE2D(_ProjTex, sampler_ProjTex, i.uv2);
                    tint = lerp(tint, proj.rgb, saturate(_ProjStrength * proj.a * lerp(1.0, i.color.a, _ProjVertexWeight)));
                }

                // normală + relief sculptat (gradient de zgomot în spațiul obiectului)
                float3 N = normalize(i.normalWS) * IS_FRONT_VFACE(isFront, 1.0, -1.0);
                if (_Bump > 0.001)
                {
                    float3 q = p * _BumpScale;
                    float e = 0.15;
                    float n0 = Fbm(q);
                    float3 g = float3(Fbm(q + float3(e, 0, 0)) - n0, Fbm(q + float3(0, e, 0)) - n0, Fbm(q + float3(0, 0, e)) - n0) / e;
                    float3 gw = TransformObjectToWorldDir(g);
                    N = normalize(N - _Bump * 0.35 * (gw - dot(gw, N) * N));
                }

                // marmură cu vene
                float m = Fbm(p * _MarbleScale);
                float veins = abs(sin((p.x * 0.7 + p.y * 1.3 + p.z * 0.5) * _MarbleScale * 2.0 + m * 7.0));
                veins = pow(veins, 0.35);
                half3 marble = lerp(_VeinColor.rgb, _MarbleColor.rgb, veins) * (0.92 + 0.16 * VNoise(p * _MarbleScale * 6.0));
                marble *= lerp(half3(1, 1, 1), tint * 1.15, _TintStrength);

                // plăci sparte (Voronoi), grupate în „zone de fractură”
                float3 vor = Voronoi(p * _CrackScale);
                float cluster = smoothstep(0.35, 0.65, Fbm(p * 1.7 + 3.1));
                float broken = step(vor.z, _CrackAmount * (0.35 + 1.3 * cluster));
                float crackLine = (1.0 - smoothstep(0.0, 0.035, vor.y - vor.x)) * saturate(cluster * 1.5 + _CrackAmount);

                // lumină
                float3 L = normalize(_KeyDir.xyz);
                float3 V = normalize(GetCameraPositionWS() - i.positionWS);
                float3 H = normalize(L + V);
                float wrap = saturate((dot(N, L) + 0.35) / 1.35);
                float hemi = N.y * 0.5 + 0.5;
                half3 ambient = _AmbientColor.rgb * (0.6 + 0.8 * hemi);
                float spec = pow(saturate(dot(N, H)), 40.0);
                float fres = pow(1.0 - saturate(dot(N, V)), _RimPower);

                half3 marbleLit = marble * (ambient + _KeyColor.rgb * wrap) + spec * 0.18 * _KeyColor.rgb;
                half3 cyberLit = _CyberColor.rgb * (ambient + _KeyColor.rgb * wrap * 0.5) + pow(saturate(dot(N, H)), 90.0) * 0.7 * _KeyColor.rgb;

                half3 col = lerp(marbleLit, cyberLit, broken);
                col *= 1.0 - crackLine * 0.65 * (1.0 - broken);

                // emisie: circuite în plăcile sparte, fisuri, rim, piese luminoase
                float pulse = _Pulse * _PulseStrength;
                half3 glow = _GlowColor.rgb * _GlowIntensity;
                float circuit = Circuit(p * _CircuitDensity, i.normalOS);
                float flow = pow(frac(p.y * 1.2 - _Time.y * 0.6), 10.0);
                col += glow * circuit * broken * _CircuitIntensity * (0.05 + flow * 1.0 + pulse * 0.8);
                col += glow * crackLine * cluster * 0.25 * (0.3 + pulse);
                col += (glow * 0.12 + 0.08) * fres * _RimIntensity * 0.5 * (1.0 + pulse * 0.5);
                col += _BaseColor.rgb * _EmissiveBase * (1.0 + pulse);
                col += glow * edge * 3.0;
                col += glow * pow(frac(i.uv.y * 1.5 - _Time.y * 0.8), 8.0) * _UVFlow * (0.4 + pulse);

                return half4(col, 1.0);
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            Cull [_Cull]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex Vert
            #pragma fragment FragDepth
            half4 FragDepth(Varyings i) : SV_Target { DissolveClip(i.positionOS); return 0; }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull [_Cull]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex Vert
            #pragma fragment FragDepthNormals
            half4 FragDepthNormals(Varyings i) : SV_Target
            {
                DissolveClip(i.positionOS);
                return half4(normalize(i.normalWS), 0.0);
            }
            ENDHLSL
        }
    }
    FallBack Off
}
