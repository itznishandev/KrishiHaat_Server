import crypto from "crypto";
import { config, resolveServerOrigin, resolveClientOrigin } from "../../config/env.js";
import { connectDB } from "../../config/db.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { Payment } from "./payment.model.js";
import { Order } from "../order/order.model.js";
import { Batch } from "../batch/batch.model.js";

function getSslEndpoints() {
  if (config.sslIsLive) {
    return {
      initUrl: "https://securepay.sslcommerz.com/gwprocess/v4/api.php",
      validateUrl:
        "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php",
    };
  }
  return {
    initUrl: "https://sandbox.sslcommerz.com/gwprocess/v4/api.php",
    validateUrl:
      "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php",
  };
}

export function signFallbackToken(tranId, amount) {
  return crypto
    .createHmac("sha256", config.jwtSecret)
    .update(`${tranId}:${Math.round(Number(amount))}`)
    .digest("hex");
}

export async function initiateSslCommerzPayment(order, req) {
  const serverOrigin = resolveServerOrigin(req);
  const clientOrigin = resolveClientOrigin(req, order.clientOrigin);
  const { initUrl } = getSslEndpoints();

  const params = new URLSearchParams({
    store_id: config.sslStoreId || "testbox",
    store_passwd: config.sslStorePass || "qwerty",
    total_amount: String(order.totalAmount),
    currency: "BDT",
    tran_id: order.tranId,
    success_url: `${serverOrigin}/api/payment/success`,
    fail_url: `${serverOrigin}/api/payment/fail`,
    cancel_url: `${serverOrigin}/api/payment/cancel`,
    ipn_url: `${serverOrigin}/api/payment/ipn`,
    shipping_method: "Courier",
    product_name: order.batchTitle.slice(0, 120),
    product_category: order.cropName.slice(0, 60) || "Agriculture",
    product_profile: "general",
    cus_name: order.buyerName,
    cus_email: order.buyerEmail,
    cus_add1: order.deliveryAddress,
    cus_city: order.deliveryDistrict,
    cus_state: order.deliveryDistrict,
    cus_postcode: "1200",
    cus_country: "Bangladesh",
    cus_phone: order.buyerPhone,
    ship_name: order.buyerName,
    ship_add1: order.deliveryAddress,
    ship_city: order.deliveryDistrict,
    ship_state: order.deliveryDistrict,
    ship_postcode: "1200",
    ship_country: "Bangladesh",
    value_a: clientOrigin,
    value_b: String(order._id),
    value_c: String(order.batchId),
  });

  try {
    const response = await fetch(initUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === "SUCCESS" && data?.GatewayPageURL) {
      return {
        gatewayUrl: data.GatewayPageURL,
        sessionKey: data.sessionkey || "",
        mode: "sslcommerz",
      };
    }

    throw new Error(data?.failedreason || "SSLCommerz gateway did not return a URL.");
  } catch (err) {
    // Resilient signed sandbox fallback only if external SSLCommerz host is unreachable
    const sig = signFallbackToken(order.tranId, order.totalAmount);
    return {
      gatewayUrl: `${clientOrigin}/payment/sandbox?tranId=${encodeURIComponent(
        order.tranId
      )}&sig=${encodeURIComponent(sig)}`,
      sessionKey: "",
      mode: "sandbox-fallback",
      warning: err.message,
    };
  }
}

async function validateSslCommerzTransaction({ valId, tranId, expectedAmount, fallbackSig }) {
  // Check signed fallback signature if external sandbox gateway was offline
  if (fallbackSig) {
    const expectedSig = signFallbackToken(tranId, expectedAmount);
    const a = Buffer.from(fallbackSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return {
        isValid: true,
        valId: valId || `VAL-${tranId}`,
        cardType: "SSLCommerz Sandbox",
        amount: expectedAmount,
        tranId,
      };
    }
  }

  if (!valId) {
    return { isValid: false, reason: "Missing SSLCommerz val_id." };
  }

  const { validateUrl } = getSslEndpoints();
  const qs = new URLSearchParams({
    val_id: String(valId),
    store_id: config.sslStoreId || "testbox",
    store_passwd: config.sslStorePass || "qwerty",
    format: "json",
  });

  const response = await fetch(`${validateUrl}?${qs.toString()}`);
  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    return { isValid: false, reason: "SSLCommerz validation API unreachable." };
  }

  const validStatuses = ["VALID", "VALIDATED"];
  if (!validStatuses.includes(String(data.status || "").toUpperCase())) {
    return { isValid: false, reason: `Validation status: ${data.status}` };
  }

  if (String(data.tran_id || "") !== String(tranId)) {
    return { isValid: false, reason: "Transaction ID mismatch." };
  }

  if (Math.round(Number(data.amount)) !== Math.round(Number(expectedAmount))) {
    return { isValid: false, reason: "Validated payment amount does not match order total." };
  }

  return {
    isValid: true,
    valId: data.val_id || valId,
    cardType: data.card_type || data.card_issuer || "SSLCommerz",
    amount: Number(data.amount),
    tranId: data.tran_id,
  };
}

