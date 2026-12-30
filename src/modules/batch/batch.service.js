import mongoose from "mongoose";
import { connectDB } from "../../config/db.js";
import { BANGLADESH_DISTRICTS, CROP_CATEGORIES } from "../../constants/districts.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { Batch } from "./batch.model.js";
import { Crop } from "../crop/crop.model.js";
import { Order } from "../order/order.model.js";
import { Payment } from "../payment/payment.model.js";

export async function getPublicBatchesService(queryParams = {}) {
  await connectDB();

  const query = { status: "open" };

  if (
    queryParams.featured === "true" ||
    queryParams.featured === true ||
    queryParams.availableOnly === "true"
  ) {
    query.availableKg = { $gt: 0 };
  }

  if (queryParams.search && String(queryParams.search).trim()) {
    const escaped = String(queryParams.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    query.$or = [{ title: regex }, { cropName: regex }];
  }

  if (
    queryParams.category &&
    queryParams.category !== "All" &&
    CROP_CATEGORIES.includes(String(queryParams.category))
  ) {
    query.category = String(queryParams.category);
  }

  if (
    queryParams.district &&
    queryParams.district !== "All" &&
    BANGLADESH_DISTRICTS.includes(String(queryParams.district))
  ) {
    query.district = String(queryParams.district);
  }

  let sortBy = { createdAt: -1 };
  const sortParam = String(queryParams.sort || "");
  if (sortParam === "price-asc") {
    sortBy = { pricePerKg: 1, createdAt: -1 };
  } else if (sortParam === "price-desc") {
    sortBy = { pricePerKg: -1, createdAt: -1 };
  } else if (sortParam === "harvest-asc" || sortParam === "soonest") {
    sortBy = { harvestDate: 1, createdAt: -1 };
  }

  const page = Math.max(1, Number(queryParams.page) || 1);
  const limit = Math.min(48, Math.max(1, Number(queryParams.limit) || 9));

  const [batches, total] = await Promise.all([
    Batch.find(query)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Batch.countDocuments(query),
  ]);

  return {
    batches,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBatchByIdService(batchId) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Harvest batch not found.");
  }

  const batch = await Batch.findById(batchId).lean();
  if (!batch) {
    throw new AppError(404, "Harvest batch not found.");
  }

  const [reviews, farmRatingAgg] = await Promise.all([
    Order.find({
      batchId: batch._id,
      rating: { $ne: null },
    })
      .select("buyerName rating reviewComment reviewedAt quantityKg deliveryDistrict")
      .sort({ reviewedAt: -1 })
      .limit(12)
      .lean(),
    Batch.aggregate([
      {
        $match: {
          operatorEmail: batch.operatorEmail,
          reviewCount: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: null,
          weightedSum: { $sum: { $multiply: ["$averageRating", "$reviewCount"] } },
          totalReviews: { $sum: "$reviewCount" },
        },
      },
    ]),
  ]);

  const farmStats = farmRatingAgg[0];
  const farmAverageRating =
    farmStats && farmStats.totalReviews > 0
      ? Number((farmStats.weightedSum / farmStats.totalReviews).toFixed(1))
      : batch.averageRating || 0;

  return {
    batch,
    reviews,
    farmRating: {
      average: farmAverageRating,
      totalReviews: farmStats?.totalReviews || batch.reviewCount || 0,
    },
  };
}

export async function createBatchService(operatorUser, payload) {
  await connectDB();

  if (!operatorUser?.isVerified) {
    throw new AppError(
      403,
      "Your operator account must be verified by an admin before creating batches."
    );
  }

  const cropId = String(payload.cropId || "").trim();
  if (!mongoose.Types.ObjectId.isValid(cropId)) {
    throw new AppError(400, "Please select a valid active crop.");
  }

  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new AppError(404, "Selected crop was not found.");
  }
  if (!crop.isActive) {
    throw new AppError(400, "Inactive crops cannot be used to create new batches.");
  }

  const title = String(payload.title || "").trim();
  const description = String(payload.description || "").trim();
  const image = String(payload.image || crop.image || "").trim();
  const district = String(payload.district || operatorUser.district || "").trim();
  const harvestDate = new Date(payload.harvestDate);
  const totalKg = Number(payload.totalKg);
  const pricePerKg = Number(payload.pricePerKg);
  const minOrderKg = Number(payload.minOrderKg);
  const deliveryCharge = Number(payload.deliveryCharge);

  if (!title || title.length < 5) {
    throw new AppError(400, "Batch title must be at least 5 characters.");
  }
  if (!description || description.length < 15) {
    throw new AppError(400, "Please provide details about farm quality and packing.");
  }
  if (!image) {
    throw new AppError(400, "Batch image URL is required.");
  }
  if (!BANGLADESH_DISTRICTS.includes(district)) {
    throw new AppError(400, "Please select a valid Bangladesh district.");
  }
  if (Number.isNaN(harvestDate.getTime()) || harvestDate <= new Date()) {
    throw new AppError(400, "Harvest date must be a future date.");
  }
  if (!Number.isInteger(totalKg) || totalKg <= 0) {
    throw new AppError(400, "Total kg must be a positive whole number.");
  }
  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
    throw new AppError(400, "Price per kg must be a positive number.");
  }
  if (!Number.isInteger(minOrderKg) || minOrderKg <= 0) {
    throw new AppError(400, "Minimum order kg must be a positive whole number.");
  }
  if (minOrderKg > totalKg) {
    throw new AppError(400, "Minimum order kg cannot exceed total batch kg.");
  }
  if (!Number.isFinite(deliveryCharge) || deliveryCharge <= 0) {
    throw new AppError(400, "Delivery charge must be a positive number.");
  }

  const batch = await Batch.create({
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    title,
    description,
    image,
    district,
    harvestDate,
    totalKg,
    availableKg: totalKg,
    pricePerKg,
    minOrderKg,
    deliveryCharge,
    status: "open",
    operatorName: operatorUser.name,
    operatorEmail: operatorUser.email.toLowerCase(),
    farmName: operatorUser.farmName || `${operatorUser.name}'s Farm`,
  });

  return batch;
}

