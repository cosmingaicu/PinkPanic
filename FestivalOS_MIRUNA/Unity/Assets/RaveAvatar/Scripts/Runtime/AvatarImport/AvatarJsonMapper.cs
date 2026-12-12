using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Transformă JSON-ul exportat de aplicația de avatar (a colegei) în AvatarProfile, adică în „skin”-ul pentru Y Bot.
    ///
    /// Nu depinde de forma exactă a JSON-ului: îl „aplatizează” în perechi cale → valoare
    /// (de ex. "avatar.hair.style" = "buzzcut") și caută după cuvinte-cheie în chei și valori:
    ///   păr (stil + culoare), ochelari/gear, pistrui, ton de piele, haine/outfit (culoare), aura/glow, universul (Raver, Cyber…).
    /// Fiecare câmp găsit e scris în raport (Console), ca să vezi exact ce s-a potrivit.
    /// Când avem un JSON real din aplicație, mapările se pot face exacte în MapKnownFields().
    /// </summary>
    public static class AvatarJsonMapper
    {
        public class Result
        {
            public AvatarProfile profile;
            public int matchedFields;
            public string report;
            /// <summary>Id stabil al avatarului (din JSON: id / avatarId / userId / uuid), altfel hash din conținut.</summary>
            public string id;
            /// <summary>
            /// Imaginea avatarului (PNG), dacă JSON-ul o are: data URL („data:image/png;base64,…”), link http(s) sau cale de fișier.
            /// Câmpuri recunoscute: image, png, imageUrl, avatarImage, picture, snapshot, preview, thumbnail, dataUrl.
            /// </summary>
            public string imageUrl;
        }

        public static Result Map(string json)
        {
            object root;
            try { root = MiniJson.Parse(json); }
            catch (Exception e) { return new Result { profile = DemoPresets.Robot(), report = "JSON invalid: " + e.Message }; }
            return MapObject(root);
        }

        /// <summary>Pentru JSON deja parsat (de ex. un element dintr-un array venit de la server).</summary>
        public static Result MapObject(object root)
        {
            var res = new Result { profile = DemoPresets.Robot(), report = "" };
            if (!(root is Dictionary<string, object>)) { res.report = "JSON-ul nu e un obiect."; return res; }
            // formatul exact al aplicației FestivalOS (AvatarSpec cu ID-uri): mapare fixă, nu ghicită
            if (FestivalSpecMapper.IsSpec((Dictionary<string, object>)root)) return FestivalSpecMapper.Map((Dictionary<string, object>)root);

            var flat = new List<KeyValuePair<string, string>>();
            Flatten(root, "", flat);

            // imaginea avatarului (desenul din aplicație) → din ea robotul primește fața, părul și hanoracul
            var img = Find(flat, k => k.Contains("image") || k.Contains("png") || k.Contains("picture") || k.Contains("snapshot") ||
                                      k.Contains("preview") || k.Contains("thumbnail") || k.Contains("dataurl") || k.EndsWith("img"),
                           v => v.StartsWith("data:image") || v.StartsWith("http") || v.ToLowerInvariant().EndsWith(".png") ||
                                v.ToLowerInvariant().EndsWith(".jpg") || v.ToLowerInvariant().EndsWith(".jpeg"));
            if (img != null) res.imageUrl = img.Value.Value;
            // valorile foarte lungi (imagini base64) nu intră în ghicirea culorilor/stilurilor din cuvinte
            flat.RemoveAll(kv => kv.Value != null && (kv.Value.Length > 400 || kv.Value.StartsWith("data:")));

            // id stabil (ca aceeași persoană să nu apară de două ori în coadă)
            var idKv = Find(flat, k => k == "id" || k.EndsWith("avatarid") || k.EndsWith("userid") || k.EndsWith("uuid") || k.EndsWith(".id") && k.Split('.').Length == 2 && k.StartsWith("identity"));
            if (idKv != null) res.id = idKv.Value.Value;
            else
            {
                unchecked
                {
                    int h = 17;
                    foreach (var kv in flat) { foreach (char ch in kv.Key) h = h * 31 + ch; foreach (char ch in kv.Value) h = h * 31 + ch; }
                    res.id = "h" + h.ToString("x");
                }
            }
            var p = res.profile;
            var rep = new StringBuilder();
            int n = 0;

            // nume
            var name = Find(flat, k => (k.EndsWith("nickname") || k.EndsWith("name") || k.EndsWith("stagename")) && !k.Contains("hair") && !k.Contains("outfit"));
            if (name != null && name.Value.Value.Length > 0) { p.displayName = name.Value.Value; Note(rep, ref n, "nume", name.Value); }

            // universul / vibe → culoare de glow implicită
            var uni = Find(flat, k => k.Contains("universe") || k.Contains("vibe") || k.Contains("theme") || k.Contains("archetype") || k.Contains("class"));
            if (uni != null && UniverseGlow(uni.Value.Value, out Color ug)) { p.glowColor = ug; Note(rep, ref n, "glow din univers", uni.Value); }

            // păr: stil
            var hairStyle = Find(flat, k => k.Contains("hair") && !IsColorKey(k), v => !LooksLikeColor(v));
            if (hairStyle != null) { p.hairStyle = MapHair(hairStyle.Value.Value); Note(rep, ref n, "păr → " + p.hairStyle, hairStyle.Value); }
            // păr: culoare
            var hairCol = Find(flat, k => k.Contains("hair"), LooksLikeColor);
            if (hairCol != null && TryColor(hairCol.Value.Value, out Color hc)) { p.hairColor = hc; Note(rep, ref n, "culoare păr", hairCol.Value); }

            // ochelari (pot fi la „glasses”, „eyewear”, „gear”, „accessories”, „face”)
            foreach (var kv in flat)
            {
                bool glassesKey = kv.Key.Contains("glass") || kv.Key.Contains("eyewear") || kv.Key.Contains("shade") || kv.Key.Contains("visor") || kv.Key.Contains("goggle");
                bool gearKey = kv.Key.Contains("gear") || kv.Key.Contains("access") || kv.Key.Contains("face") || kv.Key.Contains("eye");
                if (!glassesKey && !gearKey) continue;
                if (TryGlasses(kv.Value, glassesKey, out GlassesType g)) { p.glassesType = g; Note(rep, ref n, "ochelari → " + g, kv); break; }
            }

            // pistrui
            foreach (var kv in flat)
            {
                bool keyHas = kv.Key.Contains("freckle");
                bool valHas = kv.Value.ToLowerInvariant().Contains("freckle");
                if (!keyHas && !valHas) continue;
                string v = kv.Value.ToLowerInvariant();
                p.freckles = valHas || !(v == "false" || v == "0" || v == "none" || v == "no" || v.Length == 0);
                Note(rep, ref n, "pistrui → " + (p.freckles ? "da" : "nu"), kv);
                break;
            }

            // ton de piele
            var skin = Find(flat, k => k.Contains("skin") || k.Contains("complexion") || k.Contains("tone"));
            if (skin != null)
            {
                if (TryColor(skin.Value.Value, out Color sc) || SkinFromWords(skin.Value.Value, out sc)) { p.skinTone = sc; Note(rep, ref n, "piele", skin.Value); }
            }

            // haine: culoarea principală
            var outfit = Find(flat, k => k.Contains("outfit") || k.Contains("hoodie") || k.Contains("top") || k.Contains("jacket")
                                         || k.Contains("shirt") || k.Contains("cloth") || k.Contains("body"), LooksLikeColor);
            if (outfit != null && TryColor(outfit.Value.Value, out Color oc)) { p.hoodieColor = oc; Note(rep, ref n, "haine", outfit.Value); }
            else
            {
                // culoare din cuvinte (de ex. "hoodie_pink")
                var outfitWord = Find(flat, k => k.Contains("outfit") || k.Contains("hoodie") || k.Contains("top") || k.Contains("cloth"));
                if (outfitWord != null && ColorFromWords(outfitWord.Value.Value, out Color ow)) { p.hoodieColor = ow; Note(rep, ref n, "haine (din nume)", outfitWord.Value); }
            }

            // tipul hainei (pentru look-ul de joc)
            foreach (var kv in flat)
            {
                if (!(kv.Key.Contains("outfit") || kv.Key.Contains("cloth") || kv.Key.Contains("jacket") || kv.Key.Contains("top"))) continue;
                string v = kv.Value.ToLowerInvariant();
                if (Has(v, "leather", "piele")) p.outfitStyle = OutfitStyle.Leather;
                else if (Has(v, "armor", "armour", "chrome", "metal")) p.outfitStyle = OutfitStyle.Armor;
                else if (Has(v, "tech", "cyber", "utility")) p.outfitStyle = OutfitStyle.Techwear;
                else if (Has(v, "rave", "neon", "glow")) p.outfitStyle = OutfitStyle.Raver;
                else continue;
                break;
            }

            // aura / glow explicit
            var aura = Find(flat, k => k.Contains("aura") || k.Contains("glow") || k.Contains("neon") || k.Contains("accent"), v => LooksLikeColor(v) || ColorFromWords(v, out _));
            if (aura != null && (TryColor(aura.Value.Value, out Color ac) || ColorFromWords(aura.Value.Value, out ac))) { p.glowColor = ac; Note(rep, ref n, "aura → glow", aura.Value); }

            // ochi: culoarea irisului
            var eye = Find(flat, k => k.Contains("eye") && !k.Contains("brow") && !k.Contains("lash") && !k.Contains("glass") && !k.Contains("wear"),
                           v => LooksLikeColor(v) || ColorFromWords(v, out _));
            if (eye != null && (TryColor(eye.Value.Value, out Color ec) || ColorFromWords(eye.Value.Value, out ec))) { p.eyeColor = ec; Note(rep, ref n, "ochi", eye.Value); }

            // barbă / mustață / cioc
            foreach (var kv in flat)
            {
                string v = kv.Value.ToLowerInvariant();
                bool key = kv.Key.Contains("beard") || kv.Key.Contains("facialhair") || kv.Key.Contains("mustache") || kv.Key.Contains("moustache") || kv.Key.Contains("goatee");
                if (!key && !Has(v, "beard", "mustache", "moustache", "goatee", "stubble")) continue;
                if (Has(v, "none", "false", "no_", "clean")) { p.facialHair = FacialHair.None; Note(rep, ref n, "fără barbă", kv); break; }
                p.facialHair = Has(v, "stubble", "shadow") ? FacialHair.Stubble
                             : Has(v, "goatee") ? FacialHair.Goatee
                             : Has(v, "mustache", "moustache") && !Has(v, "beard") ? FacialHair.Mustache
                             : FacialHair.Beard;
                Note(rep, ref n, "barbă → " + p.facialHair, kv);
                break;
            }

            // accesorii: pe cap, căști, lanț, cercei (pot fi în „gear”, „accessories”, „head”, „hat” etc.)
            foreach (var kv in flat)
            {
                string v = kv.Value.ToLowerInvariant();
                string k = kv.Key;
                if (v == "false" || v == "none" || v.Length == 0) continue;
                bool truthy = v == "true" || v == "1";
                if (p.headwear == Headwear.None)
                {
                    if (Has(v, "beanie", "tuque") || (truthy && k.Contains("beanie"))) { p.headwear = Headwear.Beanie; Note(rep, ref n, "căciulă", kv); }
                    else if (Has(v, "bucket") || (truthy && k.Contains("bucket"))) { p.headwear = Headwear.BucketHat; Note(rep, ref n, "pălărie bucket", kv); }
                    else if (Has(v, "bandana", "mask", "balaclava") || (truthy && (k.Contains("bandana") || k.Contains("mask")))) { p.headwear = Headwear.Bandana; Note(rep, ref n, "bandană", kv); }
                    else if (Has(v, "cap", "snapback", "baseball") && !Has(v, "capsule") || (truthy && k.EndsWith("cap"))) { p.headwear = Headwear.Cap; Note(rep, ref n, "șapcă", kv); }
                    else if (Has(v, "hat") && !Has(v, "chat")) { p.headwear = Headwear.BucketHat; Note(rep, ref n, "pălărie", kv); }
                }
                if (!p.headphones && (Has(v, "headphone", "headset", "earmuff") || (truthy && k.Contains("headphone")))) { p.headphones = true; Note(rep, ref n, "căști", kv); }
                if (!p.chain && (Has(v, "chain", "necklace", "pendant") || (truthy && (k.Contains("chain") || k.Contains("necklace"))))) { p.chain = true; Note(rep, ref n, "lanț", kv); }
                if (!p.earrings && (Has(v, "earring", "hoop", "piercing") || (truthy && k.Contains("earring")))) { p.earrings = true; Note(rep, ref n, "cercei", kv); }
            }
            var accCol = Find(flat, k => (k.Contains("hat") || k.Contains("cap") || k.Contains("beanie") || k.Contains("headwear") || k.Contains("bandana")) && IsColorKey(k), LooksLikeColor);
            if (accCol != null && TryColor(accCol.Value.Value, out Color acc)) { p.accessoryColor = acc; Note(rep, ref n, "culoare accesoriu", accCol.Value); }

            res.matchedFields = n;
            res.report = rep.ToString();
            return res;
        }

        // ------------------------------------------------------------------ utilitare
        static void Flatten(object node, string path, List<KeyValuePair<string, string>> outList)
        {
            if (node is Dictionary<string, object> d)
                foreach (var kv in d) Flatten(kv.Value, path.Length == 0 ? kv.Key : path + "." + kv.Key, outList);
            else if (node is List<object> l)
                for (int i = 0; i < l.Count; i++) Flatten(l[i], path + "[" + i + "]", outList);
            else
            {
                string v = node == null ? "" : node is bool b ? (b ? "true" : "false")
                         : node is double dd ? dd.ToString(CultureInfo.InvariantCulture) : node.ToString();
                outList.Add(new KeyValuePair<string, string>(path.ToLowerInvariant().Replace("_", "").Replace("-", ""), v));
            }
        }

        static KeyValuePair<string, string>? Find(List<KeyValuePair<string, string>> flat, Func<string, bool> keyPred, Func<string, bool> valuePred = null)
        {
            foreach (var kv in flat)
                if (keyPred(kv.Key) && (valuePred == null || valuePred(kv.Value)) && kv.Value.Length > 0) return kv;
            return null;
        }

        static void Note(StringBuilder sb, ref int n, string what, KeyValuePair<string, string> kv)
        {
            n++;
            sb.AppendLine($"  {what}  ←  {kv.Key} = \"{kv.Value}\"");
        }

        static bool IsColorKey(string k) => k.Contains("color") || k.Contains("colour") || k.Contains("tint") || k.Contains("hex");

        static bool LooksLikeColor(string v)
        {
            v = v.Trim().ToLowerInvariant();
            return v.StartsWith("#") || v.StartsWith("rgb") || v.StartsWith("hsl");
        }

        public static bool TryColor(string v, out Color c)
        {
            c = Color.white;
            if (string.IsNullOrEmpty(v)) return false;
            v = v.Trim();
            if (v.StartsWith("#") && ColorUtility.TryParseHtmlString(v, out c)) return true;
            string low = v.ToLowerInvariant();
            if (low.StartsWith("rgb"))
            {
                var parts = low.Substring(low.IndexOf('(') + 1).TrimEnd(')').Split(',');
                if (parts.Length >= 3 &&
                    float.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out float r) &&
                    float.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out float g) &&
                    float.TryParse(parts[2], NumberStyles.Float, CultureInfo.InvariantCulture, out float b))
                { c = new Color(r / 255f, g / 255f, b / 255f); return true; }
            }
            if (low.StartsWith("hsl"))
            {
                var parts = low.Substring(low.IndexOf('(') + 1).TrimEnd(')').Replace("%", "").Replace("deg", "").Split(',', ' ');
                var nums = new List<float>();
                foreach (var part in parts)
                    if (float.TryParse(part, NumberStyles.Float, CultureInfo.InvariantCulture, out float f)) nums.Add(f);
                if (nums.Count >= 3) { c = HslToRgb(nums[0] / 360f, nums[1] / 100f, nums[2] / 100f); return true; }
            }
            return false;
        }

        static Color HslToRgb(float h, float s, float l)
        {
            float v = l + s * Mathf.Min(l, 1f - l);
            float sv = v <= 0f ? 0f : 2f * (1f - l / v);
            return Color.HSVToRGB(Mathf.Repeat(h, 1f), sv, v);
        }

        static HairStyle MapHair(string v)
        {
            v = v.ToLowerInvariant();
            if (Has(v, "bald", "shaved", "nohair", "no_hair", "none")) return HairStyle.Bald;
            if (Has(v, "mohawk", "mohican", "liberty")) return HairStyle.Mohawk;
            if (Has(v, "afro", "fro", "coily")) return HairStyle.Afro;
            if (Has(v, "curly", "curls", "curl", "wavy_short", "statue", "david")) return HairStyle.Curly;
            if (Has(v, "ponytail", "pony")) return HairStyle.Ponytail;
            if (Has(v, "buzz", "crew", "fade", "skinhead")) return HairStyle.Buzz;
            if (Has(v, "bun", "topknot", "odango", "knot")) return HairStyle.Bun;
            if (Has(v, "spik", "messy", "punk", "anime", "spiky")) return HairStyle.Spiky;
            if (Has(v, "long", "braid", "wavy", "straight", "bob", "dread", "locs", "lob")) return HairStyle.Long;
            return HairStyle.Short; // buzzcut, crew, undercut, fade, pixie, short...
        }

        static bool TryGlasses(string value, bool explicitKey, out GlassesType g)
        {
            g = GlassesType.None;
            string v = value.ToLowerInvariant();
            // la chei generice (gear, face, eyes) acceptăm doar valori care chiar descriu ochelari
            if (!explicitKey && !Has(v, "glass", "shade", "visor", "goggle", "specs", "eyewear")) return false;
            if (Has(v, "visor", "goggle", "led", "cyberband")) { g = GlassesType.Visor; return true; }
            if (Has(v, "sunglass", "shades", "aviator", "dark_glass")) { g = GlassesType.Shades; return true; }
            if (Has(v, "round", "circle", "lennon")) { g = GlassesType.Round; return true; }
            if (Has(v, "square", "rect", "nerd", "frame", "glasses", "specs")) { g = GlassesType.Square; return true; }
            if (explicitKey && Has(v, "none", "false", "no")) { g = GlassesType.None; return true; }
            if (explicitKey && v == "true") { g = GlassesType.Square; return true; }
            return false;
        }

        static bool SkinFromWords(string v, out Color c)
        {
            v = v.ToLowerInvariant();
            var s = AvatarPalettes.Skin;
            c = s[2];
            if (Has(v, "very_light", "porcelain", "pale")) { c = s[0]; return true; }
            if (Has(v, "light", "fair")) { c = s[1]; return true; }
            if (Has(v, "medium", "tan", "olive")) { c = s[3]; return true; }
            if (Has(v, "very_dark", "ebony", "deep")) { c = s[6]; return true; }
            if (Has(v, "dark", "brown")) { c = s[5]; return true; }
            // „skin3”, „tone_4” etc. → index în paletă
            foreach (char ch in v)
                if (char.IsDigit(ch)) { c = s[Mathf.Clamp(ch - '0' - 1, 0, s.Length - 1)]; return true; }
            return false;
        }

        static bool ColorFromWords(string v, out Color c)
        {
            v = v.ToLowerInvariant();
            c = Color.white;
            if (Has(v, "pink", "magenta", "fuchsia")) { c = new Color(1f, 0.2f, 0.65f); return true; }
            if (Has(v, "purple", "violet")) { c = new Color(0.6f, 0.3f, 1f); return true; }
            if (Has(v, "cyan", "teal", "aqua")) { c = new Color(0.2f, 0.95f, 1f); return true; }
            if (Has(v, "blue")) { c = new Color(0.15f, 0.45f, 1f); return true; }
            if (Has(v, "green", "lime", "toxic")) { c = new Color(0.3f, 1f, 0.3f); return true; }
            if (Has(v, "yellow", "gold")) { c = new Color(1f, 0.8f, 0.15f); return true; }
            if (Has(v, "orange")) { c = new Color(1f, 0.5f, 0.1f); return true; }
            if (Has(v, "red", "crimson")) { c = new Color(1f, 0.15f, 0.2f); return true; }
            if (Has(v, "white", "silver")) { c = new Color(0.92f, 0.92f, 0.95f); return true; }
            if (Has(v, "black")) { c = new Color(0.08f, 0.08f, 0.1f); return true; }
            return false;
        }

        static bool UniverseGlow(string v, out Color c)
        {
            v = v.ToLowerInvariant();
            c = Color.cyan;
            if (Has(v, "raver", "rave")) { c = new Color(1f, 0.2f, 0.75f); return true; }
            if (Has(v, "cyber")) { c = new Color(0.2f, 1f, 0.9f); return true; }
            if (Has(v, "robo")) { c = new Color(0.35f, 0.75f, 1f); return true; }
            if (Has(v, "punk")) { c = new Color(1f, 0.3f, 0.15f); return true; }
            if (Has(v, "angel", "dark")) { c = new Color(0.65f, 0.3f, 1f); return true; }
            if (Has(v, "samurai")) { c = new Color(1f, 0.15f, 0.25f); return true; }
            if (Has(v, "alien")) { c = new Color(0.35f, 1f, 0.35f); return true; }
            if (Has(v, "street")) { c = new Color(1f, 0.6f, 0.15f); return true; }
            return false;
        }

        static bool Has(string v, params string[] words)
        {
            foreach (var w in words) if (v.Contains(w)) return true;
            return false;
        }
    }
}
