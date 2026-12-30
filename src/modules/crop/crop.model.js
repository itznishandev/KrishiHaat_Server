import mongoose from "mongoose";
import { CROP_CATEGORIES } from "../../constants/districts.js";

const cropSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    category: {
      type: String,
      enum: CROP_CATEGORIES,
      required: true,
      index: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    season: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    collection: "crops",
    timestamps: true,
  }
);

export const Crop = mongoose.models.Crop || mongoose.model("Crop", cropSchema);
