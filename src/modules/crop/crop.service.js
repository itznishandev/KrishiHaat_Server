import mongoose from "mongoose";
import { connectDB } from "../../config/db.js";
import { CROP_CATEGORIES } from "../../constants/districts.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { Crop } from "./crop.model.js";
import { Batch } from "../batch/batch.model.js";

export async function getCropsService({ activeOnly, category, search } = {}) {
  await connectDB();

  const filter = {};
  if (activeOnly === true || activeOnly === "true") {
    filter.isActive = true;
  }
  if (category && CROP_CATEGORIES.includes(category)) {
    filter.category = category;
  }
  if (search && String(search).trim()) {
    const escaped = String(search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.name = new RegExp(escaped, "i");
  }

  const [crops, batchCounts] = await Promise.all([
    Crop.find(filter).sort({ isActive: -1, name: 1 }).lean(),
    Batch.aggregate([{ $group: { _id: "$cropId", count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(batchCounts.map((b) => [String(b._id), b.count]));

  return crops.map((crop) => ({
    ...crop,
    _id: String(crop._id),
    batchCount: countMap.get(String(crop._id)) || 0,
  }));
}

export async function createCropService(payload) {
  await connectDB();

  const name = String(payload.name || "").trim();
  const category = String(payload.category || "").trim();
  const image = String(payload.image || "").trim();
  const season = String(payload.season || "").trim();
  const description = String(payload.description || "").trim();
  const isActive = payload.isActive !== undefined ? Boolean(payload.isActive) : true;

  if (!name || name.length < 2) {
    throw new AppError(400, "Crop name is required.");
  }
  if (!CROP_CATEGORIES.includes(category)) {
    throw new AppError(400, "Please choose a valid crop category.");
  }
  if (!image) {
    throw new AppError(400, "Crop image URL is required.");
  }
  if (!season) {
    throw new AppError(400, "Harvest season is required (e.g. May to July).");
  }
  if (!description || description.length < 10) {
    throw new AppError(400, "Please provide a short crop description (at least 10 characters).");
  }

  const duplicate = await Crop.findOne({
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  });
  if (duplicate) {
    throw new AppError(409, "A crop with this name already exists.");
  }

  const created = await Crop.create({
    name,
    category,
    image,
    season,
    description,
    isActive,
  });

  return created;
}

export async function updateCropService(cropId, payload) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(cropId)) {
    throw new AppError(404, "Crop not found.");
  }

  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new AppError(404, "Crop not found.");
  }

  if (payload.name !== undefined) {
    const cleanName = String(payload.name || "").trim();
    if (!cleanName) throw new AppError(400, "Crop name cannot be empty.");
    const duplicate = await Crop.findOne({
      _id: { $ne: crop._id },
      name: {
        $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        $options: "i",
      },
    });
    if (duplicate) {
      throw new AppError(409, "Another crop with this name already exists.");
    }
    crop.name = cleanName;
  }

  if (payload.category !== undefined) {
    const cleanCat = String(payload.category || "").trim();
    if (!CROP_CATEGORIES.includes(cleanCat)) {
      throw new AppError(400, "Invalid crop category.");
    }
    crop.category = cleanCat;
  }

  if (payload.image !== undefined) {
    const cleanImg = String(payload.image || "").trim();
    if (!cleanImg) throw new AppError(400, "Crop image URL cannot be empty.");
    crop.image = cleanImg;
  }

  if (payload.season !== undefined) {
    const cleanSeason = String(payload.season || "").trim();
    if (!cleanSeason) throw new AppError(400, "Season cannot be empty.");
    crop.season = cleanSeason;
  }

  if (payload.description !== undefined) {
    const cleanDesc = String(payload.description || "").trim();
    if (!cleanDesc) throw new AppError(400, "Description cannot be empty.");
    crop.description = cleanDesc;
  }

  if (payload.isActive !== undefined) {
    crop.isActive = Boolean(payload.isActive);
  }

  await crop.save();

  // Sync cropName and category on open batches linked to this crop
  if (payload.name !== undefined || payload.category !== undefined) {
    await Batch.updateMany(
      { cropId: crop._id, status: "open" },
      { $set: { cropName: crop.name, category: crop.category } }
    );
  }

  return crop;
}

export async function deleteCropService(cropId) {
  await connectDB();

  if (!mongoose.Types.ObjectId.isValid(cropId)) {
    throw new AppError(404, "Crop not found.");
  }

  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new AppError(404, "Crop not found.");
  }

  const usedByBatchCount = await Batch.countDocuments({ cropId: crop._id });
  if (usedByBatchCount > 0) {
    throw new AppError(
      400,
      `Cannot delete "${crop.name}" because ${usedByBatchCount} harvest batch(es) use it. Deactivate the crop instead.`
    );
  }

  await Crop.findByIdAndDelete(crop._id);
  return { deletedId: String(crop._id) };
}
