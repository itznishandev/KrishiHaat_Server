import { Router } from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  registerController,
  loginController,
  oauthSyncController,
  getMeController,
} from "./auth.controller.js";

const router = Router();

router.post("/register", registerController);
router.post("/login", loginController);
router.post("/oauth-sync", oauthSyncController);
router.get("/me", verifyToken, getMeController);

export const authRoutes = router;
