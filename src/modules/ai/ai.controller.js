import {
  harvestAssistantChatService,
  generateStorageAndRecipeTipsService,
  operatorBatchAdvisorService,
} from "./ai.service.js";

export async function harvestChatController(req, res, next) {
  try {
    const result = await harvestAssistantChatService({
      message: req.body?.message,
      history: req.body?.history,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function storageTipsController(req, res, next) {
  try {
    const result = await generateStorageAndRecipeTipsService({
      batchId: req.body?.batchId || req.params?.batchId,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function operatorAdvisorController(req, res, next) {
  try {
    const result = await operatorBatchAdvisorService({
      ...(req.body || {}),
      farmName: req.user?.farmName || req.body?.farmName,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}
