import { z } from "zod";
import { RegisterModuleFn } from "../../core/moduleContract";
import { validateBody } from "../../middleware/validate";

const pingSchema = z.object({
  note: z.string().min(1).default("test-event"),
  simulated: z.boolean().default(true),
});

export const registerExampleModule: RegisterModuleFn = ({
  router,
  eventBus,
  requireRole,
}) => {
  router.post(
    "/api/_example/ping",
    requireRole("operator", "show-director", "participant"),
    validateBody(pingSchema),
    (req, res) => {
      const evt = eventBus.publish({
        type: "example.pinged",
        simulated: req.body.simulated,
        payload: { note: req.body.note },
      });
      res.status(201).json({ ok: true, event: evt });
    }
  );
};
