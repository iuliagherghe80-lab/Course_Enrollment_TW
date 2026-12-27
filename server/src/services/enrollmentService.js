import { Op, QueryTypes, Transaction } from "sequelize";
import { sequelize } from "../db/index.js";
import { Course } from "../models/Course.js";
import { Enrollment } from "../models/Enrollment.js";
import { AppError } from "../middleware/errorHandle.js";

const ACTIVE_STATUSES = ["ENROLLED", "WAITLISTED"];

const ALLOWED_TRANSITIONS = {
  ENROLLED: ["CANCELLED"],
  WAITLISTED: ["ENROLLED", "CANCELLED", "EXPIRED"],
  CANCELLED: [],
  EXPIRED: [],
};

let writeQueue = Promise.resolve();

function enqueueWrite(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

export function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function isWithinEnrollmentWindow(course, now = new Date()) {
  const start = new Date(course.enrollStart);
  const end = new Date(course.enrollEnd);
  return now >= start && now <= end;
}

async function notifyPromotion(payload) {
  const notifyUrl = process.env.NOTIFY_URL;
  if (!notifyUrl) return;

  const timeoutMs = Number(process.env.NOTIFY_TIMEOUT_MS) || 2000;
  try {
    const res = await fetch(notifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn(`[notify] Status neasteptat la promovare: ${res.status}`);
    }
  } catch (err) {
    console.warn(`[notify] Nu s-a putut trimite notificarea de promovare: ${err.message}`);
  }
}

export async function enrollStudent(studentId, courseId, now = new Date()) {
  return enqueueWrite(async () => {
    const transaction = await sequelize.transaction({
      type: Transaction.TYPES.IMMEDIATE,
    });

    try {
      const course = await Course.findByPk(courseId, { transaction });
      if (!course) {
        throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost găsit.");
      }

      if (!isWithinEnrollmentWindow(course, now)) {
        throw new AppError(
          409,
          "WINDOW_CLOSED",
          "Perioada de înscriere pentru acest curs nu este deschisă."
        );
      }

      // Verificăm rapid dacă există deja o înscriere activă
      const existingActive = await Enrollment.findOne({
        where: {
          studentId,
          courseId,
          status: { [Op.in]: ACTIVE_STATUSES },
        },
        transaction,
      });
      if (existingActive) {
        throw new AppError(
          409,
          "ALREADY_ENROLLED",
          "Ești deja înscris sau pe lista de așteptare la acest curs."
        );
      }

      // UPDATE atomic: alocă locul DOAR dacă enrolled_count < capacity
      const [, metadata] = await sequelize.query(
        `UPDATE courses
         SET enrolled_count = enrolled_count + 1,
             updated_at = :updatedAt
         WHERE id = :courseId
           AND enrolled_count < capacity`,
        {
          replacements: {
            courseId,
            updatedAt: now.toISOString(),
          },
          type: QueryTypes.UPDATE,
          transaction,
        }
      );

      const seatAllocated = Number(metadata) > 0;
      let status = "ENROLLED";
      let waitlistPosition = null;

      if (!seatAllocated) {
        status = "WAITLISTED";
        const maxPos = await Enrollment.max("waitlistPosition", {
          where: { courseId, status: "WAITLISTED" },
          transaction,
        });
        waitlistPosition = (Number(maxPos) || 0) + 1;
      }

      const enrollment = await Enrollment.create(
        {
          studentId,
          courseId,
          status,
          waitlistPosition,
        },
        { transaction }
      );

      await transaction.commit();
      return enrollment;
    } catch (err) {
      if (!transaction.finished) {
        await transaction.rollback();
      }
      if (err?.name === "SequelizeUniqueConstraintError") {
        throw new AppError(
          409,
          "ALREADY_ENROLLED",
          "Ești deja înscris sau pe lista de așteptare la acest curs."
        );
      }
      throw err;
    }
  });
}

export async function cancelEnrollment(studentId, courseId, now = new Date()) {
  const { enrollment, promotionEvent } = await enqueueWrite(async () => {
    const transaction = await sequelize.transaction({
      type: Transaction.TYPES.IMMEDIATE,
    });
    let promotion = null;
    let removedWaitlistPosition = null;

    try {
      const activeEnrollment = await Enrollment.findOne({
        where: {
          studentId,
          courseId,
          status: { [Op.in]: ACTIVE_STATUSES },
        },
        transaction,
      });

      if (!activeEnrollment) {
        throw new AppError(
          404,
          "ENROLLMENT_NOT_FOUND",
          "Nu există o înscriere activă pentru acest curs."
        );
      }

      if (!canTransition(activeEnrollment.status, "CANCELLED")) {
        throw new AppError(
          409,
          "INVALID_TRANSITION",
          `Tranziția din ${activeEnrollment.status} în CANCELLED nu este permisă.`
        );
      }

      const previousStatus = activeEnrollment.status;
      if (previousStatus === "WAITLISTED") {
        removedWaitlistPosition = activeEnrollment.waitlistPosition;
      }

      await activeEnrollment.update(
        { status: "CANCELLED", waitlistPosition: null },
        { transaction }
      );

      if (previousStatus === "ENROLLED") {
        const nextWaitlisted = await Enrollment.findOne({
          where: { courseId, status: "WAITLISTED" },
          order: [
            ["waitlistPosition", "ASC"],
            ["createdAt", "ASC"],
          ],
          transaction,
        });

        if (nextWaitlisted) {
          if (!canTransition(nextWaitlisted.status, "ENROLLED")) {
            throw new AppError(
              409,
              "INVALID_TRANSITION",
              "Nu s-a putut promova studentul de pe lista de așteptare."
            );
          }

          const promotedFromPosition = nextWaitlisted.waitlistPosition;

          await nextWaitlisted.update(
            { status: "ENROLLED", waitlistPosition: null },
            { transaction }
          );

          removedWaitlistPosition = promotedFromPosition;

          promotion = {
            event: "WAITLIST_PROMOTED",
            courseId,
            studentId: nextWaitlisted.studentId,
            enrollmentId: nextWaitlisted.id,
            promotedAt: now.toISOString(),
          };
        } else {
          await sequelize.query(
            `UPDATE courses
             SET enrolled_count = enrolled_count - 1,
                 updated_at = :updatedAt
             WHERE id = :courseId
               AND enrolled_count > 0`,
            {
              replacements: {
                courseId,
                updatedAt: now.toISOString(),
              },
              type: QueryTypes.UPDATE,
              transaction,
            }
          );
        }
      }

      if (removedWaitlistPosition !== null) {
        await sequelize.query(
          `UPDATE enrollments
           SET waitlist_position = waitlist_position - 1,
               updated_at = :updatedAt
           WHERE course_id = :courseId
             AND status = 'WAITLISTED'
             AND waitlist_position > :removedPos`,
          {
            replacements: {
              courseId,
              removedPos: removedWaitlistPosition,
              updatedAt: now.toISOString(),
            },
            type: QueryTypes.UPDATE,
            transaction,
          }
        );
      }

      await transaction.commit();
      return { enrollment: activeEnrollment, promotionEvent: promotion };
    } catch (err) {
      if (!transaction.finished) {
        await transaction.rollback();
      }
      throw err;
    }
  });

  // Notificarea se trimite DUPĂ commit și în afara cozii de scriere
  if (promotionEvent) {
    await notifyPromotion(promotionEvent);
  }

  return {
    enrollment,
    promotedStudentId: promotionEvent ? promotionEvent.studentId : null,
  };
}

export async function getStudentEnrollments(studentId) {
  const enrollments = await Enrollment.findAll({
    where: { studentId },
    order: [["createdAt", "DESC"]],
  });

  if (enrollments.length === 0) return [];

  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
  const courses = await Course.findAll({
    where: { id: { [Op.in]: courseIds } },
  });
  const coursesById = new Map(courses.map((c) => [c.id, c]));

  return enrollments.map((e) => {
    const course = coursesById.get(e.courseId);
    return {
      id: e.id,
      studentId: e.studentId,
      courseId: e.courseId,
      status: e.status,
      waitlistPosition: e.waitlistPosition,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      course: course
        ? {
            id: course.id,
            code: course.code,
            title: course.title,
            department: course.department,
            credits: course.credits,
            capacity: course.capacity,
            enrolledCount: course.enrolledCount,
            semester: course.semester,
            year: course.year,
            enrollStart: course.enrollStart,
            enrollEnd: course.enrollEnd,
          }
        : null,
    };
  });
}

export async function expireWaitlistForCourse(courseId, now = new Date()) {
  return enqueueWrite(async () => {
    const transaction = await sequelize.transaction({
      type: Transaction.TYPES.IMMEDIATE,
    });
    try {
      const course = await Course.findByPk(courseId, { transaction });
      if (!course) {
        throw new AppError(404, "COURSE_NOT_FOUND", "Cursul nu a fost găsit.");
      }

      if (now <= new Date(course.enrollEnd)) {
        throw new AppError(
          409,
          "WINDOW_STILL_OPEN",
          "Fereastra de înscriere nu s-a închis încă."
        );
      }

      const [updatedCount] = await Enrollment.update(
        { status: "EXPIRED", waitlistPosition: null },
        { where: { courseId, status: "WAITLISTED" }, transaction }
      );

      await transaction.commit();
      return { expiredCount: updatedCount };
    } catch (err) {
      if (!transaction.finished) {
        await transaction.rollback();
      }
      throw err;
    }
  });
}