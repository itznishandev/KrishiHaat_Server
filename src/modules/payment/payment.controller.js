import {
  processPaymentSuccessService,
  processPaymentFailOrCancelService,
  getMyPaymentsService,
  getAdminPaymentsService,
  getTransactionSummaryService,
} from "./payment.service.js";

export async function paymentSuccessController(req, res, next) {
  try {
    const payload = { ...(req.query || {}), ...(req.body || {}) };
    const { redirectUrl } = await processPaymentSuccessService(payload, req);
    return res.redirect(303, redirectUrl);
  } catch (err) {
    return next(err);
  }
}

export async function paymentFailController(req, res, next) {
  try {
    const payload = { ...(req.query || {}), ...(req.body || {}) };
    const { redirectUrl } = await processPaymentFailOrCancelService(
      payload,
      "FAILED",
      req
    );
    return res.redirect(303, redirectUrl);
  } catch (err) {
    return next(err);
  }
}

export async function paymentCancelController(req, res, next) {
  try {
    const payload = { ...(req.query || {}), ...(req.body || {}) };
    const { redirectUrl } = await processPaymentFailOrCancelService(
      payload,
      "CANCELLED",
      req
    );
    return res.redirect(303, redirectUrl);
  } catch (err) {
    return next(err);
  }
}

export async function paymentIpnController(req, res, next) {
  try {
    const payload = { ...(req.query || {}), ...(req.body || {}) };
    const status = String(payload.status || "").toUpperCase();
    if (status === "VALID" || status === "VALIDATED") {
      await processPaymentSuccessService(payload, req);
    } else if (status === "CANCELLED") {
      await processPaymentFailOrCancelService(payload, "CANCELLED", req);
    } else if (status === "FAILED") {
      await processPaymentFailOrCancelService(payload, "FAILED", req);
    }
    return res.status(200).json({ success: true, received: true });
  } catch (err) {
    return next(err);
  }
}

export async function getMyPaymentsController(req, res, next) {
  try {
    const payments = await getMyPaymentsService(req.user.email);
    return res.status(200).json({
      success: true,
      payments,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAdminPaymentsController(req, res, next) {
  try {
    const data = await getAdminPaymentsService({
      status: req.query.status,
      search: req.query.search,
    });
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getTransactionSummaryController(req, res, next) {
  try {
    const data = await getTransactionSummaryService(req.params.tranId);
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}
