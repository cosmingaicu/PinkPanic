using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Taste, compatibil cu ambele sisteme de input ale Unity
    /// (Input Manager vechi sau pachetul Input System, implicit în Unity 6).
    /// </summary>
    public static class KeyInput
    {
        public static bool Down(KeyCode k)
        {
#if ENABLE_LEGACY_INPUT_MANAGER
            return Input.GetKeyDown(k);
#elif ENABLE_INPUT_SYSTEM
            var kb = UnityEngine.InputSystem.Keyboard.current;
            if (kb == null) return false;
            var key = Map(k);
            return key != UnityEngine.InputSystem.Key.None && kb[key].wasPressedThisFrame;
#else
            return false;
#endif
        }

#if !ENABLE_LEGACY_INPUT_MANAGER && ENABLE_INPUT_SYSTEM
        static UnityEngine.InputSystem.Key Map(KeyCode k)
        {
            switch (k)
            {
                case KeyCode.Alpha1: return UnityEngine.InputSystem.Key.Digit1;
                case KeyCode.Alpha2: return UnityEngine.InputSystem.Key.Digit2;
                case KeyCode.Alpha3: return UnityEngine.InputSystem.Key.Digit3;
                case KeyCode.Alpha4: return UnityEngine.InputSystem.Key.Digit4;
                case KeyCode.Space: return UnityEngine.InputSystem.Key.Space;
                case KeyCode.Return: return UnityEngine.InputSystem.Key.Enter;
                case KeyCode.Escape: return UnityEngine.InputSystem.Key.Escape;
                case KeyCode.UpArrow: return UnityEngine.InputSystem.Key.UpArrow;
                case KeyCode.DownArrow: return UnityEngine.InputSystem.Key.DownArrow;
                case KeyCode.N: return UnityEngine.InputSystem.Key.N;
                case KeyCode.T: return UnityEngine.InputSystem.Key.T;
                case KeyCode.M: return UnityEngine.InputSystem.Key.M;
                case KeyCode.H: return UnityEngine.InputSystem.Key.H;
                case KeyCode.G: return UnityEngine.InputSystem.Key.G;
                case KeyCode.R: return UnityEngine.InputSystem.Key.R;
                case KeyCode.D: return UnityEngine.InputSystem.Key.D;
                case KeyCode.L: return UnityEngine.InputSystem.Key.L;
                case KeyCode.B: return UnityEngine.InputSystem.Key.B;
                default: return UnityEngine.InputSystem.Key.None;
            }
        }
#endif
    }
}
