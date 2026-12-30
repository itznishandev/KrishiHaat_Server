import {
  getCropsService,
  createCropService,
  updateCropService,
  deleteCropService,
} from "./crop.service.js";

export async function getCropsController(req, res, next) {
  try {
    const crops = await getCropsService({
      activeOnly: req.query.activeOnly,
      category: req.query.category,
      search: req.query.search,
    });
    return res.status(200).json({
      success: true,
      crops,
    });
  } catch (err) {
    return next(err);
  }
}

export async function createCropController(req, res, next) {
  try {
    const crop = await createCropService(req.body || {});
    return res.status(201).json({
      success: true,
      message: "Crop added successfully.",
      crop,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateCropController(req, res, next) {
  try {
    const crop = await updateCropService(req.params.id, req.body || {});
    return res.status(200).json({
      success: true,
      message: "Crop updated successfully.",
      crop,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteCropController(req, res, next) {
  try {
    const result = await deleteCropService(req.params.id);
    return res.status(200).json({
      success: true,
      message: "Crop deleted successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}
