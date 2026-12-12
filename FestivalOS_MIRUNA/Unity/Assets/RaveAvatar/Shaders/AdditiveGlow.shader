// RaveAvatar/AdditiveGlow — material aditiv simplu pentru lasere (LineRenderer), fum (particule),
// benzi LED și inele de lumină. Folosește culoarea de vertex (LineRenderer/Particle color).
Shader "RaveAvatar/AdditiveGlow"
{
    Properties
    {
        _MainTex ("Textură (opțional)", 2D) = "white" {}
        [HDR] _TintColor ("Culoare", Color) = (1,1,1,1)
        _Intensity ("Intensitate", Range(0,20)) = 1
        _SoftEdge ("Margine moale pe V (lasere)", Range(0,1)) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+10" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "Additive"
            Tags { "LightMode"="UniversalForward" }
            Blend One One
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                half4 _TintColor;
                float _Intensity;
                float _SoftEdge;
            CBUFFER_END
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);

            struct A { float4 positionOS : POSITION; float2 uv : TEXCOORD0; float4 color : COLOR; };
            struct V { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; float4 color : COLOR; };

            V Vert(A v)
            {
                V o;
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                o.color = v.color;
                return o;
            }

            half4 Frag(V i) : SV_Target
            {
                half4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                float edge = lerp(1.0, pow(saturate(1.0 - abs(i.uv.y - 0.5) * 2.0), 2.0), _SoftEdge);
                half3 rgb = tex.rgb * tex.a * i.color.rgb * i.color.a * _TintColor.rgb * _Intensity * edge;
                return half4(rgb, 0);
            }
            ENDHLSL
        }
    }
}
