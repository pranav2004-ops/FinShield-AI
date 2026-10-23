import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn("⚠️ Warning: DATABASE_URL not set in backend/.env. Neon queries will run in stub mode.");
}

export const sql = connectionString ? neon(connectionString) : null;

