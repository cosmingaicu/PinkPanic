using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Dansul sincronizat pe beat, pe UN singur Animator Controller comun pentru toate caracterele.
    ///  • Mișcările se schimbă doar pe început de măsură (la fiecare barsPerMove măsuri), cu crossfade de 1 beat.
    ///  • Viteza clipului = BPM-ul melodiei; un „phase lock” corectează continuu derapajul față de beat.
    ///  • Mișcarea-emblemă „mâinile spre public” e făcută cu IK Humanoid peste orice dans,
    ///    deci funcționează indiferent ce animații ai descărcat.
    ///  • Un mic „pump” al corpului pe fiecare beat.
    ///  • Mod DJ: mâinile pe console (pentru silueta DJ-ului din față).
    ///  • Reacție la melodie (MusicAnalyzer): alege mișcările după energie, schimbă mai des când e energie mare,
    ///    la DROP sare pe cea mai energică mișcare + mâinile spre public, în BREAKDOWN trece pe half-time cu
    ///    mâinile sus legănându-se, în BUILD crește treptat „pump”-ul. Variante în oglindă pentru diversitate.
    /// Necesită: Animator Controller cu IK Pass bifat pe Base Layer (setup-ul automat o face).
    /// </summary>
    [RequireComponent(typeof(Animator))]
    public class DanceController : MonoBehaviour
    {
        public DanceLibrary library;
        public BeatClock clock;

        [Header("Coregrafie")]
        public bool autoChoreography = true;
        [Min(1)] public int barsPerMove = 4;
        public float crossfadeBeats = 1f;
        [Range(0f, 1f)] public float phaseLockGain = 0.6f;
        [Tooltip("Cât de mult „pompează” corpul pe beat (fracție din trunchi).")]
        public float bounceAmount = 0.05f;

        [Header("Reacție vizibilă pe beat")]
        [Tooltip("Mișcarea accelerează pe beat și încetinește între beat-uri: dansul „lovește” pe kick.")]
        [Range(0f, 0.8f)] public float beatAccent = 0.6f;
        [Tooltip("Pumni în aer pe beat, la drop și când piesa are energie mare.")]
        [Range(0f, 1f)] public float fistPumps = 1f;
        [Tooltip("Săritura de la drop (fracție din trunchi).")]
        public float dropJump = 0.3f;
        public bool randomOrder = false;

        [Header("Reacție la melodie (MusicAnalyzer)")]
        public MusicAnalyzer music;
        [Tooltip("Alege mișcările după energia melodiei și reacționează la drop / breakdown / build.")]
        public bool followMusic = true;
        [Tooltip("Folosește aleator și varianta în oglindă a mișcării (stările „_M”, create de setup).")]
        public bool mirrorVariations = true;
        [Tooltip("În breakdown dansează la jumătate de tempo (half-time), ca la rave-uri.")]
        public bool halfTimeInBreakdown = true;
        [Range(0f, 1f)] public float handsUpInBreakdown = 1f;
        public int dropReachBars = 1;

        [Header("Mișcarea-emblemă: mâinile întinse spre public")]
        public bool enableReach = true;
        public Transform audienceTarget;
        [Tooltip("La a câta schimbare de mișcare apare automat (0 = niciodată automat).")]
        public int reachEveryNMoves = 2;
        public int reachBars = 2;
        [Range(0.5f, 1f)] public float reachExtension = 0.96f;
        public float reachSpread = 0.55f;
        public float reachLift = 0.3f;
        [Range(0f, 1f)] public float toAudienceBlend = 0.65f;
        [Range(0f, 1f)] public float lookAtWeight = 0.7f;
        [Tooltip("Experimental: orientarea palmelor (0 = lasă animația).")]
        [Range(0f, 1f)] public float palmRotationWeight = 0f;
        public Vector3 palmEuler = new Vector3(0, 0, 0);

        [Header("Mod DJ (mâinile pe console)")]
        public Transform leftHandTarget;
        public Transform rightHandTarget;
        public Transform lookTargetOverride;

        public bool IsReaching => reachTarget > 0.5f;
        public float ReachWeight => reachWeight;
        public string CurrentMoveName => Current != null ? Current.stateName + (mirrored ? " (oglindă)" : "") + (timeFactor < 1f ? " · half-time" : "") : "-";
        public event Action<bool> OnReachChanged;

        Animator anim;
        int currentMove = -1;
        int currentHash;
        int moveStartBeat;
        int movesPlayed;
        float reachWeight, reachTarget;
        bool manualReach;
        int reachUntilBeat = int.MinValue;
        bool subscribed, warned, musicSubscribed;
        float timeFactor = 1f;
        float handsUpWeight, handsUpTarget;
        float pumpWeight, pumpTarget;
        float jumpT = -1f;
        bool mirrored;
        readonly List<int> order = new List<int>();
        System.Random rng = new System.Random(42);

        DanceMove Current => library != null && currentMove >= 0 && currentMove < library.moves.Count ? library.moves[currentMove] : null;

        void Awake()
        {
            anim = GetComponent<Animator>();
            anim.applyRootMotion = false;
        }

        void OnEnable() => TrySubscribe();

        void OnDisable()
        {
            if (subscribed && clock) clock.OnBeat -= HandleBeat;
            subscribed = false;
            if (musicSubscribed && music) music.OnSectionChanged -= HandleSection;
            musicSubscribed = false;
        }

        void TrySubscribe()
        {
            if (subscribed) return;
            if (clock == null) clock = BeatClock.Instance;
            if (clock == null) return;
            clock.OnBeat += HandleBeat;
            subscribed = true;
        }

        void TrySubscribeMusic()
        {
            if (musicSubscribed) return;
            if (!music) music = MusicAnalyzer.Instance;
            if (!music) return;
            music.OnSectionChanged += HandleSection;
            musicSubscribed = true;
        }

        // ------------------------------------------------------------------ API public
        public void NextMove() { if (clock) PlayMove(NextIndex(), clock.CurrentBeat); }

        public void PlayMoveImmediately(int index) { if (clock) PlayMove(index, clock.CurrentBeat); }

        /// <summary>Mâinile spre public pentru N măsuri (pornește pe beat-ul următor).</summary>
        public void TriggerReach(int bars)
        {
            if (!clock) return;
            reachUntilBeat = clock.CurrentBeat + 1 + bars * clock.beatsPerBar;
            SetReachTarget(1f);
        }

        public void SetManualReach(bool on)
        {
            manualReach = on;
            SetReachTarget(on ? 1f : (reachUntilBeat > int.MinValue ? reachTarget : 0f));
        }

        public void ToggleManualReach() => SetManualReach(!manualReach);

        /// <summary>Resetează coregrafia (de ex. după swap de caracter sau schimbarea melodiei).</summary>
        public void Restart() { currentMove = -1; movesPlayed = 0; handsUpTarget = 0f; }

        // ------------------------------------------------------------------ melodie
        bool UseMusic => followMusic && music != null;

        float TargetEnergy()
        {
            if (!UseMusic) return 0.5f;
            switch (music.Section)
            {
                case MusicSection.Breakdown: return 0f;
                case MusicSection.Build: return 0.4f + 0.5f * music.BuildProgress;
                case MusicSection.Drop: return 1f;
                default: return music.Energy;
            }
        }

        int CurrentBarsPerMove()
        {
            if (!UseMusic) return barsPerMove;
            switch (music.Section)
            {
                case MusicSection.Drop: return 2;
                case MusicSection.Breakdown: return 8;
                case MusicSection.Build: return 4;
                default: return music.Energy > 0.75f ? Mathf.Max(1, barsPerMove / 2) : barsPerMove;
            }
        }

        float SectionBounce()
        {
            if (!UseMusic) return 1f;
            switch (music.Section)
            {
                case MusicSection.Breakdown: return 0.35f;
                case MusicSection.Build: return 1f + music.BuildProgress;
                case MusicSection.Drop: return 2.0f;
                default: return 0.7f + 0.6f * music.Energy;
            }
        }

        /// <summary>Mișcarea cu energia cea mai apropiată de țintă (cu puțin hazard, fără s-o repete pe cea curentă).</summary>
        int PickByEnergy(float target)
        {
            int best = -1; float bestScore = float.MaxValue; int count = 0;
            for (int i = 0; i < library.moves.Count; i++)
                if (library.moves[i].enabled && library.moves[i].clip != null) count++;
            for (int i = 0; i < library.moves.Count; i++)
            {
                var m = library.moves[i];
                if (!m.enabled || m.clip == null) continue;
                if (count > 1 && i == currentMove) continue;
                float score = Mathf.Abs(m.energy - target) + (float)rng.NextDouble() * 0.18f;
                if (score < bestScore) { bestScore = score; best = i; }
            }
            return best;
        }

        void HandleSection(MusicSection old, MusicSection now)
        {
            if (!followMusic || library == null || library.EnabledCount == 0 || !clock) return;
            if (leftHandTarget && rightHandTarget) { if (now == MusicSection.Drop) PlayMove(PickByEnergy(1f), clock.CurrentBeat); return; } // DJ
            int beat = clock.CurrentBeat;
            switch (now)
            {
                case MusicSection.Drop:
                    handsUpTarget = 0f;
                    jumpT = 0f; // săritură pe drop
                    PlayMove(PickByEnergy(1f), beat);
                    if (enableReach) TriggerReach(dropReachBars);
                    break;
                case MusicSection.Breakdown:
                    handsUpTarget = handsUpInBreakdown;
                    PlayMove(PickByEnergy(0f), beat, halfTimeInBreakdown ? 0.5f : 1f);
                    break;
                case MusicSection.Build:
                    handsUpTarget = 0f;
                    PlayMove(PickByEnergy(0.5f), beat);
                    break;
                default:
                    handsUpTarget = 0f;
                    break;
            }
        }

        // ------------------------------------------------------------------ beat
        void HandleBeat(int beat)
        {
            if (library == null || library.EnabledCount == 0)
            {
                if (!warned) { Debug.LogWarning("[RaveAvatar] DanceLibrary e gol: rulează Tools ▸ Rave Avatar ▸ Setup.", this); warned = true; }
                return;
            }

            if (reachUntilBeat != int.MinValue && beat >= reachUntilBeat)
            {
                reachUntilBeat = int.MinValue;
                if (!manualReach) SetReachTarget(0f);
            }

            bool downbeat = BeatClock.Mod(beat, clock.beatsPerBar) == 0;
            if (currentMove < 0)
            {
                PlayMove(NextIndex(), beat); // pornește imediat; schimbările ulterioare vin doar pe downbeat
                return;
            }

            int beatsInMove = beat - moveStartBeat;
            if (autoChoreography && downbeat && beatsInMove >= CurrentBarsPerMove() * clock.beatsPerBar)
            {
                movesPlayed++;
                bool calm = UseMusic && music.Section == MusicSection.Breakdown;
                if (enableReach && !calm && reachEveryNMoves > 0 && movesPlayed % reachEveryNMoves == 0)
                    TriggerReach(reachBars);
                PlayMove(NextIndex(), beat, calm && halfTimeInBreakdown ? 0.5f : 1f);
            }
        }

        int NextIndex()
        {
            order.Clear();
            for (int i = 0; i < library.moves.Count; i++)
                if (library.moves[i].enabled && library.moves[i].clip != null) order.Add(i);
            if (order.Count == 0) return -1;
            if (order.Count == 1) return order[0];
            if (UseMusic) return PickByEnergy(TargetEnergy());
            if (randomOrder)
            {
                int pick;
                do pick = order[rng.Next(order.Count)]; while (pick == currentMove);
                return pick;
            }
            int pos = order.IndexOf(currentMove);
            return order[(pos + 1) % order.Count];
        }

        void PlayMove(int index, int beat, float factor = 1f)
        {
            if (library == null || index < 0 || index >= library.moves.Count) return;
            var m = library.moves[index];
            int hash = Animator.StringToHash(m.stateName);
            // variantă în oglindă (stare „_M” creată de setup), aleasă la întâmplare
            bool mirror = false;
            if (mirrorVariations && rng.NextDouble() < 0.5)
            {
                int mh = Animator.StringToHash(m.stateName + "_M");
                if (anim.HasState(0, mh)) { hash = mh; mirror = true; }
            }
            if (!anim.HasState(0, hash))
            {
                Debug.LogWarning($"[RaveAvatar] Starea '{m.stateName}' nu există în Animator Controller. Reconstruiește Animator-ul.", this);
                return;
            }
            currentMove = index;
            currentHash = hash;
            moveStartBeat = beat;
            timeFactor = factor;
            mirrored = mirror;
            float fade = crossfadeBeats * clock.SecondsPerBeat;
            float offset = m.clip ? m.downbeatOffset * m.clip.length : 0f;
            anim.CrossFadeInFixedTime(hash, fade, 0, offset);
        }

        void SetReachTarget(float v)
        {
            bool was = reachTarget > 0.5f;
            reachTarget = v;
            if (was != (v > 0.5f)) OnReachChanged?.Invoke(v > 0.5f);
        }

        // ------------------------------------------------------------------ sincronizare viteză
        void Update()
        {
            TrySubscribe();
            TrySubscribeMusic();
            if (!clock) return;

            float spb = clock.SecondsPerBeat;
            reachWeight = Mathf.MoveTowards(reachWeight, reachTarget, Time.deltaTime / Mathf.Max(0.05f, spb));
            handsUpWeight = Mathf.MoveTowards(handsUpWeight, handsUpTarget, Time.deltaTime / Mathf.Max(0.05f, spb * 2f));
            if (UseMusic)
            {
                var sec = music.Section;
                pumpTarget = sec == MusicSection.Drop ? fistPumps
                           : (sec == MusicSection.Groove && music.Energy > 0.72f ? fistPumps * 0.7f : 0f);
            }
            else pumpTarget = 0f;
            pumpWeight = Mathf.MoveTowards(pumpWeight, pumpTarget, Time.deltaTime / Mathf.Max(0.05f, spb));
            if (jumpT >= 0f) { jumpT += Time.deltaTime; if (jumpT > spb) jumpT = -1f; }

            var m = Current;
            if (m == null || m.clip == null) return;

            float baseSpeed = (clock.bpm / 60f) * m.clip.length / Mathf.Max(1, m.beatsPerLoop) * timeFactor;
            float speed = baseSpeed;
            if (!anim.IsInTransition(0))
            {
                var st = anim.GetCurrentAnimatorStateInfo(0);
                if (st.shortNameHash == currentHash)
                {
                    double beatsSince = (clock.BeatPosition - moveStartBeat) * timeFactor;
                    float target = Mathf.Repeat((float)(beatsSince / m.beatsPerLoop) + m.downbeatOffset, 1f);
                    float actual = Mathf.Repeat(st.normalizedTime, 1f);
                    float err = Mathf.Repeat(target - actual + 0.5f, 1f) - 0.5f; // >0: suntem în urmă
                    if (Mathf.Abs(err) > 0.3f) anim.Play(currentHash, 0, target); // salt mare (tap/seek) → aliniere directă
                    else speed = baseSpeed * (1f + Mathf.Clamp(err * phaseLockGain * 4f, -0.35f, 0.35f));
                }
            }
            // accent pe beat: mai repede imediat după beat, mai încet înainte (media rămâne aceeași, deci sincronizarea nu se pierde)
            float accentE = UseMusic ? (0.3f + 0.7f * music.Energy) * (music.Section == MusicSection.Drop ? 1.3f : 1f) : 0.6f;
            float acc = Mathf.Min(0.8f, beatAccent * accentE);
            speed *= 1f + acc * Mathf.Cos(2f * Mathf.PI * clock.BeatPhase);
            anim.speed = speed;
        }

        // ------------------------------------------------------------------ IK: pump, mâini spre public, DJ
        void OnAnimatorIK(int layerIndex)
        {
            if (anim == null || !anim.isHuman) return;
            Transform hips = anim.GetBoneTransform(HumanBodyBones.Hips);
            Transform head = anim.GetBoneTransform(HumanBodyBones.Head);
            if (!hips || !head) return;
            float torso = Vector3.Distance(hips.position, head.position);
            Vector3 up = transform.up, right = transform.right, fwd = transform.forward;

            // „pump” pe beat
            if (clock && bounceAmount > 0f)
            {
                float dip = Mathf.Pow(1f - clock.BeatPhase, 3f);
                anim.bodyPosition -= up * (bounceAmount * SectionBounce() * torso * dip);
                if (jumpT >= 0f) anim.bodyPosition += up * (dropJump * torso * Mathf.Sin(Mathf.PI * Mathf.Clamp01(jumpT / clock.SecondsPerBeat)));
            }

            bool dj = leftHandTarget && rightHandTarget;
            Transform look = lookTargetOverride ? lookTargetOverride : audienceTarget;

            if (dj)
            {
                float bob = clock ? Mathf.Pow(1f - clock.BeatPhase, 2f) * torso * 0.03f : 0f;
                SetHand(AvatarIKGoal.LeftHand, AvatarIKHint.LeftElbow, leftHandTarget.position + up * bob, -1, 1f, torso);
                SetHand(AvatarIKGoal.RightHand, AvatarIKHint.RightElbow, rightHandTarget.position + up * bob, 1, 1f, torso);
            }
            else if ((enableReach && reachWeight > 0.001f) || handsUpWeight > 0.001f || pumpWeight > 0.001f)
            {
                Transform chest = anim.GetBoneTransform(HumanBodyBones.UpperChest);
                if (!chest) chest = anim.GetBoneTransform(HumanBodyBones.Chest);
                if (!chest) chest = anim.GetBoneTransform(HumanBodyBones.Spine);
                Vector3 toAud = audienceTarget ? (audienceTarget.position - chest.position).normalized : fwd;
                Vector3 dir = Vector3.Slerp(fwd, toAud, toAudienceBlend);
                float breathe = clock ? 0.93f + 0.07f * Mathf.Pow(1f - clock.BeatPhase, 2f) : 1f;
                float wr = enableReach ? Mathf.SmoothStep(0f, 1f, reachWeight) : 0f;
                float wp = Mathf.SmoothStep(0f, 1f, pumpWeight) * (1f - wr);
                float wu = Mathf.SmoothStep(0f, 1f, handsUpWeight) * (1f - wr) * (1f - wp);
                float total = wr + wp + wu;
                float w = Mathf.Clamp01(total);
                float blend = total > 1e-4f ? wr / total : 1f;   // cât din brațe merg spre public
                bool dropNow = UseMusic && music.Section == MusicSection.Drop;
                float hit = clock ? Mathf.Pow(1f - clock.BeatPhase, 2f) : 0f;
                int hitSide = clock && BeatClock.Mod(clock.CurrentBeat, 2) == 0 ? -1 : 1;
                float sway = clock ? Mathf.Sin((float)clock.BeatPosition * Mathf.PI * 0.5f) * 18f : 0f;

                for (int s = -1; s <= 1; s += 2)
                {
                    var upper = anim.GetBoneTransform(s < 0 ? HumanBodyBones.LeftUpperArm : HumanBodyBones.RightUpperArm);
                    var lower = anim.GetBoneTransform(s < 0 ? HumanBodyBones.LeftLowerArm : HumanBodyBones.RightLowerArm);
                    var hand = anim.GetBoneTransform(s < 0 ? HumanBodyBones.LeftHand : HumanBodyBones.RightHand);
                    if (!upper || !lower || !hand) continue;
                    float armLen = Vector3.Distance(upper.position, lower.position) + Vector3.Distance(lower.position, hand.position);
                    Vector3 reachDir = (dir + right * s * reachSpread + up * reachLift).normalized;
                    Vector3 upDir = Quaternion.AngleAxis(sway, fwd) * (up * 0.95f + right * s * 0.35f + fwd * 0.2f).normalized;
                    // pumn în aer: brațul se întinde în sus pe beat (la drop ambele, altfel alternativ stânga/dreapta)
                    Vector3 pumpDir = (up + right * s * 0.18f + fwd * 0.25f).normalized;
                    float side = dropNow ? 1f : (s == hitSide ? 1f : 0.35f);
                    float pumpExt = Mathf.Lerp(0.55f, 0.98f, hit * side);
                    Vector3 armDir = total > 1e-4f ? (reachDir * wr + pumpDir * wp + upDir * wu).normalized : reachDir;
                    float ext = total > 1e-4f ? (reachExtension * breathe * wr + pumpExt * wp + 0.95f * wu) / total : reachExtension;
                    Vector3 target = upper.position + armDir * armLen * ext;
                    var goal = s < 0 ? AvatarIKGoal.LeftHand : AvatarIKGoal.RightHand;
                    var hint = s < 0 ? AvatarIKHint.LeftElbow : AvatarIKHint.RightElbow;
                    anim.SetIKPositionWeight(goal, w);
                    anim.SetIKPosition(goal, target);
                    anim.SetIKHintPositionWeight(hint, w * 0.6f);
                    anim.SetIKHintPosition(hint, upper.position + armDir * armLen * 0.5f - up * armLen * 0.12f * blend + right * s * armLen * (0.1f + 0.15f * (1f - blend)));
                    if (palmRotationWeight > 0f && blend > 0.5f)
                    {
                        anim.SetIKRotationWeight(goal, w * palmRotationWeight);
                        anim.SetIKRotation(goal, Quaternion.LookRotation(armDir, up) * Quaternion.Euler(palmEuler));
                    }
                }
            }
            else
            {
                anim.SetIKPositionWeight(AvatarIKGoal.LeftHand, 0f);
                anim.SetIKPositionWeight(AvatarIKGoal.RightHand, 0f);
                anim.SetIKHintPositionWeight(AvatarIKHint.LeftElbow, 0f);
                anim.SetIKHintPositionWeight(AvatarIKHint.RightElbow, 0f);
                anim.SetIKRotationWeight(AvatarIKGoal.LeftHand, 0f);
                anim.SetIKRotationWeight(AvatarIKGoal.RightHand, 0f);
            }

            if (look && lookAtWeight > 0f)
            {
                float lw = dj ? lookAtWeight : lookAtWeight * (0.35f + 0.65f * Mathf.Max(reachWeight, handsUpWeight * 0.5f));
                anim.SetLookAtWeight(lw, 0.15f, 0.8f, 0f, 0.5f);
                anim.SetLookAtPosition(look.position);
            }
        }

        void SetHand(AvatarIKGoal goal, AvatarIKHint hint, Vector3 pos, int side, float w, float torso)
        {
            anim.SetIKPositionWeight(goal, w);
            anim.SetIKPosition(goal, pos);
            anim.SetIKHintPositionWeight(hint, w * 0.7f);
            anim.SetIKHintPosition(hint, pos + transform.right * side * torso * 0.35f - transform.forward * torso * 0.3f);
        }
    }
}
