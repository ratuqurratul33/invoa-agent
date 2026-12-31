import { build, loadEnv } from "vite";
import { checkDeployment } from "./deployment.mjs";

const env = loadEnv("production", process.cwd(), "VITE_");
const mode = checkDeployment({ ...env, VERCEL_ENV: process.env.VERCEL_ENV });
console.log("INVOA frontend build target", mode);
await build();
