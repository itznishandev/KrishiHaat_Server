import {
  createPreOrderAndInitPaymentService,
  getMyOrdersService,
  submitOrderReviewService,
} from "./order.service.js";

export async function createOrderController(req, res, next) {
  try {
    const result = await createPreOrderAndInitPaymentService(
      req.user,
      req.body || {},
      req
    );
    return res.status(201).json({
      success: true,
      message: "Pre-order created. Redirecting to SSLCommerz payment gateway.",
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMyOrdersController(req, res, next) {
  try {
    const orders = await getMyOrdersService(req.user.email, req.query.status);
    return res.status(200).json({
      success: true,
      orders,
    });
  } catch (err) {
    return next(err);
  }
}

export async function submitOrderReviewController(req, res, next) {
  try {
    const order = await submitOrderReviewService(
      req.user.email,
      req.params.id,
      req.body || {}
    );
    return res.status(200).json({
      success: true,
      message: "Thank you! Your harvest review has been published.",
      order,
    });
  } catch (err) {
    return next(err);
  }
}
