using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Camera: în editor, cadru frontal pe avatar; pe scenă, unghi ușor de jos, din mijlocul publicului,
    /// ca umanoidul să pară uriaș. Alternează lent două încadrări la 8 măsuri, cu sway și „kick” pe downbeat.
    /// </summary>
    [RequireComponent(typeof(Camera))]
    public class CameraRig : MonoBehaviour
    {
        public enum Mode { Editor, Stage, Solo }
        public Mode mode = Mode.Editor;
        public BeatClock clock;
        public Vector3 editorOrigin;
        public float baseFov = 58f;
        public bool autoShots = true;

        [Header("Solo (doar robotul)")]
        public Vector3 soloLookAt = new Vector3(0f, 1.05f, 0f);
        public float soloDistance = 4.8f;
        [Tooltip("Camera puțin mai jos decât pieptul → robotul pare mai impunător.")]
        public float soloCameraHeight = 0.75f;
        [Tooltip("Cât spațiu trebuie să încapă pe verticală și pe orizontală (m), ca robotul să se vadă întreg pe orice ecran.")]
        public Vector2 soloFrame = new Vector2(2.0f, 2.5f);

        Camera cam;
        int shot;
        float shotBlend;
        float kick;
        bool subscribed;

        // încadrările scenei: (poziție, punct privit)
        static readonly Vector3[] ShotPos = { new Vector3(0f, 1.7f, 30f), new Vector3(-6f, 1.4f, 20f) };
        static readonly Vector3[] ShotLook = { new Vector3(0f, 9.5f, 0f), new Vector3(0f, 11.5f, 0f) };

        void Awake()
        {
            cam = GetComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            if (cam.backgroundColor == default) cam.backgroundColor = Color.black;
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 400f;
            cam.allowHDR = true;
        }

        void TrySubscribe()
        {
            if (subscribed) return;
            if (!clock) clock = BeatClock.Instance;
            if (!clock) return;
            clock.OnBar += HandleBar; clock.OnBeat += HandleBeat; subscribed = true;
        }

        void OnDisable()
        {
            if (subscribed && clock) { clock.OnBar -= HandleBar; clock.OnBeat -= HandleBeat; }
            subscribed = false;
        }

        void HandleBeat(int b) { if (BeatClock.Mod(b, clock.beatsPerBar) == 0) kick = 1f; }
        public void SetBackground(Color c) { if (!cam) cam = GetComponent<Camera>(); cam.backgroundColor = c; }
        void HandleBar(int bar) { if (autoShots && mode == Mode.Stage && bar % 8 == 0 && bar > 0) shot = 1 - shot; }

        public void SetMode(Mode m)
        {
            mode = m;
            shot = 0;
            shotBlend = 0f;
            Snap();
        }

        void Snap()
        {
            GetTarget(out var pos, out var look);
            transform.position = pos;
            transform.LookAt(look);
            shotBlend = shot;
        }

        void GetTarget(out Vector3 pos, out Vector3 look)
        {
            if (mode == Mode.Solo)
            {
                float ts = Time.time;
                pos = new Vector3(Mathf.Sin(ts * 0.17f) * 0.35f, soloCameraHeight + Mathf.Sin(ts * 0.23f) * 0.05f, soloDistance);
                look = soloLookAt;
                return;
            }
            if (mode == Mode.Editor)
            {
                pos = editorOrigin + new Vector3(-0.75f, 1.2f, 3.4f);
                look = editorOrigin + new Vector3(-0.75f, 1.02f, 0f);
                return;
            }
            float t = Time.time;
            float f = Mathf.SmoothStep(0f, 1f, shotBlend);
            pos = Vector3.Lerp(ShotPos[0], ShotPos[1], f);
            look = Vector3.Lerp(ShotLook[0], ShotLook[1], f);
            pos += new Vector3(Mathf.Sin(t * 0.21f) * 1.5f, Mathf.Sin(t * 0.37f) * 0.15f, Mathf.Sin(t * 0.13f) * 1.2f);
        }

        void LateUpdate()
        {
            TrySubscribe();
            if (mode == Mode.Stage)
                shotBlend = Mathf.MoveTowards(shotBlend, shot, Time.deltaTime * 0.25f); // tranziție lentă (~4 s)
            GetTarget(out var pos, out var look);
            transform.position = Vector3.Lerp(transform.position, pos, 1f - Mathf.Exp(-Time.deltaTime * 3f));
            var rot = Quaternion.LookRotation(look - transform.position);
            transform.rotation = Quaternion.Slerp(transform.rotation, rot, 1f - Mathf.Exp(-Time.deltaTime * 4f));

            kick = Mathf.MoveTowards(kick, 0f, Time.deltaTime * 4f);
            if (mode == Mode.Solo)
            {
                // încadrare adaptivă: robotul (cu mâinile sus) încape și pe ecran lat, și pe telefon ținut vertical
                float aspect = Mathf.Max(0.2f, cam.aspect);
                float vNeed = 2f * Mathf.Atan(soloFrame.y * 0.5f / soloDistance) * Mathf.Rad2Deg;
                float hNeed = 2f * Mathf.Atan(soloFrame.x * 0.5f / soloDistance);
                float vFromH = 2f * Mathf.Atan(Mathf.Tan(hNeed * 0.5f) / aspect) * Mathf.Rad2Deg;
                cam.fieldOfView = Mathf.Clamp(Mathf.Max(vNeed, vFromH) * 1.05f, 20f, 100f) - kick * 0.6f;
            }
            else
                cam.fieldOfView = (mode == Mode.Editor ? 40f : baseFov) - kick * (mode == Mode.Stage ? 1.2f : 0f);
        }
    }
}
