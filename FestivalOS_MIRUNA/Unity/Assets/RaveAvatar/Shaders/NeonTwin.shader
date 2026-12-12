// RaveAvatar/NeonTwin — look-ul holografic LIZIBIL (ca în referințe): suprafețe OPACE, luminate, cu contur neon.
//  • Nimic nu se mai vede „prin” altceva (fără suprapuneri de păr/față/corp).
//  • Duotone: textura (sau culorile pe regiuni) e redată monocrom în culoarea glow-ului, păstrând detaliile (_Duotone).
//  • Rim light puternic + contur neon (pas separat, „inverted hull”) → siluetă clară, ca la neon.
//  • Scanlines, circuite discrete, puls pe beat, glitch, materializare la schimbarea avatarului.
// Pe robot: culori pe regiuni + desenul avatarului proiectat (fața, hanoracul) și părul reconstruit din imagine.
Shader "RaveAvatar/NeonTwin"
{
    Properties
    {
        _MainTex ("Textură (albedo)", 2D) = "white" {}
        _BaseColor ("Culoare de bază", Color) = (1,1,1,1)
        [MaterialToggle] _UseRegions ("Culori pe regiuni (vertex color)", Float) = 0
        _SkinColor ("Piele (R)", Color) = (0.87,0.68,0.55,1)
        _TopColor ("Hanorac (G)", Color) = (0.1,0.55,1,1)
        _BottomColor ("Pantaloni (B)", Color) = (0.05,0.05,0.1,1)

        [HDR] _GlowColor ("Culoare neon", Color) = (0.2,0.9,1,1)
        _GlowIntensity ("Intensitate neon", Range(0,10)) = 2.5
        _Duotone ("Duotone (0 = culori reale, 1 = monocrom neon)", Range(0,1)) = 0.55
        _Brightness ("Luminozitate suprafață", Range(0,2)) = 0.9
        _RimPower ("Rim power", Range(0.5,8)) = 2.2
        _RimIntensity ("Rim intensity", Range(0,5)) = 1.6
        _OutlineWidth ("Contur neon (grosime)", Range(0,3)) = 1
        _OutlineIntensity ("Contur neon (intensitate)", Range(0,8)) = 2.5

        _ScanDensity ("Densitate scanlines", Float) = 260
        _ScanSpeed ("Viteză scanlines", Float) = 1.2
        _ScanIntensity ("Intensitate scanlines", Range(0,1)) = 0.35
        _CircuitIntensity ("Circuite", Range(0,3)) = 0.35
        _CircuitDensity ("Densitate circuite", Float) = 14
        _UVFlow ("Lumină care curge pe fire (păr)", Range(0,3)) = 0
        _ProjTex ("Desenul avatarului (proiectat, din cod)", 2D) = "white" {}
        _ProjStrength ("Cât din desen se vede (din cod)", Range(0,1)) = 0
        _ProjVertexWeight ("Greutatea proiecției în alpha vertex (din cod)", Range(0,1)) = 1

        _KeyDir ("Direcția luminii (spre lumină)", Vector) = (0.3,0.8,0.6,0)
        _UnitScale ("Scară obiect (din cod)", Float) = 1
        _Pulse ("Pulsație beat (din cod)", Range(0,1)) = 0
        _PulseStrength ("Putere pulsație", Range(0,3)) = 1
        _Glitch ("Glitch (din cod)", Range(0,1)) = 0
        _Flicker ("Flicker", Range(0,1)) = 0.04
        _Fade ("Materializare (din cod)", Range(0,1)) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" "RenderPipeline"="UniversalPipeline" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _BaseColor;
            float _UseRegions;
            half4 _SkinColor, _TopColor, _BottomColor;
            half4 _GlowColor;
            float _GlowIntensity, _Duotone, _Brightness, _RimPower, _RimIntensity, _OutlineWidth, _OutlineIntensity;
            float _ScanDensity, _ScanSpeed, _ScanIntensity, _CircuitIntensity, _CircuitDensity, _UVFlow;
            float4 _KeyDir;
            float _UnitScale, _Pulse, _PulseStrength, _Glitch, _Flicker, _Fade, _Cull;
            float _ProjStrength, _ProjVertexWeight;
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
        float Hash13(float3 p) { p = frac(p * 0.1031); p += dot(p, p.zyx + 31.32); return frac((p.x + p.y) * p.z); }
        float VNoise(float3 p)
        {
            float3 i = floor(p); float3 f = frac(p); f = f * f * (3.0 - 2.0 * f);
            float a = lerp(Hash13(i), Hash13(i + float3(1,0,0)), f.x);
            float b = lerp(Hash13(i + float3(0,1,0)), Hash13(i + float3(1,1,0)), f.x);
            float c = lerp(Hash13(i + float3(0,0,1)), Hash13(i + float3(1,0,1)), f.x);
            float d = lerp(Hash13(i + float3(0,1,1)), Hash13(i + float3(1,1,1)), f.x);
            return lerp(lerp(a, b, f.y), lerp(c, d, f.y), f.z);
        }

        float3 ApplyGlitch(float3 posOS)
        {
            if (_Glitch <= 0.001) return posOS;
            float t = floor(_Time.y * 24.0);
            float band = floor(posOS.y * _UnitScale * 14.0 + t * 0.37);
            float on = step(0.72, Hash11(band * 1.7 + t));
            posOS.x += (Hash11(band + t * 3.1) - 0.5) * on * _Glitch * 0.12 / max(_UnitScale, 1e-4);
            return posOS;
        }

        Varyings VertBase(Attributes v, float extrude)
        {
            Varyings o;
            float3 pos = ApplyGlitch(v.positionOS.xyz);
            pos += normalize(v.normalOS) * extrude;
            VertexPositionInputs pi = GetVertexPositionInputs(pos);
            o.positionCS = pi.positionCS;
            o.positionWS = pi.positionWS;
            o.normalWS = TransformObjectToWorldNormal(v.normalOS);
            o.positionOS = v.positionOS.xyz;
            o.normalOS = v.normalOS;
            o.uv = TRANSFORM_TEX(v.uv, _MainTex);
            o.uv2 = v.uv2;
            o.screenPos = pi.positionNDC;
            o.color = v.color;
            return o;
        }

        Varyings Vert(Attributes v) { return VertBase(v, 0.0); }

        // contur: grosimea e relativă la înălțimea corpului (≈ 0.35% per unitate de _OutlineWidth)
        Varyings VertOutline(Attributes v) { return VertBase(v, _OutlineWidth * 0.0035 / max(_UnitScale, 1e-4)); }

        float DissolveClip(float3 posOS)
        {
            if (_Fade >= 0.999) return 0.0;
            float n = VNoise(posOS * _UnitScale * 9.0);
            float th = 1.0 - _Fade;
            clip(n - th);
            return 1.0 - smoothstep(0.0, 0.08, n - th);
        }

        float CircuitLayer(float2 uv)
        {
            float2 cell = floor(uv); float2 f = frac(uv);
            float h = Hash21(cell);
            float w = 0.05;
            return saturate(step(abs(f.y - 0.5), w) * step(0.35, h) + step(abs(f.x - 0.5), w) * step(h, 0.6));
        }
        ENDHLSL

        // Pas 1: conturul neon (fețele din spate, umflate pe normală) — desenat ca linie luminoasă în jurul formei.
        Pass
        {
            Name "NeonOutline"
            Tags { "LightMode"="SRPDefaultUnlit" }
            Cull Front
            ZWrite On

            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex VertOutline
            #pragma fragment FragOutline
            half4 FragOutline(Varyings i) : SV_Target
            {
                DissolveClip(i.positionOS);
                if (_OutlineWidth <= 0.001) discard;
                float pulse = _Pulse * _PulseStrength;
                return half4(_GlowColor.rgb * _OutlineIntensity * (1.0 + pulse * 0.6), 1.0);
            }
            ENDHLSL
        }

        // Pas 2: suprafața opacă, luminată, duotone + rim + scanlines.
        Pass
        {
            Name "NeonForward"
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
                half4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                half3 region = _SkinColor.rgb * i.color.r + _TopColor.rgb * i.color.g + _BottomColor.rgb * i.color.b;
                half3 albedo = lerp(_BaseColor.rgb, region, _UseRegions) * tex.rgb;
                float projW = 0.0;   // cât din desenul avatarului se vede aici (fața, hanoracul)
                if (_ProjStrength > 0.001)
                {
                    half4 proj = SAMPLE_TEXTURE2D(_ProjTex, sampler_ProjTex, i.uv2);
                    projW = saturate(_ProjStrength * proj.a * lerp(1.0, i.color.a, _ProjVertexWeight));
                    albedo = lerp(albedo, proj.rgb, projW);
                }
                float lum = dot(albedo, half3(0.299, 0.587, 0.114));

                float3 N = normalize(i.normalWS) * IS_FRONT_VFACE(isFront, 1.0, -1.0);
                float3 V = normalize(GetCameraPositionWS() - i.positionWS);
                float3 L = normalize(_KeyDir.xyz);
                float wrap = saturate((dot(N, L) + 0.4) / 1.4);
                float spec = pow(saturate(dot(N, normalize(L + V))), 32.0);
                float fres = pow(1.0 - saturate(dot(N, V)), _RimPower);

                half3 glowCol = _GlowColor.rgb;
                half3 duo = glowCol * (0.15 + lum * 1.35);                  // monocrom în culoarea neonului, cu detaliile texturii
                half3 baseCol = lerp(albedo, duo, _Duotone * (1.0 - 0.6 * projW));   // desenul își păstrează culorile ca să fie recunoscut
                half3 col = baseCol * _Brightness * (0.22 + 0.78 * wrap) + spec * 0.25 * lerp(half3(1,1,1), glowCol, 0.5);

                float pulse = _Pulse * _PulseStrength;
                half3 glow = glowCol * _GlowIntensity;
                col += glow * fres * _RimIntensity * 0.5 * (1.0 + pulse);

                float3 p = i.positionOS * _UnitScale * _CircuitDensity;
                float3 an = abs(i.normalOS);
                float2 cuv = (an.x > an.y && an.x > an.z) ? p.zy : ((an.y > an.z) ? p.xz : p.xy);
                float flow = pow(frac(i.positionOS.y * _UnitScale * 1.2 - _Time.y * 0.6), 10.0);
                col += glow * CircuitLayer(cuv) * _CircuitIntensity * 0.25 * (0.2 + flow * 1.5 + pulse) * (1.0 - 0.75 * projW);
                col += glow * pow(frac(i.uv.y * 1.5 - _Time.y * 0.8), 8.0) * _UVFlow * (0.4 + pulse);

                float2 sUV = i.screenPos.xy / max(i.screenPos.w, 1e-4);
                float scanDark = step(0.5, frac(sUV.y * _ScanDensity + _Time.y * _ScanSpeed));
                float scanBar = pow(frac(sUV.y * 0.6 - _Time.y * 0.3), 40.0);
                col *= 1.0 - _ScanIntensity * scanDark;
                col += glow * scanBar * 0.25;
                col *= 1.0 - _Flicker * Hash11(floor(_Time.y * 30.0));
                col += glow * edge * 3.0;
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
            #pragma fragment FragDN
            half4 FragDN(Varyings i) : SV_Target { DissolveClip(i.positionOS); return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }
    FallBack Off
}
