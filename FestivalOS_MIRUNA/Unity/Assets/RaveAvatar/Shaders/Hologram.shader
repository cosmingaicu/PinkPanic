// RaveAvatar/Hologram — shader URP pentru look-ul „Anyma”:
// rim light (fresnel), linii de circuit procedurale, energie care urcă pe corp, scanlines,
// transparență parțială, pulsație pe beat, glitch pe vertecși.
// Un singur shader pentru tot: corp (culori pe regiuni din vertex color), păr, ochelari, față (textură).
// _Opacity: 0 = hologramă aditivă pură, 1 = solid (folosit în editorul de avatar și pentru silueta DJ-ului).
Shader "RaveAvatar/Hologram"
{
    Properties
    {
        _MainTex ("Textură (față)", 2D) = "white" {}
        _BaseColor ("Culoare de bază", Color) = (1,1,1,1)
        [MaterialToggle] _UseRegions ("Culori pe regiuni (vertex color)", Float) = 0
        _SkinColor ("Piele (R)", Color) = (0.87,0.68,0.55,1)
        _TopColor ("Hanorac (G)", Color) = (0.1,0.55,1,1)
        _BottomColor ("Pantaloni (B)", Color) = (0.05,0.05,0.1,1)

        [HDR] _GlowColor ("Culoare glow", Color) = (0.2,0.9,1,1)
        _GlowIntensity ("Intensitate glow", Range(0,10)) = 2.5
        _Opacity ("Opacitate (0 holo – 1 solid)", Range(0,1)) = 0.25
        _MinOpacity ("Opacitate minimă (per material)", Range(0,1)) = 0
        _BaseHoloMix ("Culoarea de bază vizibilă în holo", Range(0,1)) = 0.45

        _RimPower ("Rim power", Range(0.5,8)) = 2.5
        _RimIntensity ("Rim intensity", Range(0,5)) = 1.6
        _UnitScale ("Scară obiect (setată din cod)", Float) = 1
        _CircuitDensity ("Densitate circuite", Float) = 14
        _CircuitIntensity ("Intensitate circuite", Range(0,3)) = 0.9
        _FlowSpeed ("Viteza energiei", Float) = 0.6
        _ScanDensity ("Densitate scanlines", Float) = 220
        _ScanSpeed ("Viteză scanlines", Float) = 1.5
        _ScanIntensity ("Intensitate scanlines", Range(0,1)) = 0.25

        _Pulse ("Pulsație beat (din cod)", Range(0,1)) = 0
        _PulseStrength ("Putere pulsație", Range(0,3)) = 1
        _Glitch ("Glitch (din cod)", Range(0,1)) = 0
        _Flicker ("Flicker", Range(0,1)) = 0.05
        _Fade ("Fade (swap, din cod)", Range(0,1)) = 1
        _UVFlow ("Lumină care curge pe fire (păr)", Range(0,3)) = 0
        _ProjTex ("Desenul avatarului (proiectat, din cod)", 2D) = "white" {}
        _ProjStrength ("Cât din desen se vede (din cod)", Range(0,1)) = 0
        _ProjVertexWeight ("Greutatea proiecției în alpha vertex (din cod)", Range(0,1)) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _BaseColor;
            float _UseRegions;
            half4 _SkinColor, _TopColor, _BottomColor;
            half4 _GlowColor;
            float _GlowIntensity, _Opacity, _MinOpacity, _BaseHoloMix;
            float _RimPower, _RimIntensity;
            float _UnitScale, _CircuitDensity, _CircuitIntensity, _FlowSpeed;
            float _ScanDensity, _ScanSpeed, _ScanIntensity;
            float _Pulse, _PulseStrength, _Glitch, _Flicker, _Fade, _UVFlow;
            float _ProjStrength, _ProjVertexWeight;
            float _Cull;
        CBUFFER_END

        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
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
            float2 uv         : TEXCOORD0;
            float3 positionWS : TEXCOORD1;
            float3 normalWS   : TEXCOORD2;
            float3 positionOS : TEXCOORD3;
            float3 normalOS   : TEXCOORD4;
            float4 screenPos  : TEXCOORD5;
            float2 uv2        : TEXCOORD6;
            float4 color      : COLOR;
        };

        float Hash11(float p) { p = frac(p * 0.1031); p *= p + 33.33; p *= p + p; return frac(p); }
        float Hash21(float2 p) { float3 p3 = frac(float3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return frac((p3.x + p3.y) * p3.z); }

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
            o.uv = TRANSFORM_TEX(v.uv, _MainTex);
            o.screenPos = pi.positionNDC;
            o.uv2 = v.uv2;
            o.color = v.color;
            return o;
        }

        // linii de circuit în spațiul obiectului (nu „alunecă” pe corp când dansează)
        float CircuitLayer(float2 uv, float seed)
        {
            float2 cell = floor(uv);
            float2 f = frac(uv);
            float h = Hash21(cell + seed);
            float w = 0.055;
            float lineH = step(abs(f.y - 0.5), w) * step(0.35, h);
            float lineV = step(abs(f.x - 0.5), w) * step(h, 0.6);
            float pad = step(max(abs(f.x - 0.5), abs(f.y - 0.5)), 0.13) * step(0.82, h);
            return saturate(lineH + lineV + pad);
        }

        float Circuit(float3 p, float3 n)
        {
            float3 an = abs(n);
            float2 uv = (an.x > an.y && an.x > an.z) ? p.zy : ((an.y > an.z) ? p.xz : p.xy);
            return saturate(CircuitLayer(uv, 0.0) + 0.6 * CircuitLayer(uv * 2.3 + 7.1, 13.0));
        }
        ENDHLSL

        // Pas 1: doar adâncime, ca hologramele să nu se vadă „prin ele însele”.
        Pass
        {
            Name "HoloDepth"
            Tags { "LightMode"="SRPDefaultUnlit" }
            ZWrite On
            ColorMask 0
            Cull [_Cull]

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment FragDepth
            half4 FragDepth(Varyings i) : SV_Target { return 0; }
            ENDHLSL
        }

        // Pas 2: culoarea, cu alpha premultiplicat (aditiv când _Opacity = 0, solid când = 1).
        Pass
        {
            Name "HoloForward"
            Tags { "LightMode"="UniversalForward" }
            ZWrite Off
            ZTest LEqual
            Blend One OneMinusSrcAlpha
            Cull [_Cull]

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex Vert
            #pragma fragment Frag

            half4 Frag(Varyings i, FRONT_FACE_TYPE isFront : FRONT_FACE_SEMANTIC) : SV_Target
            {
                half4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                half3 region = _SkinColor.rgb * i.color.r + _TopColor.rgb * i.color.g + _BottomColor.rgb * i.color.b;
                half3 baseCol = lerp(_BaseColor.rgb, region, _UseRegions) * tex.rgb;
                if (_ProjStrength > 0.001)
                {
                    half4 proj = SAMPLE_TEXTURE2D(_ProjTex, sampler_ProjTex, i.uv2);
                    baseCol = lerp(baseCol, proj.rgb, saturate(_ProjStrength * proj.a * lerp(1.0, i.color.a, _ProjVertexWeight)));
                }
                float texA = tex.a * _BaseColor.a;

                float3 N = normalize(i.normalWS) * IS_FRONT_VFACE(isFront, 1.0, -1.0);
                float3 V = normalize(GetCameraPositionWS() - i.positionWS);
                float fres = pow(1.0 - saturate(dot(N, V)), _RimPower);

                // inele fine de scanare (în loc de circuitele groase) + banda care urcă
                float ry = i.positionOS.y * _UnitScale * 45.0;
                float rw = fwidth(ry);
                float circuit = smoothstep(0.5 - 0.04 - rw, 0.5 - 0.04 + rw * 0.5, abs(frac(ry) - 0.5));
                float flow = 1.0 - smoothstep(0.0, 0.04, abs(frac(i.positionOS.y * _UnitScale * 0.9 - _Time.y * _FlowSpeed * 0.37) - 0.5));

                float2 sUV = i.screenPos.xy / max(i.screenPos.w, 1e-4);
                float scan = step(0.5, frac(sUV.y * _ScanDensity + _Time.y * _ScanSpeed));
                float bar = pow(frac(sUV.y * 0.7 - _Time.y * 0.35), 30.0);

                float pulse = _Pulse * _PulseStrength;
                float flicker = 1.0 - _Flicker * Hash11(floor(_Time.y * 30.0));

                half3 g = _GlowColor.rgb;
                half3 hue = g / max(max(g.r, g.g), max(g.b, 1e-3));
                float level = saturate(_GlowIntensity / 2.8) * 0.6 + 0.4;
                half3 glow = hue * level * (
                      0.025
                    + fres * _RimIntensity * 0.7 * (1.0 + pulse * 0.5)
                    + circuit * min(_CircuitIntensity, 1.0) * (0.18 + 0.5 * fres)
                    + flow * (0.6 + 0.6 * pulse)
                    + bar * 0.15
                    + pow(frac(i.uv.y * 1.5 - _Time.y * 0.8), 8.0) * _UVFlow * 0.5 * (0.6 + pulse));

                float opacity = max(_Opacity, _MinOpacity);
                half3 rgb = baseCol * opacity                                  // partea „solidă”
                          + baseCol * (1.0 - opacity) * _BaseHoloMix * (0.6 + fres) // culoarea identitară, aditiv
                          + glow;
                rgb *= (1.0 - _ScanIntensity * 0.6 * scan) * flicker;
                rgb = min(rgb, hue * (1.4 + 0.3 * pulse) + 0.08);   // fără alb orbitor

                float a = opacity * texA * _Fade;
                return half4(rgb * texA * _Fade, a);
            }
            ENDHLSL
        }
    }
    FallBack Off
}