export async function updateBatchService(operatorUser, batchId, payload) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Batch not found.");
  }

  const batch = await Batch.findById(batchId);
  if (!batch) {
    throw new AppError(404, "Batch not found.");
  }

  if (batch.operatorEmail !== operatorUser.email.toLowerCase()) {
    throw new AppError(403, "Forbidden: you can only edit your own harvest batches.");
  }

  if (batch.status !== "open") {
    throw new AppError(400, "Only open batches can be edited.");
  }

  const soldKg = Math.max(0, batch.totalKg - batch.availableKg);

  if (payload.title !== undefined) {
    const cleanTitle = String(payload.title || "").trim();
    if (cleanTitle.length < 5) {
      throw new AppError(400, "Batch title must be at least 5 characters.");
    }
    batch.title = cleanTitle;
  }

  if (payload.description !== undefined) {
    const cleanDesc = String(payload.description || "").trim();
    if (cleanDesc.length < 15) {
      throw new AppError(400, "Description must be at least 15 characters.");
    }
    batch.description = cleanDesc;
  }

  if (payload.image !== undefined) {
    const cleanImg = String(payload.image || "").trim();
    if (!cleanImg) throw new AppError(400, "Batch image cannot be empty.");
    batch.image = cleanImg;
  }

  if (payload.district !== undefined) {
    const cleanDist = String(payload.district || "").trim();
    if (!BANGLADESH_DISTRICTS.includes(cleanDist)) {
      throw new AppError(400, "Please choose a valid Bangladesh district.");
    }
    batch.district = cleanDist;
  }

  if (payload.harvestDate !== undefined) {
    const nextDate = new Date(payload.harvestDate);
    if (Number.isNaN(nextDate.getTime()) || nextDate <= new Date()) {
      throw new AppError(400, "Harvest date must be a valid future date.");
    }
    batch.harvestDate = nextDate;
  }

  if (payload.totalKg !== undefined) {
    const nextTotal = Number(payload.totalKg);
    if (!Number.isInteger(nextTotal) || nextTotal <= 0) {
      throw new AppError(400, "Total kg must be a positive whole number.");
    }
    if (nextTotal < soldKg) {
      throw new AppError(
        400,
        `Total kg cannot be set lower than the ${soldKg} kg already sold.`
      );
    }
    batch.totalKg = nextTotal;
    batch.availableKg = nextTotal - soldKg;
  }

  if (payload.pricePerKg !== undefined) {
    const nextPrice = Number(payload.pricePerKg);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      throw new AppError(400, "Price per kg must be a positive number.");
    }
    batch.pricePerKg = nextPrice;
  }

  if (payload.minOrderKg !== undefined) {
    const nextMin = Number(payload.minOrderKg);
    if (!Number.isInteger(nextMin) || nextMin <= 0 || nextMin > batch.totalKg) {
      throw new AppError(
        400,
        "Minimum order kg must be a positive whole number not exceeding total kg."
      );
    }
    batch.minOrderKg = nextMin;
  }

  if (payload.deliveryCharge !== undefined) {
    const nextDelivery = Number(payload.deliveryCharge);
    if (!Number.isFinite(nextDelivery) || nextDelivery <= 0) {
      throw new AppError(400, "Delivery charge must be a positive number.");
    }
    batch.deliveryCharge = nextDelivery;
  }

  await batch.save();

  // Sync updated batchTitle/harvestDate/image on active orders
  await Order.updateMany(
    { batchId: batch._id, status: { $in: ["pending", "confirmed"] } },
    {
      $set: {
        batchTitle: batch.title,
        image: batch.image,
        harvestDate: batch.harvestDate,
      },
    }
  );

  return batch;
}

