using System;
using UnityEngine;

namespace RaveAvatar
{
    public enum HairStyle { Bald, Short, Spiky, Mohawk, Long, Bun, Afro, Curly, Ponytail, Buzz } // valori noi doar la final
    public enum GlassesType { None, Round, Square, Visor, Shades }
    public enum FacialHair { None, Stubble, Mustache, Goatee, Beard }
    public enum Headwear { None, Cap, Beanie, BucketHat, Bandana }
    public enum OutfitStyle { Hoodie, Leather, Armor, Techwear, Raver }
    public enum Expression { Smile, Cool, Serious }
    public enum EyeShape { Friendly, Sharp, Calm }

    /// <summary>
    /// Datele avatarului simplu (tip Bitmoji). Asta e TOT ce trebuie să știe aplicația
    /// ca să construiască umanoidul 3D: nu există model unic per utilizator, doar parametri.
    /// Serializabil în JSON, ca să poată veni din aplicația web/mobilă sau din backend.
    /// </summary>
    [Serializable]
    public class AvatarProfile
    {
        public string displayName = "Raver";
        public HairStyle hairStyle = HairStyle.Short;
        public Color hairColor = new Color(0.16f, 0.10f, 0.07f);
        public GlassesType glassesType = GlassesType.None;
        public bool freckles = false;
        public Color hoodieColor = new Color(0.10f, 0.55f, 1.00f);
        public Color skinTone = new Color(0.87f, 0.68f, 0.55f);

        [Tooltip("Culoarea glow-ului holografic. Cu alpha 0 se derivă automat din hanorac.")]
        public Color glowColor = new Color(0f, 0f, 0f, 0f);

        [Header("Trăsături și accesorii")]
        public Color eyeColor = new Color(0.35f, 0.75f, 1f);
        public FacialHair facialHair = FacialHair.None;
        public Headwear headwear = Headwear.None;
        public bool headphones = false;
        public bool chain = false;
        public bool earrings = false;
        [Tooltip("Culoarea șepcii / căciulii / bandanei. Cu alpha 0 = culoarea hainelor.")]
        public Color accessoryColor = new Color(0f, 0f, 0f, 0f);
        [Header("Look de joc")]
        public OutfitStyle outfitStyle = OutfitStyle.Hoodie;
        public Expression expression = Expression.Smile;
        public EyeShape eyeShape = EyeShape.Friendly;
        public bool lashes = false;
        public bool blush = true;

        public Color ResolvedAccessory => accessoryColor.a > 0.01f ? accessoryColor : hoodieColor;
        public bool HatCoversHair => headwear == Headwear.Cap || headwear == Headwear.Beanie || headwear == Headwear.BucketHat;

        public Color ResolvedGlow => glowColor.a > 0.01f ? glowColor : DeriveGlow(hoodieColor);
        public Color PantsColor => Color.Lerp(hoodieColor, new Color(0.03f, 0.03f, 0.05f), 0.7f);

        public static Color DeriveGlow(Color c)
        {
            Color.RGBToHSV(c, out float h, out float s, out float v);
            if (s < 0.15f) return new Color(0.3f, 0.9f, 1f); // haine gri/albe → cyan clasic
            return Color.HSVToRGB(h, Mathf.Clamp01(s * 0.7f + 0.3f), 1f);
        }

        public AvatarProfile Clone() => (AvatarProfile)MemberwiseClone();
        public string ToJson(bool pretty = false) => JsonUtility.ToJson(this, pretty);
        public static AvatarProfile FromJson(string json) => JsonUtility.FromJson<AvatarProfile>(json);

        /// <summary>Seed stabil (pentru poziția pistruilor etc.), independent de platformă.</summary>
        public int Seed
        {
            get
            {
                unchecked
                {
                    int h = 17;
                    foreach (char ch in displayName ?? "") h = h * 31 + ch;
                    h = h * 31 + (int)hairStyle;
                    h = h * 31 + Mathf.RoundToInt(skinTone.r * 255);
                    return h;
                }
            }
        }
    }

