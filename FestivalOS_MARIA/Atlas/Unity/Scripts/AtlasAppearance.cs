using UnityEngine;

public class AtlasAppearance : MonoBehaviour
{
    [SerializeField] private Animator animator;
    [SerializeField] private SkinnedMeshRenderer[] bodyRenderers;
    [SerializeField] private SkinnedMeshRenderer[] faceRenderers;
    [SerializeField] private Transform[] accessoryRoots;
    [SerializeField] private Transform[] hairRoots;

    public void Apply(AvatarProfile profile)
    {
        if (profile == null) return;
        if (animator != null && animator.runtimeAnimatorController == null)
            Debug.LogWarning("FestivalOS: existing Animator Controller was not found on " + name);

        ApplyBlendShapes(profile.blendShapes);
        ApplyMaterials(profile);
        ApplyAccessories(profile.accessoryIds);
        ApplyHair(profile.hairId);
    }

    private void ApplyBlendShapes(System.Collections.Generic.Dictionary<string, float> weights)
    {
        if (weights == null) return;
        foreach (var renderer in bodyRenderers)
        {
            if (renderer == null || renderer.sharedMesh == null) continue;
            foreach (var pair in weights)
            {
                int index = renderer.sharedMesh.GetBlendShapeIndex(pair.Key);
                if (index >= 0) renderer.SetBlendShapeWeight(index, Mathf.Clamp(pair.Value, 0f, 100f));
            }
        }
    }

    private void ApplyMaterials(AvatarProfile profile)
    {
        Color.TryParseHexString(profile.accentColor ?? "#32F313", out var accent);
        Color.TryParseHexString(profile.secondaryColor ?? "#A04DFF", out var secondary);
        foreach (var renderer in bodyRenderers)
        {
            if (renderer == null) continue;
            var block = new MaterialPropertyBlock();
            renderer.GetPropertyBlock(block);
            block.SetColor("_BaseColor", accent);
            block.SetColor("_SecondaryColor", secondary);
            block.SetFloat("_Metallic", Mathf.Clamp01(profile.metallic));
            block.SetFloat("_EmissionIntensity", Mathf.Clamp01(profile.emissionIntensity));
            block.SetFloat("_HumanBiomechanicalRatio", Mathf.Clamp01(profile.humanBiomechanicalRatio));
            renderer.SetPropertyBlock(block);
        }
    }

    private void ApplyAccessories(System.Collections.Generic.List<string> ids)
    {
        foreach (var root in accessoryRoots)
        {
            if (root == null) continue;
            string id = root.name.Replace("Accessory_", "");
            root.gameObject.SetActive(ids != null && ids.Contains(id));
        }
    }

    private void ApplyHair(string hairId)
    {
        foreach (var root in hairRoots)
        {
            if (root == null) continue;
            root.gameObject.SetActive(root.name == "Hair_" + hairId);
        }
    }
}
