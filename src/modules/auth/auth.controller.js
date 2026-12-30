import {
  registerUserService,
  loginUserService,
  syncBetterAuthSessionService,
} from "./auth.service.js";

export async function registerController(req, res, next) {
  try {
    const result = await registerUserService(req.body || {});
    return res.status(201).json({
      success: true,
      message: "Account registered successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function loginController(req, res, next) {
  try {
    const result = await loginUserService(req.body || {});
    return res.status(200).json({
      success: true,
      message: "Logged in successfully.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function oauthSyncController(req, res, next) {
  try {
    const result = await syncBetterAuthSessionService(req);
    return res.status(200).json({
      success: true,
      message: "Session synchronized.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMeController(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
}
