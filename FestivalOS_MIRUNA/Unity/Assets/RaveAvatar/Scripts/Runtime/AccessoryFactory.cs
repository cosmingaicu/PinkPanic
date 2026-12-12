using UnityEngine;

namespace RaveAvatar
{
    /// <summary>
    /// Accesorii procedurale în spațiul capului (aceleași convenții ca AvatarPartFactory):
    /// șapcă, căciulă, pălărie bucket, bandană (pe fața de jos), căști de DJ, cercei.
    /// Lanțul e construit separat, în spațiul gâtului (atașat de piept, nu de cap).
    /// </summary>
    public static class AccessoryFactory
    {
        const float PI = Mathf.PI;

        public static Mesh BuildHeadwear(Headwear type, Vector3 r)
        {
            if (type == Headwear.None) return null;
            var mb = new MeshBuilder();
            switch (type)
            {
                case Headwear.Cap:
                    // calota + cozorocul în față
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.08f, -0.02f), new Vector3(-10, 0, 0), r * 1.09f), 10, 28, 0, 0.5f * PI);
                    mb.AddCylinder(MeshBuilder.TRS(new Vector3(0, 0.22f, r.z * 0.8f), new Vector3(10, 0, 0), new Vector3(r.x * 0.9f, 0.03f, 0.75f)),
                        20, -0.5f * PI, 0.5f * PI, true);
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 1.12f, -0.02f), Vector3.zero, Vector3.one * 0.07f), 4, 8); // butonul din vârf
                    break;

                case Headwear.Beanie:
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.12f, -0.04f), new Vector3(-12, 0, 0), new Vector3(r.x * 1.1f, 1.15f, r.z * 1.1f)), 10, 28, 0, 0.52f * PI);
                    mb.AddTorus(MeshBuilder.TRS(new Vector3(0, 0.12f, -0.04f), new Vector3(-12, 0, 0), new Vector3(r.x * 1.1f, 1f, r.z * 1.1f)), 1f, 0.12f, 32, 6);
                    break;

                case Headwear.BucketHat:
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.1f, -0.02f), new Vector3(-6, 0, 0), r * 1.12f), 10, 28, 0, 0.5f * PI);
                    // borul înclinat în jos, ca o bandă de sferă mai mare
                    mb.AddSphere(MeshBuilder.TRS(new Vector3(0, 0.62f, -0.02f), new Vector3(-6, 0, 0), new Vector3(r.x * 1.65f, 0.75f, r.z * 1.6f)), 2, 32, 0.5f * PI, 0.72f * PI);
                    break;

                case Headwear.Bandana:
                    // acoperă partea de jos a feței (stil rave)
                    mb.AddSphere(Matrix4x4.Scale(r * 1.05f), 6, 20, 0.6f * PI, 0.9f * PI, -0.48f * PI, 0.48f * PI);
                    break;
            }
            return mb.ToMesh("Headwear_" + type);
        }

        public static Mesh BuildHeadphones(Vector3 r)
        {
            var mb = new MeshBuilder();
            // arcul peste cap (inel în planul XY, de la o ureche la alta)
            mb.AddTorus(MeshBuilder.TRS(new Vector3(0, 0.02f, -0.05f), new Vector3(90, 0, 0), new Vector3(r.x * 1.16f, 1f, 1.18f)),
                1f, 0.05f, 28, 6, 0.5f * PI, 1.5f * PI);
            // cupele (cilindri pe axa X)
            for (int s = -1; s <= 1; s += 2)
            {
                float x = s > 0 ? r.x * 1.03f + 0.2f : -r.x * 1.03f; // cilindrul se întinde 0.2 spre -X de la poziție
                mb.AddCylinder(MeshBuilder.TRS(new Vector3(x, -0.05f, -0.05f), new Vector3(0, 0, 90), new Vector3(0.34f, 0.2f, 0.34f)), 18, -PI, PI, true);
                mb.AddTorus(MeshBuilder.TRS(new Vector3(s * (r.x * 1.03f + 0.03f), -0.05f, -0.05f), new Vector3(0, 0, 90), Vector3.one), 0.3f, 0.06f, 18, 5);
            }
            return mb.ToMesh("Headphones");
        }

        public static Mesh BuildEarrings(Vector3 r)
        {
            var mb = new MeshBuilder();
            for (int s = -1; s <= 1; s += 2)
                mb.AddTorus(MeshBuilder.TRS(new Vector3(s * r.x * 1.0f, -0.42f, -0.05f), new Vector3(0, 0, 90), Vector3.one), 0.09f, 0.02f, 14, 4);
            return mb.ToMesh("Earrings");
        }

        /// <summary>Lanț în jurul gâtului, din zale mici alternate. Spațiul: origine la baza gâtului, 1 unitate = jumătate de cap.</summary>
        public static Mesh BuildChain(Vector3 r)
        {
            var mb = new MeshBuilder();
            const int links = 34;
            float rx = r.x * 1.25f, rz = r.z * 1.15f;
            for (int i = 0; i < links; i++)
            {
                float a = i / (float)links * PI * 2f;
                // atârnă mai jos în față (+Z) decât la spate
                float y = -0.25f - 0.35f * Mathf.Max(0f, Mathf.Cos(a));
                var pos = new Vector3(Mathf.Sin(a) * rx, y, Mathf.Cos(a) * rz);
                var tangent = new Vector3(Mathf.Cos(a) * rx, 0f, -Mathf.Sin(a) * rz).normalized;
                var rot = Quaternion.LookRotation(tangent, Vector3.up) * Quaternion.Euler(0, 0, i % 2 == 0 ? 0f : 90f);
                // zaua: tor alungit pe direcția lanțului
                mb.AddTorus(Matrix4x4.TRS(pos, rot * Quaternion.Euler(90, 0, 0), new Vector3(1f, 1f, 1.5f)), 0.06f, 0.018f, 10, 4);
            }
            return mb.ToMesh("Chain");
        }
    }
}
