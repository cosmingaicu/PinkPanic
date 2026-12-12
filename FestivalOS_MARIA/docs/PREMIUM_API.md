# PREMIUM API / MARIA OWNERSHIP

This module has **no payments**. Maria owns the feature routes, not Ana's shared infrastructure.

## API flow

1. Save a valid `AvatarSpec` using `POST /api/avatars` or `PATCH /api/avatars/:id`.
2. In the browser, convert the *basic 2D avatar SVG* into a PNG. It is the reference image.
3. `POST /api/premium/generate`:

```json
{
  "avatarId": "av-xxxx",
  "cinematicStyleId": "cyber-angel",
  "referenceImageDataUrl": "data:image/png;base64,<PNG bytes>"
}
```

4. Returns `202` with a job ID; poll `GET /api/premium/jobs/:id`.
5. `status` transitions: `queued -> generating_image -> image_ready` or `failed`.
6. `image_ready + assetUrl + mode=AI_IMAGE_EDIT` means **a real AI-generated PNG** was saved on the backend.
7. `image_ready + mode=DEMO_PRESET + assetUrl=null` means **only the local vector demo** was generated; no AI request occurred.
8. `GET /api/premium/assets/:id` returns real PNG only and enforces owner access.

## 3D + rigging

After real image generation:

```http
POST /api/premium/jobs/:jobId/mesh
Content-Type: application/json

{"confirmApiCredits":true}
```

Status states:

- `not_requested` — no Meshy job.
- `mesh_starting` / `mesh_processing` — generating 3D.
- `rig_processing` — rigging requested automatically after the mesh succeeds.
- `mesh_ready` — a mesh is available, rig is unavailable or failed.
- `rig_ready_unverified` — a model with a skeleton is available, **NOT Unity-validated**.
- `failed` — provider rejected or failed.

Provider URLs expire. The `bundle` endpoint attempts to copy real generated GLB files into the ZIP if signed URLs are still reachable; otherwise, the manifest contains the provider links.

## Local prototype authentication warning

- The local demo uses `X-Demo-User: demo-maria` and `X-Demo-Role: moderator`, with no real auth.
- All premium routes check the avatar/job belongs to the calling **demo user**.
- Before deployment, Ana **MUST** replace the auth adapter with actual authenticated sessions or tokens, implement authorization and production-ready rate limiting, storage, and job processing.
- Never expose the local demo server to public traffic. Keep `.env` out of git.

## Provider docs verified 12 December 2026

- OpenAI: https://developers.openai.com/api/reference/go/resources/images/methods/edit
- Meshy image-to-3D v2: https://docs.meshy.ai/en/api/v2/image-to-3d
- Meshy rigging v2: https://docs.meshy.ai/en/api/v2/rigging
- Meshy task status v2: https://docs.meshy.ai/en/api/v2/tasks

The model currently defaults to `gpt-image-2.6-sunburst`. It may be changed in `.env` based on provider availability.
