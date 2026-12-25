import rateLimiter from "@convex-dev/rate-limiter/convex.config";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const text = v.optional(v.string());
const app = defineApp({
  httpPrefix: "/api",
  env: {
    AI_URL: text,
    AI_KEY: text,
    AI_MODEL: text,
    AI_JUDGE_MODEL: text,
    AI_EMBEDDER: text,
    FIRECRAWL_API_KEY: text,
    ASSEMBLYAI_API_KEY: text,
  },
});
app.use(rateLimiter);
app.use(staticHosting, { httpPrefix: "/" });

export default app;
