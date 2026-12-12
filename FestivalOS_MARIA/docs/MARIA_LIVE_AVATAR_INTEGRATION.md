# Maria Live Avatar and Unity Integration

## Start

Run `npm start` and open `http://localhost:4173`.
The server persists Maria demo avatars and submissions in `services/api/.data/maria-demo.json`.
No Git operations are needed for local use.

## AvatarSpec v2

The individual export/import contract is `packages/contracts/avatar-spec.js`.
It supports backward-compatible `schemaVersion: 1` and current `schemaVersion: 2`.

Current character fields include:

- `variant`: `ATLAS` or `LYRA`
- `gender`: `male` or `female`
- `model`: `Atlas.glb` or `Lyra.glb`
- face, jaw, eyebrow, eye, expression and skin IDs
- hair and hair color
- body and outfit IDs
- preset, accessory and material data
- blend-shape weights
- metallic, emission and human/biomechanical values

Examples:

- `packages/contracts/fixtures/Atlas_porcelain_gold.json`
- `packages/contracts/fixtures/Lyra_porcelain_gold.json`
- `packages/contracts/fixtures/stage_batch.json`

## Queue

Submissions receive a server timestamp and monotonic `sequenceNumber`.
The moderator queue is ordered by submission timestamp and sequence number.
The snapshot in `avatarSnapshot` is immutable for that submission.
Later edits to the saved avatar do not change the queued profile.

Supported statuses are `pending`, `approved`, `rejected`, `selected`, `live` and `completed`.
Legacy `submitted` and `scheduled` values remain accepted for compatibility.

## Batch endpoints

- `POST /api/submissions/approve-first-10`
- `POST /api/submissions/select-next-10`
- `GET /api/submissions/batch/:batchId`
- `GET /api/submissions/batch/:batchId/zip`
- `POST /api/submissions/batch/:batchId/live`
- `POST /api/submissions/batch/:batchId/finish`

Selection is performed inside the serialized repository update so two moderators cannot claim the same submission into different batches.
`SELECT NEXT 10` chooses at most 10 approved, not previously selected submissions.

## Unity

Copy the C# files from `Atlas/Unity/Scripts` into the Unity project:

- `AvatarProfile.cs`
- `AtlasAppearance.cs`
- `AvatarBatchImporter.cs`
- `StageAvatarManager.cs`

The scripts validate `rigFamily == festival-humanoid-v1`, import individual or batch JSON, apply SkinnedMeshRenderer blend shapes and material property blocks, activate modular accessories/hair, preserve the configured Animator Controller, and replace the active batch without reloading the application.

Assign `atlasPrefab`, `lyraPrefab`, ten `stagePositions`, and the existing Animator Controller in `StageAvatarManager`.
The existing dance BPM, AudioSource, timeline and Animator Controller must remain under Miruna's ownership.