    /// <summary>Profiluri presetate pentru modul demo (swap live pe același dans).</summary>
    public static class DemoPresets
    {
        public static AvatarProfile Ana() => new AvatarProfile
        {
            displayName = "Ana",
            hairStyle = HairStyle.Long,
            hairColor = new Color(0.85f, 0.35f, 0.12f),
            glassesType = GlassesType.Round,
            freckles = true,
            hoodieColor = new Color(1.0f, 0.25f, 0.65f),
            skinTone = new Color(0.95f, 0.78f, 0.66f),
            eyeColor = new Color(0.3f, 0.85f, 0.45f),
            headphones = true,
            earrings = true,
        };

        public static AvatarProfile Vlad() => new AvatarProfile
        {
            displayName = "Vlad",
            hairStyle = HairStyle.Spiky,
            hairColor = new Color(0.08f, 0.07f, 0.07f),
            glassesType = GlassesType.Visor,
            freckles = false,
            hoodieColor = new Color(0.10f, 0.85f, 0.45f),
            skinTone = new Color(0.78f, 0.58f, 0.43f),
            facialHair = FacialHair.Goatee,
            chain = true,
        };

        public static AvatarProfile Nova() => new AvatarProfile
        {
            displayName = "Nova",
            hairStyle = HairStyle.Afro,
            hairColor = new Color(0.55f, 0.30f, 1.0f),
            glassesType = GlassesType.Shades,
            freckles = false,
            hoodieColor = new Color(1.0f, 0.75f, 0.10f),
            skinTone = new Color(0.45f, 0.30f, 0.22f),
            glowColor = new Color(0.6f, 0.35f, 1f, 1f),
            eyeColor = new Color(0.75f, 0.45f, 1f),
            earrings = true,
            chain = true,
        };

        /// <summary>Robotul simplu, înainte să vină vreun avatar din aplicație.</summary>
        public static AvatarProfile Robot() => new AvatarProfile
        {
            displayName = "ROBO",
            hairStyle = HairStyle.Bald,
            glassesType = GlassesType.None,
            freckles = false,
            hoodieColor = new Color(0.85f, 0.9f, 1f),
            skinTone = new Color(0.75f, 0.85f, 1f),
            glowColor = new Color(0.25f, 0.9f, 1f, 1f),
        };

        public static AvatarProfile[] All() => new[] { Ana(), Vlad(), Nova() };
    }

    /// <summary>Paletele din editorul de avatar.</summary>
    public static class AvatarPalettes
    {
        public static readonly Color[] Hair =
        {
            new Color(0.08f, 0.07f, 0.07f), new Color(0.30f, 0.18f, 0.10f), new Color(0.16f, 0.10f, 0.07f),
            new Color(0.95f, 0.82f, 0.45f), new Color(0.85f, 0.35f, 0.12f), new Color(0.55f, 0.30f, 1.0f),
            new Color(1.0f, 0.35f, 0.70f), new Color(0.20f, 0.90f, 1.0f), new Color(0.92f, 0.92f, 0.95f),
        };

        public static readonly Color[] Skin =
        {
            new Color(0.98f, 0.85f, 0.75f), new Color(0.95f, 0.78f, 0.66f), new Color(0.87f, 0.68f, 0.55f),
            new Color(0.78f, 0.58f, 0.43f), new Color(0.60f, 0.42f, 0.30f), new Color(0.45f, 0.30f, 0.22f),
            new Color(0.30f, 0.20f, 0.15f),
        };

        public static readonly Color[] Hoodie =
        {
            new Color(0.10f, 0.55f, 1.00f), new Color(1.0f, 0.25f, 0.65f), new Color(0.10f, 0.85f, 0.45f),
            new Color(1.0f, 0.75f, 0.10f), new Color(0.60f, 0.25f, 1.0f), new Color(1.0f, 0.30f, 0.20f),
            new Color(0.10f, 0.10f, 0.12f), new Color(0.90f, 0.90f, 0.92f),
        };

        public static readonly Color[] Glow =
        {
            new Color(0, 0, 0, 0), // auto (din hanorac)
            new Color(0.25f, 0.95f, 1.0f), new Color(1.0f, 0.25f, 0.85f), new Color(0.6f, 0.35f, 1f),
            new Color(0.3f, 1.0f, 0.5f), new Color(1.0f, 0.55f, 0.15f), new Color(1f, 1f, 1f),
        };
    }
}
