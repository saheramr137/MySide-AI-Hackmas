import { PreferencesResponseSchema, UpdatePreferencesRequestSchema } from "@myside/contracts";
import { Router } from "express";
import { personOf } from "../../middleware/session.js";
import { parseInput } from "../../middleware/validate.js";
import { readPreferences, updatePreferences, type PreferenceStore } from "./preferences.service.js";

/** Always the signed-in person's own. No request can name anyone else. */
export function preferencesRoutes(store: PreferenceStore): Router {
  const router = Router();
  router.get("/preferences", (req, res) => {
    const { user } = personOf(req);
    res.json(PreferencesResponseSchema.parse(readPreferences(store, user.id)));
  });
  router.patch("/preferences", (req, res) => {
    const { user } = personOf(req);
    const request = parseInput(UpdatePreferencesRequestSchema, req.body);
    res.json(PreferencesResponseSchema.parse(updatePreferences(store, user.id, request)));
  });
  return router;
}
