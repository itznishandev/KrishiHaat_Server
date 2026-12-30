import mongoose from "mongoose";
import { MongoClient } from "mongodb";
import { config } from "./env.js";

const globalCache = globalThis;

if (!globalCache.__krishihaat_mongoose) {
  globalCache.__krishihaat_mongoose = { conn: null, promise: null };
}

export async function connectDB() {
  if (!config.mongodbUri) {
    throw new Error("MONGODB_URI is not configured in environment variables.");
  }

  if (globalCache.__krishihaat_mongoose.conn && mongoose.connection.readyState === 1) {
    return globalCache.__krishihaat_mongoose.conn;
  }

  if (!globalCache.__krishihaat_mongoose.promise) {
    globalCache.__krishihaat_mongoose.promise = mongoose
      .connect(config.mongodbUri, {
        dbName: config.mongodbDb,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 15000,
      })
      .then((m) => m);
  }

  try {
    globalCache.__krishihaat_mongoose.conn = await globalCache.__krishihaat_mongoose.promise;
  } catch (err) {
    globalCache.__krishihaat_mongoose.promise = null;
    throw err;
  }

  return globalCache.__krishihaat_mongoose.conn;
}

export function getMongoClient() {
  if (!config.mongodbUri) {
    throw new Error("MONGODB_URI is not configured in environment variables.");
  }
  if (!globalCache.__krishihaat_mongo_client) {
    globalCache.__krishihaat_mongo_client = new MongoClient(config.mongodbUri, {
      maxPoolSize: 5,
    });
  }
  return globalCache.__krishihaat_mongo_client;
}

export function getBetterAuthDb() {
  return getMongoClient().db(config.mongodbDb);
}
