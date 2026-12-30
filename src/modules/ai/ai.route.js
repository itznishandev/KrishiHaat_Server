import { Router } from "express";
import {
  verifyToken,
  verifyUser,
  verifyOperator,
} from "../../middlewares/auth.middleware.js";
import {
  harvestChatController,
  storageTipsController,
  operatorAdvisorController,
} from "./ai.controller.js";

export const aiRoutes = Router();

// Public & Navbar accessible Harvest Assistant + Storage/Recipe Tips
aiRoutes.post("/chat", harvestChatController);
aiRoutes.post("/tips", storageTipsController);

// Role-protected AI endpoints matching Challenge 2 role guards
aiRoutes.post("/buyer-assist", verifyToken, verifyUser, harvestChatController);
aiRoutes.post(
  "/operator-assist",
  verifyToken,
  verifyOperator,
  operatorAdvisorController
);
