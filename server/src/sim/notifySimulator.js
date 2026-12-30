import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const VALID_MODES = ["ok", "error", "delay", "duplicate"];
const __filename = fileURLToPath(import.meta.url);

export function createNotifySimulator(initialConfig = {}) {
  const app = express();
  app.use(express.json());

  const state = {
    mode: initialConfig.mode || process.env.NOTIFY_SIM_MODE || "ok",
    delayMs: Number(initialConfig.delayMs ?? process.env.NOTIFY_SIM_DELAY_MS ?? 0),
    errorStatus: Number(initialConfig.errorStatus ?? 500),
    seenKeys: new Set(),
    notifications: [],
  };

  function validatePayload(body) {
    const details = [];
    if (!body?.event || typeof body.event !== "string") {
      details.push({ field: "event", message: "Câmpul event este obligatoriu." });
    }
    if (!Number.isInteger(body?.courseId) || body.courseId <= 0) {
      details.push({ field: "courseId", message: "courseId trebuie să fie întreg pozitiv." });
    }
    if (!Number.isInteger(body?.studentId) || body.studentId <= 0) {
      details.push({ field: "studentId", message: "studentId trebuie să fie întreg pozitiv." });
    }
    if (!Number.isInteger(body?.enrollmentId) || body.enrollmentId <= 0) {
      details.push({ field: "enrollmentId", message: "enrollmentId trebuie să fie întreg pozitiv." });
    }
    return details;
  }

  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      mode: state.mode,
      delayMs: state.delayMs,
      receivedCount: state.notifications.length,
    });
  });

  app.get("/notifications", (req, res) => {
    res.json({ items: state.notifications });
  });

  app.delete("/notifications", (req, res) => {
    state.seenKeys.clear();
    state.notifications = [];
    res.status(200).json({ ok: true });
  });

  app.post("/config", (req, res) => {
    const nextMode = req.body?.mode ?? state.mode;
    const nextDelayMs = req.body?.delayMs ?? state.delayMs;
    const nextErrorStatus = req.body?.errorStatus ?? state.errorStatus;

    const details = [];
    if (!VALID_MODES.includes(nextMode)) {
      details.push({
        field: "mode",
        message: `Mod invalid. Valori acceptate: ${VALID_MODES.join(", ")}.`,
      });
    }
    if (!Number.isFinite(Number(nextDelayMs)) || Number(nextDelayMs) < 0) {
      details.push({ field: "delayMs", message: "delayMs trebuie să fie >= 0." });
    }
    if (!Number.isInteger(Number(nextErrorStatus)) || Number(nextErrorStatus) < 400 || Number(nextErrorStatus) > 599) {
      details.push({ field: "errorStatus", message: "errorStatus trebuie să fie între 400 și 599." });
    }

    if (details.length > 0) {
      return res.status(400).json({
        error: {
          code: "INVALID_CONFIG",
          message: "Configurație invalidă pentru simulator.",
          details,
        },
      });
    }

    state.mode = nextMode;
    state.delayMs = Number(nextDelayMs);
    state.errorStatus = Number(nextErrorStatus);

    return res.json({
      mode: state.mode,
      delayMs: state.delayMs,
      errorStatus: state.errorStatus,
    });
  });

  app.post("/notify", async (req, res) => {
    const details = validatePayload(req.body);
    if (details.length > 0) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Payload de notificare invalid.",
          details,
        },
      });
    }

    const requestedMode = req.query.mode ? String(req.query.mode) : state.mode;
    if (!VALID_MODES.includes(requestedMode)) {
      return res.status(400).json({
        error: {
          code: "INVALID_MODE",
          message: `Mod invalid: ${requestedMode}.`,
          details: [],
        },
      });
    }

    if (requestedMode === "delay" && state.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, state.delayMs));
    }

    if (requestedMode === "error") {
      return res.status(state.errorStatus).json({
        error: {
          code: "SIMULATED_ERROR",
          message: "Eroare simulată la trimiterea notificării.",
          details: [],
        },
      });
    }

    const idempotencyKey = `${req.body.event}:${req.body.enrollmentId}`;
    const alreadySeen = state.seenKeys.has(idempotencyKey);

    if (requestedMode === "duplicate" || alreadySeen) {
      return res.status(200).json({
        status: "DUPLICATE_IGNORED",
        duplicate: true,
        idempotencyKey,
      });
    }

    state.seenKeys.add(idempotencyKey);
    const record = {
      idempotencyKey,
      event: req.body.event,
      courseId: req.body.courseId,
      studentId: req.body.studentId,
      enrollmentId: req.body.enrollmentId,
      promotedAt: req.body.promotedAt || new Date().toISOString(),
      receivedAt: new Date().toISOString(),
    };
    state.notifications.push(record);

    return res.status(200).json({
      status: "SENT",
      duplicate: false,
      notification: record,
    });
  });

  return app;
}

export function startNotifySimulator(port = process.env.NOTIFY_SIM_PORT || 4000) {
  const app = createNotifySimulator();
  return app.listen(port, () => {
    console.log(`Notify simulator running on http://localhost:${port}`);
  });
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  startNotifySimulator();
}