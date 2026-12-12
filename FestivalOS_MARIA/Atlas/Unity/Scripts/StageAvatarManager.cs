using System.Collections.Generic;
using UnityEngine;

public class StageAvatarManager : MonoBehaviour
{
    [SerializeField] private Transform[] stagePositions = new Transform[10];
    [SerializeField] private GameObject atlasPrefab;
    [SerializeField] private GameObject lyraPrefab;
    [SerializeField] private AvatarBatchImporter importer;
    [SerializeField] private RuntimeAnimatorController existingAnimatorController;

    private readonly List<GameObject> activeAvatars = new List<GameObject>();

    public void LoadBatchFromJson(string batchJson)
    {
        ClearBatch();
        var batch = importer != null ? importer.ImportJson(batchJson) : new AvatarBatchImporter().ImportJson(batchJson);
        for (int i = 0; i < batch.avatars.Count && i < stagePositions.Length; i++)
        {
            var item = batch.avatars[i];
            GameObject prefab = item.profile.variant == "LYRA" ? lyraPrefab : atlasPrefab;
            if (prefab == null)
            {
                Debug.LogWarning("FestivalOS: missing prefab for " + item.profile.variant);
                continue;
            }
            Transform position = stagePositions[i];
            var instance = Instantiate(prefab, position != null ? position.position : Vector3.zero,
                position != null ? position.rotation : Quaternion.identity, position);
            instance.name = string.Format("{0}_{1}_{2}", i + 1, item.profile.nickname, item.profile.variant);
            var appearance = instance.GetComponentInChildren<AtlasAppearance>();
            if (appearance != null) appearance.Apply(item.profile);
            var animator = instance.GetComponentInChildren<Animator>();
            if (animator != null && existingAnimatorController != null)
                animator.runtimeAnimatorController = existingAnimatorController;
            activeAvatars.Add(instance);
        }
    }

    public void ClearBatch()
    {
        foreach (var instance in activeAvatars)
            if (instance != null) Destroy(instance);
        activeAvatars.Clear();
    }
}
