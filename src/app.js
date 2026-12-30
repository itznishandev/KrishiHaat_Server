import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";
import { config, isAllowedOrigin } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { getBetterAuth } from "./config/betterAuth.js";
import { BANGLADESH_DISTRICTS, CROP_CATEGORIES } from "./constants/districts.js";
import { verifyToken, verifyUser } from "./middlewares/auth.middleware.js";
import {
  AppError,
  notFoundHandler,
  globalErrorHandler,
} from "./middlewares/error.middleware.js";
import { authRoutes } from "./modules/auth/auth.route.js";
import { userRoutes, adminUserRoutes } from "./modules/user/user.route.js";
import { cropRoutes } from "./modules/crop/crop.route.js";
import {
  batchRoutes,
  operatorBatchRoutes,
  adminBatchRoutes,
} from "./modules/batch/batch.route.js";
import { orderRoutes } from "./modules/order/order.route.js";
import { createOrderController } from "./modules/order/order.controller.js";
import {
  paymentCallbackRoutes,
  userPaymentRoutes,
  adminPaymentRoutes,
} from "./modules/payment/payment.route.js";
import { aiRoutes } from "./modules/ai/ai.route.js";
import { seedKrishiHaatDatabase } from "./seed/seedKrishiHaat.js";

const app = express();

app.set("trust proxy", 1);

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
  })
);

app.use(cookieParser());

const jsonParser = express.json({ limit: "8mb" });
const urlencodedParser = express.urlencoded({ extended: true, limit: "8mb" });

const CUSTOM_AUTH_PATHS = new Set([
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/oauth-sync",
  "/api/auth/me",
]);

// Skip express.json() ONLY for BetterAuth native handler routes so request streams stay intact
app.use((req, res, next) => {
  const cleanPath = req.path.replace(/\/+$/, "");
  if (cleanPath.startsWith("/api/auth/") && !CUSTOM_AUTH_PATHS.has(cleanPath)) {
    return next();
  }
  return jsonParser(req, res, (err) => {
    if (err) return next(err);
    return urlencodedParser(req, res, next);
  });
});

// Idempotent background seed check once per process lifetime
let seedChecked = false;
async function ensureDatabaseReady() {
  await connectDB();
  if (!seedChecked) {
    seedChecked = true;
    await seedKrishiHaatDatabase({ force: false }).catch((err) => {
      console.warn("[Seed Check Warning]", err.message);
    });
  }
}

app.use(async (_req, _res, next) => {
  try {
    await ensureDatabaseReady();
    return next();
  } catch (err) {
    return next(err);
  }
});

// Root & Health endpoints
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    name: "KrishiHaat API Server",
    theme: "Farm-to-Home Harvest Pre-Order Platform",
    status: "operational",
    modules: ["auth", "user", "crop", "batch", "order", "payment", "ai"],
  });
});

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/meta/constants", (_req, res) => {
  res.status(200).json({
    success: true,
    districts: BANGLADESH_DISTRICTS,
    categories: CROP_CATEGORIES,
  });
});

// ImgBB server upload helper
app.post("/api/upload/imgbb", async (req, res, next) => {
  try {
    const imageData = String(req.body?.imageData || "").trim();
    if (!imageData) {
      throw new AppError(400, "imageData is required.");
    }
    if (!config.imgbbApiKey) {
      return res.status(200).json({ success: true, url: imageData });
    }
    const base64 = imageData.replace(/^data:.*;base64,/, "");
    const form = new URLSearchParams({ image: base64 });
    const response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(config.imgbbApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }
    );
    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.success || !json?.data?.url) {
      throw new AppError(502, json?.error?.message || "ImgBB upload failed.");
    }
    return res.status(200).json({
      success: true,
      url: json.data.display_url || json.data.url,
    });
  } catch (err) {
    return next(err);
  }
});

// Custom JWT auth routes + BetterAuth handler
app.use("/api/auth", authRoutes);
app.all("/api/auth/*", (req, res) => {
  const handler = toNodeHandler(getBetterAuth());
  return handler(req, res);
});

// Feature modules (Module 57 modular architecture)
app.use("/api/users", userRoutes);
app.use("/api/user", userRoutes);
app.use("/api/crops", cropRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/operator", operatorBatchRoutes);
app.use("/api/orders", orderRoutes);
app.post("/api/payment/init", verifyToken, verifyUser, createOrderController);
app.use("/api/payment", paymentCallbackRoutes);
app.use("/api/payments", userPaymentRoutes);
app.use("/api/admin", adminUserRoutes, adminBatchRoutes, adminPaymentRoutes);
app.use("/api/ai", aiRoutes);

app.use(notFoundHandler);
app.use(globalErrorHandler);

export default app;
