using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Stratul de „groove” peste orice animație de dans, calculat în fiecare cadru din beat și din melodie:
    ///  • capul dă din cap pe fiecare beat (head-bang ușor, mai tare la drop);
    ///  • pieptul „pompează” pe kick;
    ///  • umerii rulează pe contratimp (unde sunt hi-hat-urile);
    ///  • trunchiul se legănă stânga–dreapta pe 2 beat-uri și se răsucește pe măsură;
    ///  • în breakdown totul se domolește, în build crește treptat, la drop explodează.
    /// Rezultatul: chiar și cu 4–5 clipuri, dansul arată diferit la fiecare melodie și la fiecare secțiune.
    /// Rulează în LateUpdate, după Animator + IK, deci se adaugă peste mișcare fără s-o strice.
    /// </summary>
    [RequireComponent(typeof(Animator))]
    public class ProceduralGroove : MonoBehaviour
    {
        public BeatClock clock;
        public MusicAnalyzer music;
        [Range(0f, 2f)] public float intensity = 1f;

        [Header("Amplitudini (grade, la intensitate maximă)")]
        public float headNod = 18f;
        public float chestPump = 8f;
        public float shoulderRoll = 10f;
        public float torsoSway = 7f;
        public float torsoTwist = 10f;

        Animator anim;
        Transform head, neck, chest, spine, lShoulder, rShoulder;
        float smoothedK;

        void Awake()
        {
            anim = GetComponent<Animator>();
            if (!anim.isHuman) { enabled = false; return; }
            head = anim.GetBoneTransform(HumanBodyBones.Head);
            neck = anim.GetBoneTransform(HumanBodyBones.Neck);
            chest = anim.GetBoneTransform(HumanBodyBones.UpperChest);
            if (!chest) chest = anim.GetBoneTransform(HumanBodyBones.Chest);
            spine = anim.GetBoneTransform(HumanBodyBones.Spine);
            lShoulder = anim.GetBoneTransform(HumanBodyBones.LeftShoulder);
            rShoulder = anim.GetBoneTransform(HumanBodyBones.RightShoulder);
        }

        float SectionMultiplier()
        {
            if (!music) return 1f;
            switch (music.Section)
            {
                case MusicSection.Breakdown: return 0.3f;
                case MusicSection.Build: return 0.6f + 0.7f * music.BuildProgress;
                case MusicSection.Drop: return 1.8f;
                default: return 1f;
            }
        }

        void LateUpdate()
        {
            if (!clock) clock = BeatClock.Instance;
            if (!music) music = MusicAnalyzer.Instance;
            if (!clock) return;

            float energy = music ? music.Energy : 0.6f;
            float target = intensity * SectionMultiplier() * (0.35f + 0.85f * energy);
            smoothedK = Mathf.Lerp(smoothedK, target, 1f - Mathf.Exp(-Time.deltaTime * 4f));
            float k = smoothedK;
            if (k < 0.01f) return;

            float bp = (float)clock.BeatPosition;
            float ph = clock.BeatPhase;
            Vector3 right = transform.right, fwd = transform.forward, up = transform.up;

            // pe beat: lovitură scurtă, apoi revenire
            float hit = Mathf.Pow(1f - ph, 2.5f);
            float hiHat = music ? Mathf.Lerp(0.6f, 1.4f, Mathf.Clamp01(music.High * 4f)) : 1f;
            // contratimp: maxim la jumătatea beat-ului
            float off = Mathf.Pow(Mathf.Sin(ph * Mathf.PI), 4f) * hiHat;

            Rotate(neck, right, headNod * 0.4f * k * hit);
            Rotate(head, right, headNod * 0.6f * k * hit);
            Rotate(chest, right, chestPump * k * hit);

            Rotate(lShoulder, fwd, -shoulderRoll * k * off);
            Rotate(rShoulder, fwd, shoulderRoll * k * off);

            float sway = Mathf.Sin(bp * Mathf.PI);              // perioadă de 2 beat-uri
            float twist = Mathf.Sin(bp * Mathf.PI * 0.25f);     // perioadă de o măsură (4 beat-uri)
            Rotate(spine, fwd, torsoSway * k * sway);
            Rotate(spine, up, torsoTwist * k * twist);
            Rotate(head, fwd, -torsoSway * 0.6f * k * sway);    // capul compensează, rămâne „cu ochii pe public”
        }

        static void Rotate(Transform t, Vector3 axis, float degrees)
        {
            if (t) t.rotation = Quaternion.AngleAxis(degrees, axis) * t.rotation;
        }
    }
}
