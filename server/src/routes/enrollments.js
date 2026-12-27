import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandle.js";
import {
  enrollStudent,
  cancelEnrollment,
  getStudentEnrollments,
} from "../services/enrollmentService.js";

const router = Router();

function parseCourseId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, "INVALID_COURSE_ID", "ID-ul cursului este invalid.");
  }
  return id;
}

// POST /api/courses/:id/enroll
router.post(
  "/courses/:id/enroll",
  requireAuth,
  requireRole("STUDENT"),
  async (req, res, next) => {
    try {
      const courseId = parseCourseId(req.params.id);
      const enrollment = await enrollStudent(req.user.id, courseId);
      return res.status(201).json({ enrollment });
    } catch (err) {
      return next(err);
    }
  }
);

// DELETE /api/courses/:id/enroll
router.delete(
  "/courses/:id/enroll",
  requireAuth,
  requireRole("STUDENT"),
  async (req, res, next) => {
    try {
      const courseId = parseCourseId(req.params.id);
      const result = await cancelEnrollment(req.user.id, courseId);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }
);

// GET /api/me/enrollments
router.get(
  "/me/enrollments",
  requireAuth,
  requireRole("STUDENT"),
  async (req, res, next) => {
    try {
      const items = await getStudentEnrollments(req.user.id);
      return res.status(200).json({ items });
    } catch (err) {
      return next(err);
    }
  }
);

export default router;