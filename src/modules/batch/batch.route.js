import { Router } from "express";
import {
  verifyToken,
  verifyOperator,
  verifyVerifiedOperator,
  verifyAdmin,
} from "../../middlewares/auth.middleware.js";
import {
  getPublicBatchesController,
  getBatchByIdController,
  createBatchController,
  updateBatchController,
  deleteBatchController,
  updateBatchStatusController,
  getOperatorBatchesController,
  getBatchOrdersController,
  getOperatorStatsController,
  getAdminBatchesController,
} from "./batch.controller.js";

export const batchRoutes = Router();

// Public routes
batchRoutes.get("/", getPublicBatchesController);
batchRoutes.get(
  "/operator/my",
  verifyToken,
  verifyOperator,
  getOperatorBatchesController
);
batchRoutes.get("/:id/orders", verifyToken, verifyOperator, getBatchOrdersController);
batchRoutes.get("/:id", getBatchByIdController);

// Verified Operator batch mutations
batchRoutes.post(
  "/",
  verifyToken,
  verifyOperator,
  verifyVerifiedOperator,
  createBatchController
);
batchRoutes.patch(
  "/:id",
  verifyToken,
  verifyOperator,
  verifyVerifiedOperator,
  updateBatchController
);
batchRoutes.patch(
  "/:id/status",
  verifyToken,
  verifyOperator,
  verifyVerifiedOperator,
  updateBatchStatusController
);
batchRoutes.delete("/:id", verifyToken, verifyOperator, deleteBatchController);

export const operatorBatchRoutes = Router();
operatorBatchRoutes.get("/stats", verifyToken, verifyOperator, getOperatorStatsController);
operatorBatchRoutes.get(
  "/batches",
  verifyToken,
  verifyOperator,
  getOperatorBatchesController
);

export const adminBatchRoutes = Router();
adminBatchRoutes.get("/batches", verifyToken, verifyAdmin, getAdminBatchesController);