export async function deleteBatchService(operatorUser, batchId) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Batch not found.");
  }

  const batch = await Batch.findById(batchId);
  if (!batch) {
    throw new AppError(404, "Batch not found.");
  }

  if (batch.operatorEmail !== operatorUser.email.toLowerCase()) {
    throw new AppError(403, "Forbidden: you can only delete your own batches.");
  }

  const confirmedCount = await Order.countDocuments({
    batchId: batch._id,
    $or: [
      { status: { $in: ["confirmed", "dispatched", "delivered"] } },
      { paymentStatus: { $in: ["paid", "refund_pending"] } },
    ],
  });

  if (confirmedCount > 0) {
    throw new AppError(
      400,
      "This batch cannot be deleted because it already has confirmed orders."
    );
  }

  await Order.deleteMany({ batchId: batch._id, status: { $in: ["pending", "failed"] } });
  await Batch.findByIdAndDelete(batch._id);

  return { deletedId: String(batch._id) };
}

export async function updateBatchStatusService(operatorUser, batchId, nextStatus) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Batch not found.");
  }

  const batch = await Batch.findById(batchId);
  if (!batch) {
    throw new AppError(404, "Batch not found.");
  }

  if (batch.operatorEmail !== operatorUser.email.toLowerCase()) {
    throw new AppError(403, "Forbidden: you can only update your own batches.");
  }

  const currentStatus = batch.status;
  const target = String(nextStatus || "").trim().toLowerCase();

  let affectedOrders = 0;

  if (currentStatus === "open" && target === "dispatched") {
    batch.status = "dispatched";
    await batch.save();
    const res = await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "dispatched" } }
    );
    affectedOrders = res.modifiedCount || 0;
  } else if (currentStatus === "open" && target === "cancelled") {
    batch.status = "cancelled";
    await batch.save();
    const res = await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "cancelled", paymentStatus: "refund_pending" } }
    );
    await Order.updateMany(
      { batchId: batch._id, status: "pending" },
      { $set: { status: "cancelled" } }
    );
    affectedOrders = res.modifiedCount || 0;
  } else if (currentStatus === "dispatched" && target === "delivered") {
    batch.status = "delivered";
    await batch.save();
    const res = await Order.updateMany(
      { batchId: batch._id, status: "dispatched" },
      { $set: { status: "delivered" } }
    );
    affectedOrders = res.modifiedCount || 0;
  } else {
    throw new AppError(
      400,
      `Invalid status change: cannot transition batch from "${currentStatus}" to "${target}".`
    );
  }

  return { batch, affectedOrders };
}

