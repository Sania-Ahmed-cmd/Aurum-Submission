import dotenv from "dotenv";
import { defineConfig, env } from "prisma/config";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { seed: "node --experimental-strip-types prisma/seed.ts" },
  datasource: { url: env("DATABASE_URL") },
});
