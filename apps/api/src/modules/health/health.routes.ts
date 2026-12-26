import type { HealthResponse } from "@myside/contracts";
import { Router } from "express";

export const healthRoutes = Router();

healthRoutes.get("/health", (_req, res) => {
  const response: HealthResponse = { status: "ok" };
  res.json(response);
});
