import "dotenv/config";
import express from "express";
import cors from "cors";
import authRouter from "./routes/auth.js";
import enrollmentsRouter from "./routes/enrollments.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandle.js";

import coursesRouter from "./routes/courses.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173",
  })
);
app.use(express.json());

app.use("/api/auth", authRouter);
app.use("/api", enrollmentsRouter);

app.use("/api", coursesRouter);

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});