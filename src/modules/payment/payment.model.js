import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Batch",
      required: true,
      index: true,
    },
    tranId: {
      type: String,
      required: true,
      index: true,
    },
    valId: {
      type: String,
      default: "",
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "BDT",
    },
    status: {
      type: String,
      enum: ["VALID", "FAILED", "CANCELLED"],
      required: true,
      index: true,
    },
    cardType: {
      type: String,
      default: "SSLCommerz",
    },
    buyerEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    operatorEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    cropName: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    collection: "payments",
    timestamps: true,
  }
);

export const Payment =
  mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
