import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    image: {
      type: String,
      default: "",
    },
    role: {
      type: String,
      enum: ["user", "operator", "admin"],
      default: "user",
      index: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    district: {
      type: String,
      default: "Dhaka",
      trim: true,
    },
    address: {
      type: String,
      default: "",
      trim: true,
    },
    farmName: {
      type: String,
      default: "",
      trim: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    passwordHash: {
      type: String,
      select: false,
      default: "",
    },
  },
  {
    collection: "user",
    timestamps: true,
  }
);

export function sanitizeUser(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete obj.passwordHash;
  delete obj.__v;
  return {
    _id: String(obj._id),
    name: obj.name || "",
    email: obj.email || "",
    image: obj.image || "",
    role: obj.role || "user",
    phone: obj.phone || "",
    district: obj.district || "Dhaka",
    address: obj.address || "",
    farmName: obj.farmName || "",
    isVerified: Boolean(obj.isVerified),
    createdAt: obj.createdAt || new Date(),
  };
}

export const User = mongoose.models.User || mongoose.model("User", userSchema, "user");
