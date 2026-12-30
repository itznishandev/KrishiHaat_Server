import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import { connectDB } from "../config/db.js";
import { User, sanitizeUser } from "../modules/user/user.model.js";

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: String(user.email).toLowerCase(),
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export async function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    let token = "";

    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else if (req.cookies?.krishihaat_token) {
      token = req.cookies.krishihaat_token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: authentication token is missing.",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, config.jwtSecret);
    } catch {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: invalid or expired authentication token.",
      });
    }

    if (!decoded?.email) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: malformed token payload.",
      });
    }

    await connectDB();
    const dbUser = await User.findOne({ email: String(decoded.email).toLowerCase() });
    if (!dbUser) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: account no longer exists.",
      });
    }

    req.user = sanitizeUser(dbUser);
    req.userDoc = dbUser;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function verifyUser(req, res, next) {
  if (!req.user || req.user.role !== "user") {
    return res.status(403).json({
      success: false,
      message: "Forbidden: buyer (user) privileges required.",
    });
  }
  return next();
}

export function verifyOperator(req, res, next) {
  if (!req.user || req.user.role !== "operator") {
    return res.status(403).json({
      success: false,
      message: "Forbidden: farmer operator privileges required.",
    });
  }
  return next();
}

export function verifyVerifiedOperator(req, res, next) {
  if (!req.user || req.user.role !== "operator") {
    return res.status(403).json({
      success: false,
      message: "Forbidden: farmer operator privileges required.",
    });
  }
  if (!req.user.isVerified) {
    return res.status(403).json({
      success: false,
      message:
        "Forbidden: your operator account is awaiting admin verification before managing batches.",
    });
  }
  return next();
}

export function verifyAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Forbidden: administrator privileges required.",
    });
  }
  return next();
}