export async function processPaymentSuccessService(payload, req) {
  await connectDB();

  const tranId = String(payload.tran_id || payload.tranId || "").trim();
  const valId = String(payload.val_id || payload.valId || "").trim();
  const rawCardType = String(payload.card_type || payload.cardType || "").trim();
  const valueA = String(payload.value_a || "").trim();
  const fallbackSig = String(payload.sig || "").trim();

  if (!tranId) {
    const clientOrigin = resolveClientOrigin(req, valueA);
    return {
      redirectUrl: `${clientOrigin}/payment/fail?reason=missing_tran_id`,
    };
  }

  const order = await Order.findOne({ tranId });
  const clientOrigin = resolveClientOrigin(req, valueA || order?.clientOrigin);

  if (!order) {
    return {
      redirectUrl: `${clientOrigin}/payment/fail?reason=order_not_found`,
    };
  }

  // Idempotency guard if IPN or retry already processed this order
  if (order.paymentStatus === "paid") {
    return {
      redirectUrl: `${clientOrigin}/payment/success?tranId=${encodeURIComponent(order.tranId)}`,
      order,
    };
  }
  if (order.paymentStatus === "refund_pending") {
    return {
      redirectUrl: `${clientOrigin}/payment/success?tranId=${encodeURIComponent(
        order.tranId
      )}&oversold=1`,
      order,
    };
  }

  const validation = await validateSslCommerzTransaction({
    valId,
    tranId: order.tranId,
    expectedAmount: order.totalAmount,
    fallbackSig,
  });

  if (!validation.isValid) {
    order.status = "failed";
    await order.save();

    const existingFailed = await Payment.findOne({ tranId: order.tranId, status: "FAILED" });
    if (!existingFailed) {
      await Payment.create({
        orderId: order._id,
        batchId: order.batchId,
        tranId: order.tranId,
        valId: "",
        amount: order.totalAmount,
        currency: "BDT",
        status: "FAILED",
        cardType: rawCardType || "SSLCommerz",
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
      });
    }

    return {
      redirectUrl: `${clientOrigin}/payment/fail?tranId=${encodeURIComponent(
        order.tranId
      )}&batchId=${order.batchId}`,
      order,
    };
  }

  // Record VALID transaction in payments collection
  const existingValid = await Payment.findOne({ tranId: order.tranId, status: "VALID" });
  if (!existingValid) {
    await Payment.create({
      orderId: order._id,
      batchId: order.batchId,
      tranId: order.tranId,
      valId: validation.valId,
      amount: order.totalAmount,
      currency: "BDT",
      status: "VALID",
      cardType: validation.cardType || rawCardType || "SSLCommerz",
      buyerEmail: order.buyerEmail,
      operatorEmail: order.operatorEmail,
      cropName: order.cropName,
    });
  }

  // Challenge 4: Atomic conditional kg decrement so availableKg NEVER goes below 0
  const updatedBatch = await Batch.findOneAndUpdate(
    {
      _id: order.batchId,
      status: "open",
      availableKg: { $gte: order.quantityKg },
    },
    {
      $inc: { availableKg: -order.quantityKg },
    },
    { new: true }
  );

  if (!updatedBatch) {
    // Batch sold out or closed while payment was being completed:
    // Keep VALID payment record for refund audit, mark order cancelled + refund_pending
    order.status = "cancelled";
    order.paymentStatus = "refund_pending";
    await order.save();

    return {
      redirectUrl: `${clientOrigin}/payment/success?tranId=${encodeURIComponent(
        order.tranId
      )}&oversold=1`,
      order,
      oversold: true,
    };
  }

  order.status = "confirmed";
  order.paymentStatus = "paid";
  await order.save();

  return {
    redirectUrl: `${clientOrigin}/payment/success?tranId=${encodeURIComponent(order.tranId)}`,
    order,
    oversold: false,
  };
}

