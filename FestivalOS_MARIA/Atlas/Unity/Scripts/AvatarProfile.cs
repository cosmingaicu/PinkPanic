using System;
using System.Collections.Generic;

[Serializable]
public class AvatarProfile
{
    public int schemaVersion = 2;
    public string format = "ATLAS_LIVE_1";
    public string avatarId;
    public string nickname;
    public string gender;
    public string variant;
    public string model;
    public string rigFamily = "festival-humanoid-v1";
    public string bodyPresetId;
    public string faceShapeId;
    public string jawShapeId;
    public string eyebrowId;
    public string skinToneId;
    public string eyeColorId;
    public string eyeShapeId;
    public string expressionId;
    public string hairId;
    public string hairColor;
    public string outfitId;
    public string presetId;
    public List<string> accessoryIds = new List<string>();
    public string accentColor;
    public string secondaryColor;
    public Dictionary<string, float> blendShapes = new Dictionary<string, float>();
    public AvatarMaterials materials = new AvatarMaterials();
    public float metallic;
    public float emissionIntensity;
    public float humanBiomechanicalRatio;

    [Serializable]
    public class AvatarMaterials
    {
        public string stone;
        public string rhodium;
        public string trim;
        public string graphite;
        public string hair;
        public string iris;
    }
}
