import { config } from "dotenv";

// Load local env before any db/auth module initializes
config({ path: ".env.local", quiet: true });

const testUrl =
  process.env.DATABASE_URL_TEST ??
  "postgresql://fisio:fisio_dev_password@localhost:5432/fisio_test";

process.env.DATABASE_URL = testUrl;
process.env.BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ??
  "test-secret-fisio-app-must-be-at-least-32-characters-long";
process.env.BETTER_AUTH_URL =
  process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
