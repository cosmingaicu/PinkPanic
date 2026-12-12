using System;
using System.Collections.Generic;
using UnityEngine;

public class AvatarBatchImporter : MonoBehaviour
{
    [Serializable]
    public class BatchProfile
    {
        public int position;
        public string submissionId;
        public AvatarProfile profile;
    }

    [Serializable]
    public class StageBatch
    {
        public string format;
        public string batchId;
        public int count;
        public List<BatchProfile> avatars;
    }

    public StageBatch ImportJson(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) throw new ArgumentException("Batch JSON is empty");
        var batch = JsonUtility.FromJson<StageBatch>(json);
        if (batch == null || batch.avatars == null || batch.format != "FESTIVALOS_STAGE_BATCH_1")
            throw new FormatException("Unsupported FestivalOS stage batch");
        if (batch.avatars.Count > 10)
            throw new FormatException("A stage batch cannot contain more than 10 avatars");
        foreach (var item in batch.avatars)
        {
            if (item.profile == null) throw new FormatException("Batch avatar profile is missing");
            if (item.profile.rigFamily != "festival-humanoid-v1")
                throw new FormatException("Unsupported rigFamily: " + item.profile.rigFamily);
        }
        return batch;
    }

    public AvatarProfile ImportIndividual(string json)
    {
        var profile = JsonUtility.FromJson<AvatarProfile>(json);
        if (profile == null || profile.rigFamily != "festival-humanoid-v1")
            throw new FormatException("Unsupported FestivalOS AvatarSpec");
        return profile;
    }
}