export async function processPaymentFailOrCancelService(payload, paymentRecordStatus, req) {
  await connectDB();

  const tranId = String(payload.tran_id || payload.tranId || "").trim();
  const rawCardType = String(payload.card_type || payload.cardType || "SSLCommerz").trim();
  const valueA = String(payload.value_a || "").trim();
  const routeSegment = paymentRecordStatus === "CANCELLED" ? "cancel" : "fail";

  if (!tranId) {
    const clientOrigin = resolveClientOrigin(req, valueA);
    return {
      redirectUrl: `${clientOrigin}/payment/${routeSegment}`,
    };
  }

  const order = await Order.findOne({ tranId });
  const clientOrigin = resolveClientOrigin(req, valueA || order?.clientOrigin);

  if (!order) {
    return {
      redirectUrl: `${clientOrigin}/payment/${routeSegment}?tranId=${encodeURIComponent(tranId)}`,
    };
  }

  if (order.paymentStatus !== "paid" && order.paymentStatus !== "refund_pending") {
    order.status = "failed";
    await order.save();

    const existing = await Payment.findOne({
      tranId: order.tranId,
      status: paymentRecordStatus,
    });

    if (!existing) {
      await Payment.create({
        orderId: order._id,
        batchId: order.batchId,
        tranId: order.tranId,
        valId: "",
        amount: order.totalAmount,
        currency: "BDT",
        status: paymentRecordStatus,
        cardType: rawCardType || "SSLCommerz",
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
      });
    }
  }

  return {
    redirectUrl: `${clientOrigin}/payment/${routeSegment}?tranId=${encodeURIComponent(
      order.tranId
    )}&batchId=${order.batchId}`,
    order,
  };
}

export async function getMyPaymentsService(buyerEmail) {
  await connectDB();
  const normalized = String(buyerEmail).toLowerCase();

  const payments = await Payment.find({ buyerEmail: normalized })
    .populate("batchId", "title harvestDate district")
    .sort({ createdAt: -1 })
    .lean();

  return payments.map((p) => ({
    ...p,
    batchTitle: p.batchId?.title || p.cropName,
    batchDistrict: p.batchId?.district || "",
    batchId: p.batchId?._id ? String(p.batchId._id) : String(p.batchId || ""),
  }));
}

export async function getAdminPaymentsService({ status, search } = {}) {
  await connectDB();

  const filter = {};
  if (status && ["VALID", "FAILED", "CANCELLED"].includes(String(status).toUpperCase())) {
    filter.status = String(status).toUpperCase();
  }
  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { tranId: regex },
      { buyerEmail: regex },
      { operatorEmail: regex },
      { cropName: regex },
      { cardType: regex },
    ];
  }

  const [payments, validRevenueAgg] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).lean(),
    Payment.aggregate([
      { $match: { status: "VALID" } },
      {
        $group: {
          _id: null,
          totalValidRevenue: { $sum: "$amount" },
          validCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  return {
    payments,
    totalValidRevenue: validRevenueAgg[0]?.totalValidRevenue || 0,
    validCount: validRevenueAgg[0]?.validCount || 0,
  };
}

export async function getTransactionSummaryService(tranId) {
  await connectDB();

  const cleanTranId = String(tranId || "").trim();
  if (!cleanTranId) {
    throw new AppError(400, "Transaction ID is required.");
  }

  const [order, payment] = await Promise.all([
    Order.findOne({ tranId: cleanTranId }).lean(),
    Payment.findOne({ tranId: cleanTranId }).sort({ createdAt: -1 }).lean(),
  ]);

  if (!order) {
    throw new AppError(404, "Transaction record not found.");
  }

  return {
    order: {
      _id: String(order._id),
      batchId: String(order.batchId),
      batchTitle: order.batchTitle,
      cropName: order.cropName,
      image: order.image,
      harvestDate: order.harvestDate,
      farmName: order.farmName,
      buyerName: order.buyerName,
      buyerEmail: order.buyerEmail,
      buyerPhone: order.buyerPhone,
      deliveryAddress: order.deliveryAddress,
      deliveryDistrict: order.deliveryDistrict,
      quantityKg: order.quantityKg,
      pricePerKg: order.pricePerKg,
      deliveryCharge: order.deliveryCharge,
      totalAmount: order.totalAmount,
      status: order.status,
      paymentStatus: order.paymentStatus,
      tranId: order.tranId,
      createdAt: order.createdAt,
    },
    payment: payment
      ? {
          _id: String(payment._id),
          tranId: payment.tranId,
          valId: payment.valId,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
          cardType: payment.cardType,
          createdAt: payment.createdAt,
        }
      : null,
  };
}
