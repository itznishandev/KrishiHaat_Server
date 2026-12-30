import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "../../config/db.js";
import { resolveClientOrigin } from "../../config/env.js";
import { BANGLADESH_DISTRICTS } from "../../constants/districts.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { Order } from "./order.model.js";
import { Batch } from "../batch/batch.model.js";
import { initiateSslCommerzPayment } from "../payment/payment.service.js";

function generateUniqueTranId() {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `KH-${ts}-${rnd}`;
}

export async function createPreOrderAndInitPaymentService(buyerUser, payload, req) {
  await connectDB();

  const batchId = String(payload.batchId || "").trim();
  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Harvest batch not found.");
  }

  const batch = await Batch.findById(batchId);
  if (!batch) {
    throw new AppError(404, "Harvest batch not found.");
  }

  if (batch.status !== "open") {
    throw new AppError(400, "This harvest batch is no longer open for pre-orders.");
  }

  if (new Date(batch.harvestDate) <= new Date()) {
    throw new AppError(400, "Pre-orders have closed because the harvest date has passed.");
  }

  if (batch.availableKg <= 0) {
    throw new AppError(400, "This harvest batch is sold out.");
  }

  const quantityKg = Number(payload.quantityKg);
  if (!Number.isInteger(quantityKg) || quantityKg <= 0) {
    throw new AppError(400, "Order quantity must be a positive whole number of kg.");
  }
  if (quantityKg < batch.minOrderKg) {
    throw new AppError(
      400,
      `Minimum order for this batch is ${batch.minOrderKg} kg.`
    );
  }
  if (quantityKg > batch.availableKg) {
    throw new AppError(
      400,
      `Only ${batch.availableKg} kg remaining in this harvest batch.`
    );
  }

  const buyerPhone = String(payload.buyerPhone || buyerUser.phone || "").trim();
  const deliveryDistrict = String(
    payload.deliveryDistrict || buyerUser.district || ""
  ).trim();
  const deliveryAddress = String(
    payload.deliveryAddress || buyerUser.address || ""
  ).trim();

  if (!buyerPhone || buyerPhone.length < 7) {
    throw new AppError(400, "Please enter a valid contact phone number.");
  }
  if (!BANGLADESH_DISTRICTS.includes(deliveryDistrict)) {
    throw new AppError(400, "Please select a valid delivery district in Bangladesh.");
  }
  if (!deliveryAddress || deliveryAddress.length < 5) {
    throw new AppError(400, "Please provide a complete delivery address.");
  }

  // Always calculate totalAmount on the server, never trust client total
  const pricePerKg = Number(batch.pricePerKg);
  const deliveryCharge = Number(batch.deliveryCharge);
  const totalAmount = quantityKg * pricePerKg + deliveryCharge;
  const tranId = generateUniqueTranId();
  const clientOrigin = resolveClientOrigin(req);

  const order = await Order.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: buyerUser.name,
    buyerEmail: buyerUser.email.toLowerCase(),
    buyerPhone,
    deliveryAddress,
    deliveryDistrict,
    quantityKg,
    pricePerKg,
    deliveryCharge,
    totalAmount,
    status: "pending",
    paymentStatus: "unpaid",
    tranId,
    clientOrigin,
  });

  const paymentInit = await initiateSslCommerzPayment(order, req);

  return {
    order,
    tranId,
    gatewayUrl: paymentInit.gatewayUrl,
    paymentMode: paymentInit.mode,
  };
}

export async function getMyOrdersService(buyerEmail, statusFilter) {
  await connectDB();
  const normalized = String(buyerEmail).toLowerCase();

  const filter = {
    buyerEmail: normalized,
  };

  const validStatuses = ["confirmed", "dispatched", "delivered", "cancelled", "failed"];
  if (statusFilter && statusFilter !== "All" && validStatuses.includes(statusFilter)) {
    filter.status = statusFilter;
  } else {
    filter.status = { $ne: "pending" };
  }

  return Order.find(filter).sort({ createdAt: -1 }).lean();
}

export async function submitOrderReviewService(buyerEmail, orderId, payload) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError(404, "Order not found.");
  }

  const order = await Order.findById(orderId);
  if (!order) {
    throw new AppError(404, "Order not found.");
  }

  if (order.buyerEmail !== String(buyerEmail).toLowerCase()) {
    throw new AppError(403, "Forbidden: you can only review your own orders.");
  }

  if (order.status !== "delivered") {
    throw new AppError(400, "You can leave a rating only after the harvest order is delivered.");
  }

  const rating = Number(payload.rating);
  const reviewComment = String(payload.reviewComment || "").trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new AppError(400, "Rating must be a whole number between 1 and 5 stars.");
  }
  if (!reviewComment || reviewComment.length < 3) {
    throw new AppError(400, "Please write a brief review (at least 3 characters).");
  }

  order.rating = rating;
  order.reviewComment = reviewComment.slice(0, 500);
  order.reviewedAt = new Date();
  await order.save();

  // Recalculate batch averageRating and reviewCount via MongoDB aggregation
  const ratingAgg = await Order.aggregate([
    {
      $match: {
        batchId: order.batchId,
        rating: { $ne: null },
      },
    },
    {
      $group: {
        _id: "$batchId",
        avgRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
      },
    },
  ]);

  const stats = ratingAgg[0];
  if (stats) {
    await Batch.findByIdAndUpdate(order.batchId, {
      $set: {
        averageRating: Number(stats.avgRating.toFixed(1)),
        reviewCount: stats.reviewCount,
      },
    });
  }

  return order;
}
