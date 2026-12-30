import { Router } from "express";
import { verifyToken, verifyAdmin } from "../../middlewares/auth.middleware.js";
import {
  getCropsController,
  createCropController,
  updateCropController,
  deleteCropController,
} from "./crop.controller.js";

const router = Router();

router.get("/", getCropsController);
router.post("/", verifyToken, verifyAdmin, createCropController);
router.patch("/:id", verifyToken, verifyAdmin, updateCropController);
router.delete("/:id", verifyToken, verifyAdmin, deleteCropController);

export const cropRoutes = router;
