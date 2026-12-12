// RaveAvatar/GameToon — robotul ca un personaj de joc stilizat:
//  • culorile reale ale persoanei (piele, haine, pantaloni, pantofi), lumină moale în 2 tonuri, luciu discret;
//  • fața desenată proiectată pe cap (ochi, sprâncene, gură, pistrui), fără plăcuță separată;
//  • tipul de haină se vede pe material: hanorac mat, piele lucioasă, armură metalică cu panouri, techwear cu curele, raver cu dungi neon;
//  • contur subțire închis (ca în jocuri) + contur de lumină în culoarea aurei, care pulsează pe beat.
Shader "RaveAvatar/GameToon"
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
        _Duotone ("Duotone (0 = culori reale, 1 = monocrom neon)", Range(0,1)) = 0
        _Brightness ("Luminozitate suprafață", Range(0,2)) = 1
        _RimPower ("Rim power", Range(0.5,8)) = 2.2
        _RimIntensity ("Rim intensity", Range(0,5)) = 1.6
        _OutlineWidth ("Contur (grosime)", Range(0,3)) = 0.7
        _OutlineIntensity ("Contur neon (intensitate)", Range(0,8)) = 1.3

        _ScanDensity ("Densitate scanlines", Float) = 260
        _ScanSpeed ("Viteză scanlines", Float) = 1.2
        _ScanIntensity ("Intensitate scanlines", Range(0,1)) = 0.35
        _CircuitIntensity ("Circuite", Range(0,3)) = 0.35
        _CircuitDensity ("Densitate circuite", Float) = 14
        _UVFlow ("Lumină care curge pe fire (păr)", Range(0,3)) = 0
        _ProjTex ("Desenul avatarului (proiectat, din cod)", 2D) = "white" {}
        _ProjStrength ("Cât din desen se vede (din cod)", Range(0,1)) = 0
        _ProjVertexWeight ("Greutatea proiecției în alpha vertex (din cod)", Range(0,1)) = 1

        _ShoeColor ("Pantofi", Color) = (0.95,0.95,0.97,1)
        _ShoeHeight ("Înălțimea pantofilor (fracție din corp)", Range(0,0.2)) = 0.055
        _OutfitStyle ("Haina: 0 hanorac, 1 piele, 2 armură, 3 techwear, 4 raver", Float) = 0
        _AccentColor ("Accent haine (curele, dungi)", Color) = (0.6,0.3,1,1)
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
            half4 _ShoeColor, _AccentColor;
            float _ShoeHeight, _OutfitStyle;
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
            Name "GameOutline"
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
                half3 g = _GlowColor.rgb;
                half3 hue = g / max(max(g.r, g.g), max(g.b, 1e-3));
                return half4(lerp(half3(0.035, 0.03, 0.06), hue * 0.9, 0.12 + 0.5 * pulse), 1.0);
            }
            ENDHLSL
        }

        // Pas 2: suprafața opacă, luminată, duotone + rim + scanlines.
        Pass
        {
            Name "GameForward"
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
                float y = i.positionOS.y * _UnitScale;
                float isShoe = _UseRegions * (1.0 - smoothstep(_ShoeHeight - 0.006, _ShoeHeight + 0.006, y)) * saturate(i.color.b * 1.5);
                half3 region = _SkinColor.rgb * i.color.r + _TopColor.rgb * i.color.g + _BottomColor.rgb * i.color.b;
                region = lerp(region, _ShoeColor.rgb, isShoe);
                half3 albedo = lerp(_BaseColor.rgb, region, _UseRegions) * tex.rgb;
                float topW = _UseRegions * i.color.g;          // cât din vertex e haina de sus

                float3 N = normalize(i.normalWS) * IS_FRONT_VFACE(isFront, 1.0, -1.0);
                float3 V = normalize(GetCameraPositionWS() - i.positionWS);
                float3 L = normalize(_KeyDir.xyz);
                float ndv = saturate(abs(dot(N, V)));

                // ---- tipul hainei (doar pe zona de sus): luciu, metal, panouri, curele, dungi neon
                float style = _OutfitStyle;
                float gloss = 0.12, specAmt = 0.18, metal = 0.0;
                if (style > 0.5 && style < 1.5) { gloss = 0.65; specAmt = 0.55; }                       // piele
                else if (style > 1.5 && style < 2.5) { gloss = 0.8; specAmt = 0.8; metal = 0.75; }     // armură
                else if (style > 2.5 && style < 3.5) { gloss = 0.3; specAmt = 0.25; }                  // techwear
                else if (style > 3.5) { gloss = 0.45; specAmt = 0.35; }                                // raver
                gloss = lerp(0.15, gloss, topW); specAmt = lerp(0.2, specAmt, topW); metal *= topW;
                if (topW > 0.01)
                {
                    float3 p = i.positionOS * _UnitScale;
                    if (style > 1.5 && style < 2.5)        // panouri de armură
                    {
                        float pr = abs(frac(p.y * 16.0) - 0.5); float pw = fwidth(p.y * 16.0);
                        albedo *= lerp(1.0, 0.55, smoothstep(0.5 - 0.06 - pw, 0.5 - 0.06 + pw, pr) * topW);
                    }
                    else if (style > 2.5 && style < 3.5)   // curele în diagonală
                    {
                        float d = (p.x * 0.9 + p.y) * 9.0; float dr = abs(frac(d) - 0.5); float dw = fwidth(d);
                        float strap = smoothstep(0.5 - 0.09 - dw, 0.5 - 0.09 + dw, dr) * step(0.5, frac(d * 0.5));
                        albedo = lerp(albedo, _AccentColor.rgb * 0.8, strap * topW);
                    }
                    else if (style > 3.5)                  // dungi neon pe mâneci și piept
                    {
                        float st = abs(frac(p.y * 7.0) - 0.5); float sw = fwidth(p.y * 7.0);
                        float band = smoothstep(0.5 - 0.05 - sw, 0.5 - 0.05 + sw, st);
                        albedo = lerp(albedo, _GlowColor.rgb / max(max(_GlowColor.r, _GlowColor.g), max(_GlowColor.b, 1e-3)), band * topW);
                    }
                }

                // ---- fața desenată (și orice altă proiecție: desenul avatarului din PNG)
                if (_ProjStrength > 0.001)
                {
                    half4 proj = SAMPLE_TEXTURE2D(_ProjTex, sampler_ProjTex, i.uv2);
                    float w = saturate(_ProjStrength * proj.a * lerp(1.0, i.color.a, _ProjVertexWeight));
                    albedo = lerp(albedo, proj.rgb, w);
                    gloss = lerp(gloss, 0.1, w); specAmt = lerp(specAmt, 0.12, w); metal *= 1.0 - w;
                }

                // ---- lumină de joc: două tonuri moi (umbră răcoroasă), cer, luciu
                float ndl = dot(N, L);
                float t = smoothstep(0.38, 0.62, ndl * 0.5 + 0.5);
                half3 shadeCol = lerp(half3(0.42, 0.42, 0.58), half3(1.06, 1.03, 1.0), t);
                half3 baseLit = albedo * lerp(shadeCol, shadeCol * 0.4 + 0.08, metal);
                baseLit += albedo * (0.06 + 0.12 * saturate(N.y));
                // metal: reflexie simplă a „sălii” (sus luminos, jos întunecat)
                float3 R = reflect(-V, N);
                baseLit += metal * albedo * lerp(0.08, 0.6, saturate(R.y * 0.5 + 0.5));
                float3 H = normalize(L + V);
                float sp = pow(saturate(dot(N, H)), lerp(18.0, 120.0, gloss));
                baseLit += lerp(half3(1, 1, 1), albedo, metal) * sp * specAmt * t * 1.2;

                baseLit = min(baseLit, 0.95);   // suprafața nu „arde” în bloom; doar conturul de lumină strălucește

                // ---- contur de lumină în culoarea aurei (pe beat mai tare)
                half3 g = _GlowColor.rgb;
                half3 hue = g / max(max(g.r, g.g), max(g.b, 1e-3));
                float pulse = _Pulse * _PulseStrength;
                float fres = pow(1.0 - ndv, 3.2);
                baseLit += hue * fres * (0.45 + 0.45 * pulse) * saturate(_RimIntensity / 1.8);
                baseLit += hue * pow(frac(i.uv.y * 1.5 - _Time.y * 0.8), 8.0) * _UVFlow * 0.25 * (0.4 + pulse);

                baseLit += hue * edge * 2.0;
                return half4(baseLit * _Brightness, 1.0);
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
