using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace RaveAvatar
{
    /// <summary>
    /// Generator mic de mesh-uri procedurale (sferă/calotă, cilindru, con, cutie, tor).
    /// Folosit pentru păr, ochelari, glugă și plăcuța feței: zero asset-uri externe,
    /// nimic care să se „rupă” la rig, pentru că piesele sunt rigide și atașate de osul capului.
    /// Convenție: unghiul φ = 0 e spre +Z (fața personajului), θ = 0 e în sus (+Y).
    /// </summary>
    public class MeshBuilder
    {
        readonly List<Vector3> verts = new List<Vector3>();
        readonly List<Vector3> norms = new List<Vector3>();
        readonly List<Vector2> uvs = new List<Vector2>();
        readonly List<int> tris = new List<int>();

        public int VertexCount => verts.Count;

        static Vector3 Dir(float theta, float phi) =>
            new Vector3(Mathf.Sin(theta) * Mathf.Sin(phi), Mathf.Cos(theta), Mathf.Sin(theta) * Mathf.Cos(phi));

        void AddVertex(Matrix4x4 m, Matrix4x4 nm, Vector3 p, Vector3 n, Vector2 uv)
        {
            verts.Add(m.MultiplyPoint3x4(p));
            norms.Add(nm.MultiplyVector(n).normalized);
            uvs.Add(uv);
        }

        /// <summary>Grilă (rows+1)x(cols+1) deja adăugată începând cu indexul start.</summary>
        void AddGridTriangles(int start, int rows, int cols)
        {
            for (int i = 0; i < rows; i++)
            for (int j = 0; j < cols; j++)
            {
                int a = start + i * (cols + 1) + j;
                int b = a + cols + 1;
                tris.Add(a); tris.Add(b); tris.Add(a + 1);
                tris.Add(a + 1); tris.Add(b); tris.Add(b + 1);
            }
        }

        /// <summary>Sferă unitară (sau o porțiune din ea), transformată de m.</summary>
        public void AddSphere(Matrix4x4 m, int latSeg, int lonSeg,
            float theta0 = 0f, float theta1 = Mathf.PI, float phi0 = -Mathf.PI, float phi1 = Mathf.PI)
        {
            var nm = m.inverse.transpose;
            int start = verts.Count;
            for (int i = 0; i <= latSeg; i++)
            {
                float vt = (float)i / latSeg;
                float th = Mathf.Lerp(theta0, theta1, vt);
                for (int j = 0; j <= lonSeg; j++)
                {
                    float ut = (float)j / lonSeg;
                    float ph = Mathf.Lerp(phi0, phi1, ut);
                    Vector3 p = Dir(th, ph);
                    AddVertex(m, nm, p, p, new Vector2(ut, 1f - vt));
                }
            }
            AddGridTriangles(start, latSeg, lonSeg);
        }

        /// <summary>Cilindru cu raza 1, y între 0 și 1 (opțional doar un arc φ0..φ1).</summary>
        public void AddCylinder(Matrix4x4 m, int seg, float phi0 = -Mathf.PI, float phi1 = Mathf.PI, bool caps = false)
        {
            var nm = m.inverse.transpose;
            int start = verts.Count;
            for (int i = 0; i <= 1; i++)
            {
                float y = 1 - i; // rândul 0 sus, ca la sferă (păstrează orientarea triunghiurilor)
                for (int j = 0; j <= seg; j++)
                {
                    float ut = (float)j / seg;
                    float ph = Mathf.Lerp(phi0, phi1, ut);
                    var n = new Vector3(Mathf.Sin(ph), 0, Mathf.Cos(ph));
                    AddVertex(m, nm, new Vector3(n.x, y, n.z), n, new Vector2(ut, y));
                }
            }
            AddGridTriangles(start, 1, seg);

            if (!caps) return;
            for (int c = 0; c < 2; c++)
            {
                float y = c == 0 ? 1 : 0;
                var n = c == 0 ? Vector3.up : Vector3.down;
                int center = verts.Count;
                AddVertex(m, nm, new Vector3(0, y, 0), n, new Vector2(0.5f, 0.5f));
                for (int j = 0; j <= seg; j++)
                {
                    float ph = Mathf.Lerp(phi0, phi1, (float)j / seg);
                    var p = new Vector3(Mathf.Sin(ph), y, Mathf.Cos(ph));
                    AddVertex(m, nm, p, n, new Vector2(p.x * 0.5f + 0.5f, p.z * 0.5f + 0.5f));
                }
                for (int j = 0; j < seg; j++)
                {
                    if (c == 0) { tris.Add(center); tris.Add(center + 1 + j); tris.Add(center + 2 + j); }
                    else { tris.Add(center); tris.Add(center + 2 + j); tris.Add(center + 1 + j); }
                }
            }
        }

        /// <summary>Con: bază cu raza 1 la y=0, vârf la y=1.</summary>
        public void AddCone(Matrix4x4 m, int seg)
        {
            var nm = m.inverse.transpose;
            for (int j = 0; j < seg; j++)
            {
                float p0 = Mathf.PI * 2f * j / seg - Mathf.PI;
                float p1 = Mathf.PI * 2f * (j + 1) / seg - Mathf.PI;
                float pm = (p0 + p1) * 0.5f;
                var b0 = new Vector3(Mathf.Sin(p0), 0, Mathf.Cos(p0));
                var b1 = new Vector3(Mathf.Sin(p1), 0, Mathf.Cos(p1));
                var nApex = new Vector3(Mathf.Sin(pm), 0.5f, Mathf.Cos(pm)).normalized;
                int s = verts.Count;
                AddVertex(m, nm, Vector3.up, nApex, new Vector2(0.5f, 1));
                AddVertex(m, nm, b0, new Vector3(b0.x, 0.5f, b0.z).normalized, new Vector2(0, 0));
                AddVertex(m, nm, b1, new Vector3(b1.x, 0.5f, b1.z).normalized, new Vector2(1, 0));
                tris.Add(s); tris.Add(s + 1); tris.Add(s + 2);
            }
        }

        /// <summary>Cub unitar centrat în origine (latura 1).</summary>
        public void AddBox(Matrix4x4 m)
        {
            var nm = m.inverse.transpose;
            Vector3[] dirs = { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back };
            foreach (var n in dirs)
            {
                Vector3 u = Mathf.Abs(n.y) > 0.5f ? Vector3.right : Vector3.up;
                Vector3 v = Vector3.Cross(n, u);
                Vector3 c = n * 0.5f;
                int s = verts.Count;
                AddVertex(m, nm, c - u * 0.5f - v * 0.5f, n, new Vector2(0, 0));
                AddVertex(m, nm, c + u * 0.5f - v * 0.5f, n, new Vector2(1, 0));
                AddVertex(m, nm, c + u * 0.5f + v * 0.5f, n, new Vector2(1, 1));
                AddVertex(m, nm, c - u * 0.5f + v * 0.5f, n, new Vector2(0, 1));
                tris.Add(s); tris.Add(s + 1); tris.Add(s + 2);
                tris.Add(s); tris.Add(s + 2); tris.Add(s + 3);
            }
        }

        /// <summary>Tor în planul XZ (inel în jurul axei Y). Rotește cu 90° pe X ca să fie în planul XY.</summary>
        public void AddTorus(Matrix4x4 m, float majorR, float minorR, int segMajor, int segMinor,
            float phi0 = -Mathf.PI, float phi1 = Mathf.PI)
        {
            var nm = m.inverse.transpose;
            int start = verts.Count;
            for (int i = 0; i <= segMinor; i++)
            {
                float psi = Mathf.PI * 2f * i / segMinor;
                for (int j = 0; j <= segMajor; j++)
                {
                    float ut = (float)j / segMajor;
                    float ph = Mathf.Lerp(phi0, phi1, ut);
                    var d = new Vector3(Mathf.Sin(ph), 0, Mathf.Cos(ph));
                    var n = d * Mathf.Cos(psi) + Vector3.up * Mathf.Sin(psi);
                    AddVertex(m, nm, d * majorR + n * minorR, n, new Vector2(ut, (float)i / segMinor));
                }
            }
            AddGridTriangles(start, segMinor, segMajor);
        }

        /// <summary>
        /// Șuviță: tub cu secțiune triunghiulară care urmează o polilinie, subțiat spre vârf.
        /// UV.y = 0 la rădăcină → 1 la vârf (shaderele folosesc asta pentru lumina care „curge” pe fir).
        /// </summary>
        public void AddStrand(List<Vector3> pts, float r0, float r1, int sides = 3)
        {
            int n = pts.Count;
            if (n < 2) return;
            int start = verts.Count;
            Vector3 prevNormal = Vector3.zero;
            for (int i = 0; i < n; i++)
            {
                Vector3 tan = (i < n - 1 ? pts[i + 1] - pts[i] : pts[i] - pts[i - 1]).normalized;
                if (tan.sqrMagnitude < 1e-8f) tan = Vector3.up;
                // cadru transportat paralel (fără răsuciri bruște)
                Vector3 nrm = i == 0 ? Vector3.Cross(tan, Mathf.Abs(tan.y) < 0.9f ? Vector3.up : Vector3.right).normalized
                                     : (prevNormal - tan * Vector3.Dot(prevNormal, tan)).normalized;
                if (nrm.sqrMagnitude < 1e-8f) nrm = Vector3.Cross(tan, Vector3.right).normalized;
                prevNormal = nrm;
                Vector3 bin = Vector3.Cross(tan, nrm);
                float t = (float)i / (n - 1);
                float rad = Mathf.Lerp(r0, r1, t);
                for (int k = 0; k < sides; k++)
                {
                    float a = Mathf.PI * 2f * k / sides;
                    Vector3 dir = nrm * Mathf.Cos(a) + bin * Mathf.Sin(a);
                    verts.Add(pts[i] + dir * rad);
                    norms.Add(dir);
                    uvs.Add(new Vector2((float)k / sides, t));
                }
            }
            for (int i = 0; i < n - 1; i++)
            for (int k = 0; k < sides; k++)
            {
                int a = start + i * sides + k;
                int b = start + i * sides + (k + 1) % sides;
                int c = a + sides;
                int d = b + sides;
                tris.Add(a); tris.Add(c); tris.Add(b);
                tris.Add(b); tris.Add(c); tris.Add(d);
            }
        }

        public Mesh ToMesh(string name)
        {
            var mesh = new Mesh { name = name };
            if (verts.Count > 65000) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(verts);
            mesh.SetNormals(norms);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateBounds();
            return mesh;
        }

        // Helpers pentru matrici
        public static Matrix4x4 TRS(Vector3 pos, Vector3 euler, Vector3 scale) =>
            Matrix4x4.TRS(pos, Quaternion.Euler(euler), scale);
        public static Matrix4x4 TRS(Vector3 pos, Quaternion rot, Vector3 scale) =>
            Matrix4x4.TRS(pos, rot, scale);
    }
}
