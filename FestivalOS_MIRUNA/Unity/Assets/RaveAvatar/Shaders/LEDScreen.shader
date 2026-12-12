// RaveAvatar/LEDScreen — ecranul LED uriaș din spatele scenei, conținut 100% procedural:
// tunel de inele care pulsează pe beat, raze, bare, plus mască de pixeli LED.
// _MainTex e opțional (poți pune un RenderTexture sau un video, se adună peste).
Shader "RaveAvatar/LEDScreen"
{
    Properties
    {
        _MainTex ("Conținut opțional (RenderTexture/Video)", 2D) = "black" {}
        [HDR] _ColorA ("Culoare A", Color) = (0.2,0.9,1,1)
        [HDR] _ColorB ("Culoare B", Color) = (1,0.2,0.8,1)
        _Intensity ("Intensitate", Range(0,5)) = 1.2
        _Resolution ("Rezoluție LED (x,y)", Vector) = (192,108,0,0)
        _Pulse ("Pulsație beat (din cod)", Range(0,1)) = 0
        _BeatPhase ("Faza beat-ului (din cod)", Float) = 0
        _CenterDark ("Centru întunecat (pentru umanoid)", Range(0,1)) = 0.35
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Name "LED"
            Tags { "LightMode"="UniversalForward" }
            ZWrite On
            Cull Off

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                half4 _ColorA, _ColorB;
                float _Intensity;
                float4 _Resolution;
                float _Pulse, _BeatPhase, _CenterDark;
            CBUFFER_END
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);

            struct A { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct V { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; };

            V Vert(A v)
            {
                V o;
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
                o.uv = v.uv;
                return o;
            }

            half4 Frag(V i) : SV_Target
            {
                float2 res = max(_Resolution.xy, 1.0);
                float2 cellUV = (floor(i.uv * res) + 0.5) / res;
                float2 f = frac(i.uv * res);
                float dotMask = smoothstep(0.52, 0.3, length(f - 0.5));

                float2 c = cellUV - 0.5;
                c.x *= res.x / res.y;
                float r = length(c);
                float ang = atan2(c.y, c.x);
                float t = _Time.y;

                float rings  = pow(frac(log(r + 0.02) * 2.0 - t * 0.6 - _BeatPhase * 0.25), 14.0);
                float spokes = pow(abs(sin(ang * 6.0 + t * 0.25)), 60.0) * smoothstep(0.05, 0.6, r);
                float bars   = step(0.92, frac(cellUV.y * 18.0 - t * 0.8)) * 0.35;
                float grid   = (step(0.97, frac(cellUV.x * 24.0)) + step(0.97, frac(cellUV.y * 14.0))) * 0.08;

                half3 col = lerp(_ColorA.rgb, _ColorB.rgb, saturate(cellUV.y + 0.3 * sin(t * 0.2)));
                float energy = rings * 1.4 + spokes * 0.5 + bars + grid + 0.05;
                energy *= 1.0 + _Pulse * 1.6;
                energy *= lerp(1.0, smoothstep(0.0, 0.45, r), _CenterDark);

                half3 rgb = col * energy;
                rgb += SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb;
                rgb *= dotMask * _Intensity;
                return half4(rgb, 1);
            }
            ENDHLSL
        }
    }
}
