import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { config } from "./env.js";
import { getBetterAuthDb } from "./db.js";

let authInstance = null;

export function getBetterAuth() {
  if (authInstance) return authInstance;

  const db = getBetterAuthDb();

  authInstance = betterAuth({
    database: mongodbAdapter(db),
    secret: config.betterAuthSecret,
    baseURL: config.betterAuthUrl,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
    },
    socialProviders: {
      ...(config.googleClientId && config.googleClientSecret
        ? {
            google: {
              clientId: config.googleClientId,
              clientSecret: config.googleClientSecret,
              prompt: "select_account",
            },
          }
        : {}),
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: true,
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        district: {
          type: "string",
          required: false,
          defaultValue: "Dhaka",
          input: true,
        },
        address: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        farmName: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
        },
        isVerified: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const safeRole = user.role === "operator" ? "operator" : "user";
            return {
              data: {
                ...user,
                role: safeRole,
                isVerified: false,
                farmName: safeRole === "operator" ? String(user.farmName || "").trim() : "",
              },
            };
          },
        },
      },
    },
    trustedOrigins: [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:5000",
      "https://krishihaatclient.vercel.app",
      "https://krishi-haat-server-seven.vercel.app",
      "https://krishihaat.vercel.app",
      "https://*.vercel.app",
      "https://*.netlify.app",
      ...(config.clientUrl ? [config.clientUrl] : []),
      ...(config.serverUrl ? [config.serverUrl] : []),
      ...(config.betterAuthUrl ? [config.betterAuthUrl] : []),
    ],
  });

  return authInstance;
}
