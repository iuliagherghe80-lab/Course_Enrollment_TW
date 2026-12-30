import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import { connectDatabase } from "./db/index.js";
import { createSchema } from "./db/schema.js";
import authRouter from "./routes/auth.js";
import enrollmentsRouter from "./routes/enrollments.js";
import coursesRouter from "./routes/courses.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandle.js";
import adminReportsRouter from "./routes/adminReports.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";

  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api", enrollmentsRouter);
  app.use("/api", coursesRouter);
  app.use("/api/admin", adminReportsRouter);
  app.use("/api", notFoundHandler);

  if (process.env.NODE_ENV === "production") {
    const clientDist = path.resolve(__dirname, "../../client/dist");
    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
      app.use((req, res, next) => {
        if (req.method === "GET" && !req.path.startsWith("/api/")) {
          return res.sendFile(path.join(clientDist, "index.html"));
        }
        return next();
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export async function startServer(port = process.env.PORT || 3000) {
  await connectDatabase();
  await createSchema();

  const app = createApp();
  return app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  startServer().catch((err) => {
    console.error("Nu s-a putut porni serverul:", err.message);
    process.exit(1);
  });
}