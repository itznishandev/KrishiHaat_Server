import { Router } from "express";
import {
  verifyToken,
  verifyUser,
  verifyAdmin,
} from "../../middlewares/auth.middleware.js";
import {
  updateProfileController,
  getUserStatsController,
  getAdminUsersController,
  verifyOperatorController,
  getAdminStatsController,
} from "./user.controller.js";

export const userRoutes = Router();
userRoutes.patch("/profile", verifyToken, updateProfileController);
userRoutes.get("/stats", verifyToken, verifyUser, getUserStatsController);

export const adminUserRoutes = Router();
adminUserRoutes.get("/users", verifyToken, verifyAdmin, getAdminUsersController);
adminUserRoutes.patch(
  "/users/:id/verify",
  verifyToken,
  verifyAdmin,
  verifyOperatorController
);
adminUserRoutes.get("/stats", verifyToken, verifyAdmin, getAdminStatsController);
