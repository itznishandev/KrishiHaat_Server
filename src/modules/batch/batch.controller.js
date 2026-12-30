import {
  getPublicBatchesService,
  getBatchByIdService,
  createBatchService,
  updateBatchService,
  deleteBatchService,
  updateBatchStatusService,
  getOperatorBatchesService,
  getBatchOrdersForOperatorService,
  getOperatorStatsService,
  getAdminBatchesService,
} from "./batch.service.js";

export async function getPublicBatchesController(req, res, next) {
  try {
    const data = await getPublicBatchesService(req.query || {});
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getBatchByIdController(req, res, next) {
  try {
    const data = await getBatchByIdService(req.params.id);
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function createBatchController(req, res, next) {
  try {
    const batch = await createBatchService(req.user, req.body || {});
    return res.status(201).json({
      success: true,
      message: "Harvest batch created successfully.",
      batch,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateBatchController(req, res, next) {
  try {
    const batch = await updateBatchService(req.user, req.params.id, req.body || {});
    return res.status(200).json({
      success: true,
      message: "Harvest batch updated successfully.",
      batch,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteBatchController(req, res, next) {
  try {
    const result = await deleteBatchService(req.user, req.params.id);
    return res.status(200).json({
      success: true,
      message: "Harvest batch deleted successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateBatchStatusController(req, res, next) {
  try {
    const result = await updateBatchStatusService(
      req.user,
      req.params.id,
      req.body?.status
    );
    return res.status(200).json({
      success: true,
      message: `Batch marked as ${result.batch.status}.`,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getOperatorBatchesController(req, res, next) {
  try {
    const batches = await getOperatorBatchesService(req.user.email);
    return res.status(200).json({
      success: true,
      batches,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getBatchOrdersController(req, res, next) {
  try {
    const data = await getBatchOrdersForOperatorService(req.user.email, req.params.id);
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getOperatorStatsController(req, res, next) {
  try {
    const stats = await getOperatorStatsService(req.user.email);
    return res.status(200).json({
      success: true,
      stats,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAdminBatchesController(req, res, next) {
  try {
    const batches = await getAdminBatchesService({
      status: req.query.status,
      search: req.query.search,
    });
    return res.status(200).json({
      success: true,
      batches,
    });
  } catch (err) {
    return next(err);
  }
}
