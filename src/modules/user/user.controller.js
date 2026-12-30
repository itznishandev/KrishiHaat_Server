import {
  updateProfileService,
  getUserDashboardStatsService,
  getAdminUsersService,
  verifyOperatorService,
  getAdminDashboardStatsService,
} from "./user.service.js";

export async function updateProfileController(req, res, next) {
  try {
    const user = await updateProfileService(req.user.email, req.body || {});
    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getUserStatsController(req, res, next) {
  try {
    const stats = await getUserDashboardStatsService(req.user.email);
    return res.status(200).json({
      success: true,
      stats,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAdminUsersController(req, res, next) {
  try {
    const users = await getAdminUsersService({
      role: req.query.role,
      search: req.query.search,
    });
    return res.status(200).json({
      success: true,
      users,
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyOperatorController(req, res, next) {
  try {
    const explicit =
      typeof req.body?.isVerified === "boolean" ? req.body.isVerified : undefined;
    const user = await verifyOperatorService(req.params.id, explicit);
    return res.status(200).json({
      success: true,
      message: user.isVerified
        ? "Operator verified successfully."
        : "Operator verification revoked.",
      user,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAdminStatsController(req, res, next) {
  try {
    const stats = await getAdminDashboardStatsService();
    return res.status(200).json({
      success: true,
      stats,
    });
  } catch (err) {
    return next(err);
  }
}
