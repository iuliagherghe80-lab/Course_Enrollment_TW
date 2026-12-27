import { DataTypes } from "sequelize";
import { sequelize } from "../db/index.js";

export const Enrollment = sequelize.define(
  "Enrollment",
  {
    studentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        isIn: [["ENROLLED", "WAITLISTED", "CANCELLED", "EXPIRED"]],
      },
    },
    waitlistPosition: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    tableName: "enrollments",
  }
);