using System;
using System.Collections.Generic;
using UnityEngine;

namespace RaveAvatar
{
    [Serializable]
    public class DanceMove
    {
        [Tooltip("Numele stării din Animator Controller (generat automat = numele clipului).")]
        public string stateName;
        public AnimationClip clip;
        [Tooltip("Câte beat-uri are o buclă a clipului. Ajustează din ochi dacă mișcarea pare pe contratimp.")]
        public int beatsPerLoop = 8;
        [Tooltip("Unde cade primul downbeat în clip (0..1 din durată).")]
        [Range(0f, 1f)] public float downbeatOffset = 0f;
        [Tooltip("0 = calm, 1 = foarte energic. Folosit la alegerea mișcării următoare.")]
        [Range(0f, 1f)] public float energy = 0.5f;
        public bool enabled = true;
    }

    /// <summary>Lista de mișcări de dans. Generată de Tools ▸ Rave Avatar ▸ 1. Construiește Animator.</summary>
    [CreateAssetMenu(menuName = "Rave Avatar/Dance Library", fileName = "DanceLibrary")]
    public class DanceLibrary : ScriptableObject
    {
        public List<DanceMove> moves = new List<DanceMove>();

        public int EnabledCount => moves.FindAll(m => m.enabled && m.clip != null).Count;
    }
}
