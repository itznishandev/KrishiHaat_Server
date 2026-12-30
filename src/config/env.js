import "dotenv/config";

export const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri: process.env.MONGODB_URI || "",
  mongodbDb: process.env.MONGODB_DB || "krishihaat_db",
  jwtSecret:
    process.env.JWT_SECRET || "krishihaat_jwt_secret_key_2026_cat0008_secure",
  jwtExpiresIn: "7d",
  betterAuthSecret:
    process.env.BETTER_AUTH_SECRET || "t06COGp5XEBVzx6QdXI4eojlrnFaZAYO",
  betterAuthUrl:
    process.env.BETTER_AUTH_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:5000"),
  clientUrl: (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, ""),
  serverUrl: (process.env.SERVER_URL || "http://localhost:5000").replace(/\/+$/, ""),
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  sslStoreId: (process.env.SSLCOMMERZ_STORE_ID || "testbox").trim(),
  sslStorePass: (process.env.SSLCOMMERZ_STORE_PASS || "qwerty").trim(),
  sslIsLive: String(process.env.SSLCOMMERZ_IS_LIVE || "false").toLowerCase() === "true",
  geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
  geminiModel: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim(),
  imgbbApiKey: (process.env.IMGBB_API_KEY || "").trim(),
};

export function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, "");
  const explicit = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5000",
    "http://127.0.0.1:5000",
    "https://krishihaatclient.vercel.app",
    "https://krishi-haat-server-seven.vercel.app",
    "https://krishihaat.vercel.app",
    config.clientUrl,
    config.serverUrl,
    config.betterAuthUrl,
  ]
    .filter(Boolean)
    .map((u) => u.replace(/\/+$/, ""));

  if (explicit.includes(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized)) return true;
  if (/^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(normalized)) return true;
  return false;
}

export function resolveServerOrigin(req) {
  const forwardedHost = req?.headers?.["x-forwarded-host"];
  const host = forwardedHost || req?.get?.("host") || "";
  const forwardedProto = req?.headers?.["x-forwarded-proto"];
  const proto = forwardedProto
    ? String(forwardedProto).split(",")[0].trim()
    : host && !host.includes("localhost") && !host.startsWith("127.0.0.1")
      ? "https"
      : req?.protocol || "http";

  const configuredServer = config.serverUrl;
  const isConfiguredLocal =
    !configuredServer ||
    configuredServer.includes("localhost") ||
    configuredServer.includes("127.0.0.1");

  if (host && !host.includes("localhost") && !host.startsWith("127.0.0.1")) {
    if (!isConfiguredLocal) return configuredServer;
    return `${proto}://${host}`.replace(/\/+$/, "");
  }

  if (configuredServer) return configuredServer;
  if (host) return `${proto}://${host}`.replace(/\/+$/, "");
  return "http://localhost:5000";
}

export function resolveClientOrigin(req, candidateOrigin = "") {
  if (
    candidateOrigin &&
    /^https?:\/\//i.test(candidateOrigin) &&
    isAllowedOrigin(candidateOrigin) &&
    !candidateOrigin.includes("sslcommerz.com")
  ) {
    return candidateOrigin.replace(/\/+$/, "");
  }

  const originHeader = req?.headers?.origin;
  if (
    originHeader &&
    /^https?:\/\//i.test(originHeader) &&
    isAllowedOrigin(originHeader) &&
    !originHeader.includes("sslcommerz.com")
  ) {
    return originHeader.replace(/\/+$/, "");
  }

  const referer = req?.headers?.referer;
  if (referer && /^https?:\/\//i.test(referer) && !referer.includes("sslcommerz.com")) {
    try {
      const parsed = new URL(referer);
      if (isAllowedOrigin(parsed.origin)) {
        return parsed.origin;
      }
    } catch {
      // ignore invalid referer
    }
  }

  return config.clientUrl || "http://localhost:3000";
}
