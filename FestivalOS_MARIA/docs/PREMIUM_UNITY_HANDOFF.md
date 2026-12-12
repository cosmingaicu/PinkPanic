# FESTIVALOS / PREMIUM → UNITY HANDOFF FOR MIRUNA

Maria generates an identity reference (basic avatar, AvatarSpec v1, optional AI full-body T-pose image, optional Meshy GLB). Miruna owns Unity rig validation, prefab selection, animation retargeting and show playback.

## Handoff bundle

Open PREMIUM LAB after generation and click **EXPORT UNITY HANDOFF ZIP**.

Generated ZIP includes:
- `manifest.json`: provenance, style ID, status and Unity validation flags.
- `avatar-spec.json`: full character configuration, rig family `festival-humanoid-v1`.
- `README_FOR_MIRUNA.txt`: import/testing instructions.
- `premium-reference.png` **ONLY if AI image was really generated**.
- `rigged-model.glb` and/or `model-unrigged.glb` **ONLY if Meshy produced them and the signed links could be downloaded by the local server**. Otherwise use the GLB links shown in the UI while still valid.

## Miruna checklist

1. Verify mesh has complete humanoid geometry, reasonable polygon count and clean material assignments.
2. Import GLB into Unity (using a compatible GLTF/GLB importer) or FBX if available.
3. Inspect the skinning weights and actual bone hierarchy. A `rig_ready_unverified` status is not proof of correct skinning.
4. Configure Unity's Humanoid Avatar, ensure all mandatory bones are mapped.
5. Compare skeletal mapping to the team's validated `festival-humanoid-v1` reference rig.
6. Retarget the shared dance choreography; play beat-drop animation and verify movement, intersections and proportions.
7. Only then change Unity-side readiness to compatible/live-eligible; Maria's API never automatically does this.

**Backup:** use Miruna's validated humanoid prefab and map Maria's stable clothing/hair/body/style IDs onto supported prefab variants. This is the safest hackathon route if generated 3D is not rig-compatible.
