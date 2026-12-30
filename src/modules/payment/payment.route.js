import { Router } from "express";
import {
  verifyToken,
  verifyUser,
  verifyAdmin,
} from "../../middlewares/auth.middleware.js";
import {
  paymentSuccessController,
  paymentFailController,
  paymentCancelController,
  paymentIpnController,
  getMyPaymentsController,
  getAdminPaymentsController,
  getTransactionSummaryController,
} from "./payment.controller.js";

export const paymentCallbackRoutes = Router();
paymentCallbackRoutes.post("/success", paymentSuccessController);
paymentCallbackRoutes.get("/success", paymentSuccessController);
paymentCallbackRoutes.post("/fail", paymentFailController);
paymentCallbackRoutes.get("/fail", paymentFailController);
paymentCallbackRoutes.post("/cancel", paymentCancelController);
paymentCallbackRoutes.get("/cancel", paymentCancelController);
paymentCallbackRoutes.post("/ipn", paymentIpnController);
paymentCallbackRoutes.get("/transaction/:tranId", getTransactionSummaryController);

export const userPaymentRoutes = Router();
userPaymentRoutes.get("/my", verifyToken, verifyUser, getMyPaymentsController);

export const adminPaymentRoutes = Router();
adminPaymentRoutes.get("/payments", verifyToken, verifyAdmin, getAdminPaymentsController);
