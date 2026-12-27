import {DataTypes} from "sequelize";
import { sequelize } from "../db/index.js";

export const Course=sequelize.define(
    "Course",
    {
        code: {type:DataTypes.STRING, allowNull:false},
        title: {type:DataTypes.STRING, allowNull:false},
        department: {type:DataTypes.STRING, allowNull:false},
        credits: {type:DataTypes.INTEGER, allowNull:false},
        capacity: {type:DataTypes.INTEGER, allowNull:false},
        enrolledCount: {type:DataTypes.INTEGER, allowNull:false, defaultValue:0},
        semester: {type:DataTypes.INTEGER, allowNull:false},
        year: {type:DataTypes.INTEGER, allowNull:false},
        enrollStart: {type:DataTypes.DATE, allowNull:false},
        enrollEnd: {type:DataTypes.DATE, allowNull:false}
    },
    {tableName: "courses"}
);