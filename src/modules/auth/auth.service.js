import bcrypt from "bcryptjs";
import { verifyPassword } from "better-auth/crypto";
import { fromNodeHeaders } from "better-auth/node";
import { connectDB, getBetterAuthDb } from "../../config/db.js";
import { getBetterAuth } from "../../config/betterAuth.js";
import { BANGLADESH_DISTRICTS } from "../../constants/districts.js";
import { AppError } from "../../middlewares/error.middleware.js";
import { signAccessToken } from "../../middlewares/auth.middleware.js";
import { User, sanitizeUser } from "../user/user.model.js";

export function validatePasswordStrength(password) {
  const pwd = String(password || "");
  if (pwd.length < 6) {
    throw new AppError(400, "Password must be at least 6 characters long.");
  }
  if (!/[A-Z]/.test(pwd)) {
    throw new AppError(400, "Password must contain at least one uppercase letter.");
  }
  if (!/[a-z]/.test(pwd)) {
    throw new AppError(400, "Password must contain at least one lowercase letter.");
  }
}

export async function registerUserService(payload) {
  await connectDB();

  const name = String(payload.name || "").trim();
  const email = String(payload.email || "").trim().toLowerCase();
  const password = String(payload.password || "");
  const phone = String(payload.phone || "").trim();
  const district = String(payload.district || "Dhaka").trim();
  const address = String(payload.address || "").trim();
  const image = String(payload.image || "").trim();

  // Server security rule: anything other than 'user' or 'operator' becomes 'user'
  const requestedRole = String(payload.role || "user").trim().toLowerCase();
  const role = requestedRole === "operator" ? "operator" : "user";
  const farmName = role === "operator" ? String(payload.farmName || "").trim() : "";

  if (!name || name.length < 2) {
    throw new AppError(400, "Full name is required (at least 2 characters).");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, "Please provide a valid email address.");
  }
  validatePasswordStrength(password);

  if (!phone || phone.length < 7) {
    throw new AppError(400, "A valid phone number is required.");
  }
  if (!BANGLADESH_DISTRICTS.includes(district)) {
    throw new AppError(400, "Please select one of the 64 districts of Bangladesh.");
  }
  if (role === "operator" && !farmName) {
    throw new AppError(400, "Farm or cooperative group name is required for operators.");
  }

  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(409, "An account with this email already exists.");
  }

  const passwordHash = await bcrypt.hash(password, 10);

  // Register through BetterAuth so 'user' + 'account' credential records stay synchronized
  const auth = getBetterAuth();
  try {
    await auth.api.signUpEmail({
      body: {
        name,
        email,
        password,
        image,
        role,
        phone,
        district,
        address,
        farmName,
      },
    });
  } catch (err) {
    const msg = String(err?.message || "");
    if (/exist|already/i.test(msg)) {
      throw new AppError(409, "An account with this email already exists.");
    }
    throw new AppError(400, msg || "Registration failed.");
  }

  const userDoc = await User.findOneAndUpdate(
    { email },
    {
      $set: {
        name,
        image,
        role,
        phone,
        district,
        address,
        farmName,
        isVerified: false,
        passwordHash,
      },
    },
    { new: true }
  );

  if (!userDoc) {
    throw new AppError(500, "Account created but profile synchronization failed.");
  }

  const cleanUser = sanitizeUser(userDoc);
  const token = signAccessToken(cleanUser);

  return { user: cleanUser, token };
}

export async function loginUserService({ email: rawEmail, password: rawPassword }) {
  await connectDB();

  const email = String(rawEmail || "").trim().toLowerCase();
  const password = String(rawPassword || "");

  if (!email || !password) {
    throw new AppError(400, "Email and password are required.");
  }

  const userDoc = await User.findOne({ email }).select("+passwordHash");
  if (!userDoc) {
    throw new AppError(401, "Invalid email or password.");
  }

  let isMatch = false;

  if (userDoc.passwordHash) {
    isMatch = await bcrypt.compare(password, userDoc.passwordHash);
  }

  if (!isMatch) {
    // Check BetterAuth credential account record
    const db = getBetterAuthDb();
    const account = await db.collection("account").findOne({
      $or: [
        { userId: userDoc._id, providerId: "credential" },
        { userId: String(userDoc._id), providerId: "credential" },
      ],
    });

    if (account?.password) {
      try {
        isMatch = await verifyPassword({
          hash: account.password,
          password,
        });
      } catch {
        isMatch = false;
      }
    }
  }

  if (!isMatch) {
    throw new AppError(401, "Invalid email or password.");
  }

  const cleanUser = sanitizeUser(userDoc);
  const token = signAccessToken(cleanUser);

  return { user: cleanUser, token };
}

export async function syncBetterAuthSessionService(req) {
  await connectDB();

  const auth = getBetterAuth();
  let sessionUser = null;

  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (session?.user?.email) {
      sessionUser = session.user;
    }
  } catch {
    // fallback to sessionToken lookup below if cross-origin
  }

  const bodySessionToken = String(req.body?.sessionToken || "").trim();
  if (!sessionUser && bodySessionToken) {
    const rawToken = bodySessionToken.split(".")[0];
    const db = getBetterAuthDb();
    const sessionDoc = await db.collection("session").findOne({
      $or: [{ token: bodySessionToken }, { token: rawToken }],
    });

    if (sessionDoc && (!sessionDoc.expiresAt || new Date(sessionDoc.expiresAt) > new Date())) {
      const uid = sessionDoc.userId;
      const foundUser = await User.findById(uid).catch(() => null);
      if (foundUser) {
        sessionUser = foundUser;
      }
    }
  }

  if (!sessionUser?.email) {
    throw new AppError(401, "No active BetterAuth session found.");
  }

  const email = String(sessionUser.email).toLowerCase();
  let userDoc = await User.findOne({ email });

  if (!userDoc) {
    userDoc = await User.create({
      name: sessionUser.name || email.split("@")[0],
      email,
      emailVerified: true,
      image: sessionUser.image || "",
      role: "user",
      district: "Dhaka",
      isVerified: false,
    });
  } else {
    const updates = {};
    if (!userDoc.role) updates.role = "user";
    if (!userDoc.district) updates.district = "Dhaka";
    if (typeof userDoc.isVerified !== "boolean") updates.isVerified = false;
    if (!userDoc.image && sessionUser.image) updates.image = sessionUser.image;
    if (Object.keys(updates).length > 0) {
      userDoc = await User.findByIdAndUpdate(userDoc._id, { $set: updates }, { new: true });
    }
  }

  const cleanUser = sanitizeUser(userDoc);
  const token = signAccessToken(cleanUser);

  return { user: cleanUser, token };
}
