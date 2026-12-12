using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Citește exact formatul aplicației FestivalOS (modulul Mariei, repo PinkPanic):
    ///  • AvatarSpec v1/v2: { rigFamily: "festival-humanoid-v1", hairId: "hair-short", skinToneId: "skin-warm", ... }
    ///  • lotul pentru scenă: { format: "FESTIVALOS_STAGE_BATCH_1", avatars: [ { position, submissionId, profile } ] }
    ///  • rândurile din GET /api/submissions: { submissionId, batchId, batchPosition, avatar: {...} }
    /// Catalogul de ID-uri e cel din FestivalOS_MARIA/packages/contracts/avatar-options.js.
    /// Spre deosebire de AvatarJsonMapper (care ghicește după cuvinte), aici fiecare ID are o mapare fixă.
    /// </summary>
    public static class FestivalSpecMapper
    {
        public const string RigFamily = "festival-humanoid-v1";
        public const string BatchFormat = "FESTIVALOS_STAGE_BATCH_1";

        // culorile din catalogul Mariei (avatar-options.js)
        static readonly Dictionary<string, string> SkinHex = new Dictionary<string, string>
        {
            { "skin-porcelain", "#F4D6BA" }, { "skin-warm", "#DFAD8D" }, { "skin-olive", "#B97D60" },
            { "skin-deep", "#79503D" }, { "skin-cyber", "#9BDFD4" },
        };
        static readonly Dictionary<string, string> EyeHex = new Dictionary<string, string>
        {
            { "eye-brown", "#6D3E34" }, { "eye-blue", "#78C7FA" }, { "eye-green", "#32F313" },
            { "eye-violet", "#BB7BFF" }, { "eye-pink", "#FF319F" },
        };
        static readonly Dictionary<string, HairStyle> Hair = new Dictionary<string, HairStyle>
        {
            { "hair-none", HairStyle.Bald }, { "hair-buzz", HairStyle.Buzz }, { "hair-pixie", HairStyle.Short },
            { "hair-short", HairStyle.Short }, { "hair-spiky", HairStyle.Spiky }, { "hair-mohawk", HairStyle.Mohawk },
            { "hair-curly", HairStyle.Curly }, { "hair-bob", HairStyle.Long }, { "hair-wave", HairStyle.Long },
            { "hair-long", HairStyle.Long }, { "hair-buns", HairStyle.Bun }, { "hair-ponytail", HairStyle.Ponytail },
        };
        // culoarea hainelor când details.outfitColor lipsește
        static readonly Dictionary<string, string> OutfitHex = new Dictionary<string, string>
        {
            { "outfit-hoodie", "#35304B" }, { "outfit-leather", "#1B1A20" }, { "outfit-armor", "#D9D6CF" },
            { "outfit-techwear", "#22262E" }, { "outfit-raver", "" }, // raver = culoarea de accent
        };

        public static bool IsSpec(Dictionary<string, object> d) =>
            d != null && (Str(d, "rigFamily") == RigFamily || (d.ContainsKey("hairId") && d.ContainsKey("skinToneId")));

        public static bool IsBatch(Dictionary<string, object> d) => d != null && Str(d, "format") == BatchFormat;

        /// <summary>
        /// Profilul în ordinea de pe scenă, din orice formă FestivalOS: un avatar, un lot sau lista de înscrieri.
        /// batchId e null pentru un avatar singur.
        /// </summary>
        public static bool TryExpand(object root, out List<AvatarJsonMapper.Result> results, out string batchId)
        {
            results = null; batchId = null;
            if (root is Dictionary<string, object> d)
            {
                if (IsBatch(d))
                {
                    batchId = Str(d, "batchId") ?? "batch";
                    results = new List<AvatarJsonMapper.Result>();
                    if (d.TryGetValue("avatars", out var av) && av is List<object> list)
                    {
                        var ordered = new List<KeyValuePair<double, object>>();
                        foreach (var item in list)
                            if (item is Dictionary<string, object> row && row.TryGetValue("profile", out var prof))
                                ordered.Add(new KeyValuePair<double, object>(Num(row, "position", ordered.Count + 1), prof));
                        ordered.Sort((a, b) => a.Key.CompareTo(b.Key));
                        foreach (var kv in ordered)
                            if (kv.Value is Dictionary<string, object> p && IsSpec(p)) results.Add(Map(p));
                    }
                    return true;
                }
                if (IsSpec(d)) { results = new List<AvatarJsonMapper.Result> { Map(d) }; return true; }
                return false;
            }
            if (root is List<object> rows)
            {
                // GET /api/submissions?status=live → [{ submissionId, batchId, batchPosition, avatar }]
                var ordered = new List<KeyValuePair<double, Dictionary<string, object>>>();
                foreach (var item in rows)
                {
                    if (!(item is Dictionary<string, object> row)) continue;
                    object inner = null;
                    foreach (var key in new[] { "avatar", "avatarSnapshot", "profile" })
                        if (row.TryGetValue(key, out inner) && inner is Dictionary<string, object>) break;
                    var spec = inner as Dictionary<string, object> ?? row;
                    if (!IsSpec(spec)) continue;
                    if (batchId == null) batchId = Str(row, "batchId");
                    ordered.Add(new KeyValuePair<double, Dictionary<string, object>>(Num(row, "batchPosition", ordered.Count + 1), spec));
                }
                if (ordered.Count == 0) return false;
                ordered.Sort((a, b) => a.Key.CompareTo(b.Key));
                results = new List<AvatarJsonMapper.Result>();
                foreach (var kv in ordered) results.Add(Map(kv.Value));
                return true;
            }
            return false;
        }

        public static AvatarJsonMapper.Result Map(Dictionary<string, object> d)
        {
            var p = DemoPresets.Robot();
            var rep = new StringBuilder();
            int n = 0;
            void Note(string what, string val) { n++; rep.Append("  • ").Append(what).Append(" ← ").Append(val).Append('\n'); }

            string nick = Str(d, "nickname");
            if (!string.IsNullOrEmpty(nick)) { p.displayName = nick; Note("nume", nick); }

            string skin = Str(d, "skinToneId");
            if (skin != null && SkinHex.TryGetValue(skin, out var sh) && ColorUtility.TryParseHtmlString(sh, out var sc)) { p.skinTone = sc; Note("piele", skin); }

            string eye = Str(d, "eyeColorId");
            if (eye != null && EyeHex.TryGetValue(eye, out var eh) && ColorUtility.TryParseHtmlString(eh, out var ec)) { p.eyeColor = ec; Note("ochi", eye); }

            string hair = Str(d, "hairId");
            if (hair != null && Hair.TryGetValue(hair, out var hs)) { p.hairStyle = hs; Note("păr → " + hs, hair); }
            if (Hex(d, "hairColor", out var hc)) { p.hairColor = hc; Note("culoare păr", Str(d, "hairColor")); }

            bool hasAccent = Hex(d, "accentColor", out var accent);
            if (hasAccent) { p.glowColor = accent; Note("aura → glow", Str(d, "accentColor")); }
            if (Hex(d, "secondaryColor", out var second)) p.accessoryColor = second;

            // hainele: culoarea din details.outfitColor, altfel culoarea tipică a ținutei
            var details = d.TryGetValue("details", out var dv) ? dv as Dictionary<string, object> : null;
            string outfit = Str(d, "outfitId");
            if (details != null && Hex(details, "outfitColor", out var oc)) { p.hoodieColor = oc; Note("haine", "details.outfitColor"); }
            else if (outfit != null && OutfitHex.TryGetValue(outfit, out var oh))
            {
                if (oh.Length > 0 && ColorUtility.TryParseHtmlString(oh, out var oc2)) p.hoodieColor = oc2;
                else if (hasAccent) p.hoodieColor = accent;
                Note("haine", outfit);
            }

            // tipul hainei se vede pe material (GameToon)
            switch (outfit)
            {
                case "outfit-leather": p.outfitStyle = OutfitStyle.Leather; break;
                case "outfit-armor": p.outfitStyle = OutfitStyle.Armor; break;
                case "outfit-techwear": p.outfitStyle = OutfitStyle.Techwear; break;
                case "outfit-raver": p.outfitStyle = OutfitStyle.Raver; break;
                default: p.outfitStyle = OutfitStyle.Hoodie; break;
            }
            switch (Str(d, "expressionId"))
            {
                case "expr-cool": p.expression = Expression.Cool; break;
                case "expr-serious": p.expression = Expression.Serious; break;
                default: p.expression = Expression.Smile; break;
            }
            switch (Str(d, "eyeShapeId"))
            {
                case "eye-sharp": p.eyeShape = EyeShape.Sharp; break;
                case "eye-closed": p.eyeShape = EyeShape.Calm; break;
                default: p.eyeShape = EyeShape.Friendly; break;
            }

            // accesorii (max 3 în aplicație)
            if (d.TryGetValue("accessoryIds", out var acc) && acc is List<object> accList)
                foreach (var a in accList)
                {
                    string id = a?.ToString();
                    switch (id)
                    {
                        case "glasses": p.glassesType = GlassesType.Square; break;
                        case "sunglasses": p.glassesType = GlassesType.Shades; break;
                        case "visor": p.glassesType = GlassesType.Visor; break;
                        case "cap": p.headwear = Headwear.Cap; break;
                        case "mask": p.headwear = Headwear.Bandana; break;      // cel mai apropiat de „face mask”
                        case "headphones": p.headphones = true; break;
                        case "earring": case "piercing": p.earrings = true; break;
                        default: continue;                                       // halo, antenna, horns: încă fără piesă 3D
                    }
                    Note("accesoriu", id);
                }

            // detalii de față din editorul 2D
            if (details != null)
            {
                if (Str(details, "freckles") == "on") { p.freckles = true; Note("pistrui", "details.freckles"); }
                p.lashes = Str(details, "lashes") == "on" || Str(details, "liner") == "on";
                p.blush = Str(details, "blush") != "off" || Str(details, "cheeks") == "full";
                string beard = Str(details, "beard");
                if (beard == "full") p.facialHair = FacialHair.Beard;
                else if (beard == "goatee") p.facialHair = FacialHair.Goatee;
                else if (Str(details, "mustache") == "on") p.facialHair = FacialHair.Mustache;
                else if (Str(details, "stubble") == "on") p.facialHair = FacialHair.Stubble;
                if (p.facialHair != FacialHair.None) Note("barbă → " + p.facialHair, "details");
            }

            string id2 = Str(d, "avatarId");
            if (string.IsNullOrEmpty(id2)) id2 = "fos_" + (nick ?? "avatar").ToLowerInvariant();

            // o imagine a avatarului, dacă aplicația o trimite (portraitUrl e null în P0)
            string img = null;
            foreach (var key in new[] { "image", "portraitPng", "avatarPng", "portraitUrl" })
            {
                string v = Str(d, key);
                if (!string.IsNullOrEmpty(v) && (v.StartsWith("data:image") || v.StartsWith("http"))) { img = v; break; }
            }

            string variant = Str(d, "variant");
            if (variant == "LYRA") rep.Append("  • variant LYRA: același corp de bază (nu avem încă un model feminin)\n");

            return new AvatarJsonMapper.Result
            {
                profile = p, matchedFields = n, id = id2, imageUrl = img,
                report = "Format FestivalOS (AvatarSpec v" + Num(d, "schemaVersion", 1) + ")\n" + rep
            };
        }

        static string Str(Dictionary<string, object> d, string k) => d.TryGetValue(k, out var v) && v != null ? v.ToString() : null;
        static double Num(Dictionary<string, object> d, string k, double def)
        {
            if (!d.TryGetValue(k, out var v) || v == null) return def;
            return double.TryParse(v.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var x) ? x : def;
        }
        static bool Hex(Dictionary<string, object> d, string k, out Color c)
        {
            c = Color.white;
            string s = Str(d, k);
            return !string.IsNullOrEmpty(s) && s.StartsWith("#") && ColorUtility.TryParseHtmlString(s, out c);
        }
    }
}