export async function getOperatorBatchesService(operatorEmail) {
  await connectDB();
  const normalized = String(operatorEmail).toLowerCase();

  const [batches, orderCountsAgg] = await Promise.all([
    Batch.find({ operatorEmail: normalized }).sort({ createdAt: -1 }).lean(),
    Order.aggregate([
      {
        $match: {
          operatorEmail: normalized,
          status: { $ne: "pending" },
        },
      },
      {
        $group: {
          _id: "$batchId",
          totalOrders: { $sum: 1 },
          confirmedOrFulfilledCount: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $in: ["$status", ["confirmed", "dispatched", "delivered"]] },
                    { $in: ["$paymentStatus", ["paid", "refund_pending"]] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const countsMap = new Map(orderCountsAgg.map((item) => [String(item._id), item]));

  return batches.map((b) => {
    const counts = countsMap.get(String(b._id));
    const soldKg = Math.max(0, (b.totalKg || 0) - (b.availableKg || 0));
    return {
      ...b,
      soldKg,
      totalOrders: counts?.totalOrders || 0,
      hasConfirmedOrders: (counts?.confirmedOrFulfilledCount || 0) > 0,
    };
  });
}

export async function getBatchOrdersForOperatorService(operatorEmail, batchId) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(batchId)) {
    throw new AppError(404, "Batch not found.");
  }

  const batch = await Batch.findById(batchId).lean();
  if (!batch) {
    throw new AppError(404, "Batch not found.");
  }

  if (batch.operatorEmail !== String(operatorEmail).toLowerCase()) {
    throw new AppError(403, "Forbidden: you can only view orders for your own batches.");
  }

  const [orders, revenueAgg] = await Promise.all([
    Order.find({
      batchId: batch._id,
      status: { $ne: "pending" },
    })
      .sort({ createdAt: -1 })
      .lean(),
    Payment.aggregate([
      { $match: { batchId: batch._id, status: "VALID" } },
      { $group: { _id: null, revenue: { $sum: "$amount" } } },
    ]),
  ]);

  const totalKgSold = orders.reduce((acc, o) => {
    if (["confirmed", "dispatched", "delivered"].includes(o.status)) {
      return acc + (o.quantityKg || 0);
    }
    return acc;
  }, 0);

  return {
    batch,
    summary: {
      totalOrders: orders.length,
      totalKgSold: Math.max(totalKgSold, batch.totalKg - batch.availableKg),
      kgLeft: batch.availableKg,
      revenue: revenueAgg[0]?.revenue || 0,
    },
    orders,
  };
}

export async function getOperatorStatsService(operatorEmail) {
  await connectDB();
  const normalized = String(operatorEmail).toLowerCase();

  const [batchAgg, statusAgg, revenueAgg, recentBatches] = await Promise.all([
    Batch.aggregate([
      { $match: { operatorEmail: normalized } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: {
            $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] },
          },
          totalCapacityKg: { $sum: "$totalKg" },
          totalKgSold: {
            $sum: {
              $cond: [
                { $ne: ["$status", "cancelled"] },
                { $subtract: ["$totalKg", "$availableKg"] },
                0,
              ],
            },
          },
        },
      },
    ]),
    Batch.aggregate([
      { $match: { operatorEmail: normalized } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { operatorEmail: normalized, status: "VALID" } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
          paidTransactions: { $sum: 1 },
        },
      },
    ]),
    Batch.find({ operatorEmail: normalized }).sort({ createdAt: -1 }).limit(5).lean(),
  ]);

  const bSummary = batchAgg[0] || {
    totalBatches: 0,
    openBatches: 0,
    totalCapacityKg: 0,
    totalKgSold: 0,
  };

  return {
    totalBatches: bSummary.totalBatches,
    openBatches: bSummary.openBatches,
    totalCapacityKg: bSummary.totalCapacityKg,
    totalKgSold: bSummary.totalKgSold,
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
    paidTransactions: revenueAgg[0]?.paidTransactions || 0,
    batchesByStatus: statusAgg.map((s) => ({ status: s._id, count: s.count })),
    recentBatches,
  };
}

export async function getAdminBatchesService({ status, search } = {}) {
  await connectDB();

  const filter = {};
  if (
    status &&
    ["open", "dispatched", "delivered", "cancelled"].includes(String(status))
  ) {
    filter.status = String(status);
  }
  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { title: regex },
      { cropName: regex },
      { farmName: regex },
      { operatorEmail: regex },
      { district: regex },
    ];
  }

  return Batch.find(filter).sort({ createdAt: -1 }).lean();
}
