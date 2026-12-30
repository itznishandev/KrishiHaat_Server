import { connectDB } from "../../config/db.js";
import { BANGLADESH_DISTRICTS } from "../../constants/districts.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { User, sanitizeUser } from "./user.model.js";
import { Batch } from "../batch/batch.model.js";
import { Order } from "../order/order.model.js";
import { Payment } from "../payment/payment.model.js";
import { Crop } from "../crop/crop.model.js";

export async function updateProfileService(email, payload) {
  await connectDB();

  const userDoc = await User.findOne({ email: String(email).toLowerCase() });
  if (!userDoc) {
    throw new AppError(404, "User profile not found.");
  }

  const updates = {};

  if (payload.name !== undefined) {
    const cleanName = String(payload.name || "").trim();
    if (cleanName.length < 2) {
      throw new AppError(400, "Name must be at least 2 characters long.");
    }
    updates.name = cleanName;
  }

  if (payload.image !== undefined) {
    updates.image = String(payload.image || "").trim();
  }

  if (payload.phone !== undefined) {
    const cleanPhone = String(payload.phone || "").trim();
    if (!cleanPhone) {
      throw new AppError(400, "Phone number cannot be empty.");
    }
    updates.phone = cleanPhone;
  }

  if (payload.district !== undefined) {
    const cleanDistrict = String(payload.district || "").trim();
    if (!BANGLADESH_DISTRICTS.includes(cleanDistrict)) {
      throw new AppError(400, "Please choose a valid district of Bangladesh.");
    }
    updates.district = cleanDistrict;
  }

  if (payload.address !== undefined) {
    updates.address = String(payload.address || "").trim();
  }

  if (userDoc.role === "operator" && payload.farmName !== undefined) {
    const cleanFarm = String(payload.farmName || "").trim();
    if (!cleanFarm) {
      throw new AppError(400, "Farm name is required for operator accounts.");
    }
    updates.farmName = cleanFarm;
  }

  const updated = await User.findByIdAndUpdate(
    userDoc._id,
    { $set: updates },
    { new: true }
  );

  // Keep denormalized operator info synchronized on batches if name or farmName changed
  if (userDoc.role === "operator" && (updates.name || updates.farmName)) {
    const batchSync = {};
    if (updates.name) batchSync.operatorName = updates.name;
    if (updates.farmName) batchSync.farmName = updates.farmName;
    await Batch.updateMany({ operatorEmail: userDoc.email }, { $set: batchSync });
    if (updates.farmName) {
      await Order.updateMany(
        { operatorEmail: userDoc.email },
        { $set: { farmName: updates.farmName } }
      );
    }
  }

  return sanitizeUser(updated);
}

