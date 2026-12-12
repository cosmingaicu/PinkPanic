using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace RaveAvatar
{
    /// <summary>Helperi uGUI: UI-ul e construit integral din cod, deci nu trebuie aranjat manual nimic în scenă.</summary>
    public static class UIFactory
    {
        public static readonly Color PanelBg = new Color(0.03f, 0.03f, 0.07f, 0.88f);
        public static readonly Color ButtonBg = new Color(0.12f, 0.12f, 0.2f, 1f);
        public static readonly Color Accent = new Color(1f, 0.2f, 0.7f, 1f);
        public static readonly Color TextCol = new Color(0.92f, 0.95f, 1f, 1f);

        static Font font;
        public static Font Font
        {
            get
            {
                if (font) return font;
                foreach (var n in new[] { "LegacyRuntime.ttf", "Arial.ttf" })
                {
                    try { font = Resources.GetBuiltinResource<Font>(n); } catch { font = null; }
                    if (font) break;
                }
                return font;
            }
        }

        public static Canvas CreateCanvas(string name, int sortOrder)
        {
            var go = new GameObject(name, typeof(RectTransform));
            var canvas = go.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = sortOrder;
            var scaler = go.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.matchWidthOrHeight = 0.5f;
            go.AddComponent<GraphicRaycaster>();
            EnsureEventSystem();
            return canvas;
        }

        public static void EnsureEventSystem()
        {
            if (EventSystem.current != null) return;
            var es = new GameObject("EventSystem", typeof(EventSystem));
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
            es.AddComponent<UnityEngine.InputSystem.UI.InputSystemUIInputModule>();
#else
            es.AddComponent<StandaloneInputModule>();
#endif
        }

        public static RectTransform Panel(Transform parent, string name, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            go.GetComponent<Image>().color = color;
            return (RectTransform)go.transform;
        }

        public static RectTransform Empty(Transform parent, string name)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            return (RectTransform)go.transform;
        }

        public static void Anchor(RectTransform rt, Vector2 min, Vector2 max, Vector2 pivot, Vector2 pos, Vector2 size)
        {
            rt.anchorMin = min; rt.anchorMax = max; rt.pivot = pivot;
            rt.anchoredPosition = pos; rt.sizeDelta = size;
        }

        public static Text Label(Transform parent, string text, int size, TextAnchor align = TextAnchor.MiddleLeft,
            FontStyle style = FontStyle.Normal, float height = -1)
        {
            var go = new GameObject("Label", typeof(RectTransform), typeof(Text));
            go.transform.SetParent(parent, false);
            var t = go.GetComponent<Text>();
            t.font = Font; t.text = text; t.fontSize = size; t.alignment = align; t.fontStyle = style;
            t.color = TextCol; t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.raycastTarget = false;
            var le = go.AddComponent<LayoutElement>();
            le.preferredHeight = height > 0 ? height : size * 1.4f;
            return t;
        }

        public static Button MakeButton(Transform parent, string text, Action onClick, Color bg, int fontSize = 24,
            float width = -1, float height = 54)
        {
            var go = new GameObject("Btn_" + text, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.color = bg;
            var b = go.GetComponent<Button>();
            var colors = b.colors;
            colors.highlightedColor = new Color(1.15f, 1.15f, 1.15f, 1f);
            colors.pressedColor = new Color(0.8f, 0.8f, 0.8f, 1f);
            b.colors = colors;
            b.onClick.AddListener(() => onClick?.Invoke());
            var le = go.AddComponent<LayoutElement>();
            le.preferredHeight = height; le.minHeight = height;
            if (width > 0) { le.preferredWidth = width; le.minWidth = width; }
            else le.flexibleWidth = 1;

            var label = Label(go.transform, text, fontSize, TextAnchor.MiddleCenter, FontStyle.Bold);
            var lrt = (RectTransform)label.transform;
            lrt.anchorMin = Vector2.zero; lrt.anchorMax = Vector2.one; lrt.offsetMin = Vector2.zero; lrt.offsetMax = Vector2.zero;
            return b;
        }

        public static Text ButtonLabel(Button b) => b.GetComponentInChildren<Text>();

        public static VerticalLayoutGroup VLayout(RectTransform rt, int spacing, int padding)
        {
            var v = rt.gameObject.AddComponent<VerticalLayoutGroup>();
            v.spacing = spacing;
            v.padding = new RectOffset(padding, padding, padding, padding);
            v.childControlHeight = true; v.childControlWidth = true;
            v.childForceExpandHeight = false; v.childForceExpandWidth = true;
            return v;
        }

        public static RectTransform HRow(Transform parent, float height, int spacing, TextAnchor align = TextAnchor.MiddleLeft)
        {
            var rt = Empty(parent, "Row");
            var h = rt.gameObject.AddComponent<HorizontalLayoutGroup>();
            h.spacing = spacing; h.childAlignment = align;
            h.childControlHeight = true; h.childControlWidth = true;
            h.childForceExpandHeight = false; h.childForceExpandWidth = false;
            var le = rt.gameObject.AddComponent<LayoutElement>();
            le.preferredHeight = height; le.minHeight = height;
            return rt;
        }

        public static Image Swatch(Transform parent, Color c, Action onClick, float size = 46)
        {
            var go = new GameObject("Swatch", typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.color = c.a < 0.01f ? new Color(0.25f, 0.25f, 0.3f) : new Color(c.r, c.g, c.b, 1f);
            go.GetComponent<Button>().onClick.AddListener(() => onClick?.Invoke());
            var le = go.AddComponent<LayoutElement>();
            le.preferredWidth = size; le.preferredHeight = size; le.minWidth = size; le.minHeight = size;
            var outline = go.AddComponent<Outline>();
            outline.effectColor = Color.white; outline.effectDistance = new Vector2(3, -3); outline.enabled = false;
            if (c.a < 0.01f)
            {
                var t = Label(go.transform, "A", 20, TextAnchor.MiddleCenter, FontStyle.Bold);
                var lrt = (RectTransform)t.transform;
                lrt.anchorMin = Vector2.zero; lrt.anchorMax = Vector2.one; lrt.offsetMin = Vector2.zero; lrt.offsetMax = Vector2.zero;
            }
            return img;
        }
    }
}
