import { Router } from "express";
import { verifyToken, verifyUser } from "../../middlewares/auth.middleware.js";
import {
  createOrderController,
  getMyOrdersController,
  submitOrderReviewController,
} from "./order.controller.js";

export const orderRoutes = Router();

orderRoutes.post("/", verifyToken, verifyUser, createOrderController);
orderRoutes.get("/my", verifyToken, verifyUser, getMyOrdersController);
orderRoutes.patch("/:id/review", verifyToken, verifyUser, submitOrderReviewController);
