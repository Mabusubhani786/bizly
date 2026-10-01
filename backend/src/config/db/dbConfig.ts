import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();

/**
 * The parent database name. Client databases are named after it, so a cluster
 * keeps every tenant visibly grouped. Read from the URI when one is supplied,
 * since `MONGODB_URI` carries the db name and `DB_NAME` is then redundant.
 */
export const parentDbName = (() => {
  const fromUri = process.env.MONGODB_URI?.match(/mongodb\+srv:\/\/[^/]+\/([^?]+)/)?.[1];
  return fromUri || process.env.DB_NAME || "bizly";
})();

/** Every client database is `<parent>_client_<customer_code>`. */
export const clientDbPrefix = `${parentDbName}_client_`;

const buildMongoUri = () => {
  const envUri = process.env.MONGODB_URI;
  if (envUri) {
    return envUri;
  }

  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const host = process.env.DB_HOST;
  const dbName = process.env.DB_NAME;
  const options = process.env.DB_OPTIONS;

  if (!user || !password || !host || !dbName) {
    throw new Error(
      "Missing one or more required DB env vars: DB_USER, DB_PASSWORD, DB_HOST, DB_NAME"
    );
  }

  const encodedUser = encodeURIComponent(user);
  const encodedPassword = encodeURIComponent(password);
  const query = options ? `?${options}` : "";

  return `mongodb+srv://${encodedUser}:${encodedPassword}@${host}/${dbName}${query}`;
};

const connectDB = async () => {
  const uri = buildMongoUri();

  try {
    await mongoose.connect(uri);
    console.log("MongoDB connected");
  } catch (error) {
    console.error("MongoDB connection error:", error);
    throw error;
  }
};

export default connectDB;