export async function getUserDashboardStatsService(buyerEmail) {
  await connectDB();
  const normalizedEmail = String(buyerEmail).toLowerCase();

  const [aggResult, statusBreakdown, recentOrders] = await Promise.all([
    Order.aggregate([
      {
        $match: {
          buyerEmail: normalizedEmail,
          status: { $ne: "pending" },
        },
      },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          activeOrders: {
            $sum: {
              $cond: [{ $in: ["$status", ["confirmed", "dispatched"]] }, 1, 0],
            },
          },
          deliveredOrders: {
            $sum: {
              $cond: [{ $eq: ["$status", "delivered"] }, 1, 0],
            },
          },
          totalKgPurchased: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "paid"] },
                    { $in: ["$status", ["confirmed", "dispatched", "delivered"]] },
                  ],
                },
                "$quantityKg",
                0,
              ],
            },
          },
          totalSpent: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$paymentStatus", "paid"] },
                    { $in: ["$status", ["confirmed", "dispatched", "delivered"]] },
                  ],
                },
                "$totalAmount",
                0,
              ],
            },
          },
        },
      },
    ]),
    Order.aggregate([
      { $match: { buyerEmail: normalizedEmail, status: { $ne: "pending" } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.find({ buyerEmail: normalizedEmail, status: { $ne: "pending" } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const summary = aggResult[0] || {
    totalOrders: 0,
    activeOrders: 0,
    deliveredOrders: 0,
    totalKgPurchased: 0,
    totalSpent: 0,
  };

  return {
    totalOrders: summary.totalOrders,
    activeOrders: summary.activeOrders,
    deliveredOrders: summary.deliveredOrders,
    totalKgPurchased: summary.totalKgPurchased,
    totalSpent: summary.totalSpent,
    statusBreakdown: statusBreakdown.map((s) => ({
      status: s._id,
      count: s.count,
    })),
    recentOrders,
  };
}

export async function getAdminUsersService({ role, search } = {}) {
  await connectDB();

  const filter = {};
  if (role && ["user", "operator", "admin"].includes(role)) {
    filter.role = role;
  }
  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ name: regex }, { email: regex }, { farmName: regex }, { district: regex }];
  }

  const users = await User.find(filter).sort({ createdAt: -1 });
  return users.map(sanitizeUser);
}

export async function verifyOperatorService(userId, explicitVerified) {
  await connectDB();

  const target = await User.findById(userId);
  if (!target) {
    throw new AppError(404, "User account not found.");
  }
  if (target.role !== "operator") {
    throw new AppError(400, "Only operator accounts can be verified or unverified.");
  }

  const nextVerified =
    typeof explicitVerified === "boolean" ? explicitVerified : !target.isVerified;

  target.isVerified = nextVerified;
  await target.save();

  return sanitizeUser(target);
}

export async function getAdminDashboardStatsService() {
  await connectDB();

  const [
    userRoleAgg,
    batchStatusAgg,
    revenueAgg,
    revenueByCategoryAgg,
    monthlyRevenueAgg,
    totalCrops,
    pendingOperatorsList,
    recentTransactions,
  ] = await Promise.all([
    User.aggregate([
      {
        $group: {
          _id: "$role",
          count: { $sum: 1 },
          verifiedCount: {
            $sum: { $cond: [{ $eq: ["$isVerified", true] }, 1, 0] },
          },
          pendingCount: {
            $sum: { $cond: [{ $eq: ["$isVerified", false] }, 1, 0] },
          },
        },
      },
    ]),
    Batch.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalKg: { $sum: "$totalKg" },
          availableKg: { $sum: "$availableKg" },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: "VALID" } },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
          validTransactions: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: "VALID" } },
      {
        $lookup: {
          from: "batches",
          localField: "batchId",
          foreignField: "_id",
          as: "batch",
        },
      },
      { $unwind: { path: "$batch", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ["$batch.category", "Other"] },
          revenue: { $sum: "$amount" },
          transactions: { $sum: 1 },
        },
      },
      { $sort: { revenue: -1 } },
    ]),
    Payment.aggregate([
      { $match: { status: "VALID" } },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          revenue: { $sum: "$amount" },
          transactions: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
      { $limit: 8 },
    ]),
    Crop.countDocuments({}),
    User.find({ role: "operator", isVerified: false })
      .sort({ createdAt: -1 })
      .limit(5),
    Payment.find({}).sort({ createdAt: -1 }).limit(6).lean(),
  ]);

  let totalUsers = 0;
  let buyerCount = 0;
  let totalOperators = 0;
  let verifiedOperators = 0;
  let pendingOperators = 0;
  let adminCount = 0;

  for (const row of userRoleAgg) {
    totalUsers += row.count;
    if (row._id === "user") buyerCount = row.count;
    if (row._id === "admin") adminCount = row.count;
    if (row._id === "operator") {
      totalOperators = row.count;
      verifiedOperators = row.verifiedCount;
      pendingOperators = row.pendingCount;
    }
  }

  let totalBatches = 0;
  let openBatches = 0;
  let totalHarvestCapacityKg = 0;
  let totalRemainingKg = 0;

  const batchesByStatus = batchStatusAgg.map((b) => {
    totalBatches += b.count;
    if (b._id === "open") openBatches = b.count;
    totalHarvestCapacityKg += b.totalKg || 0;
    totalRemainingKg += b.availableKg || 0;
    return {
      status: b._id,
      count: b.count,
      totalKg: b.totalKg || 0,
      soldKg: Math.max(0, (b.totalKg || 0) - (b.availableKg || 0)),
    };
  });

  const MONTH_NAMES = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  const monthlyRevenue = monthlyRevenueAgg.map((m) => ({
    label: `${MONTH_NAMES[(m._id.month || 1) - 1]} ${String(m._id.year).slice(-2)}`,
    revenue: m.revenue,
    transactions: m.transactions,
  }));

  return {
    totalUsers,
    buyerCount,
    adminCount,
    totalOperators,
    verifiedOperators,
    pendingOperators,
    totalBatches,
    openBatches,
    totalCrops,
    totalHarvestCapacityKg,
    totalSoldKg: Math.max(0, totalHarvestCapacityKg - totalRemainingKg),
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
    validTransactions: revenueAgg[0]?.validTransactions || 0,
    revenueByCategory: revenueByCategoryAgg.map((item) => ({
      category: item._id,
      revenue: item.revenue,
      transactions: item.transactions,
    })),
    batchesByStatus,
    monthlyRevenue,
    pendingOperatorsList: pendingOperatorsList.map(sanitizeUser),
    recentTransactions,
  };
}
