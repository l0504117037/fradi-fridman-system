import mongoose, { Schema, Document, Types } from "mongoose";

export type WorkType = "studio" | "handwork";

export interface IAttendance extends Document {
  employee: Types.ObjectId;
  date: string; // YYYY-MM-DD לפי שעון ישראל
  source: "clock" | "manual";
  workType: WorkType;
  clockIn: Date | null;
  clockOut: Date | null;
  hours: number;
  isOpen: boolean;
  note: string;
}

const AttendanceSchema: Schema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    source: { type: String, enum: ["clock", "manual"], required: true },
    workType: { type: String, enum: ["studio", "handwork"], default: "studio" },
    clockIn: { type: Date, default: null },
    clockOut: { type: Date, default: null },
    hours: { type: Number, default: 0, min: 0 },
    isOpen: { type: Boolean, default: false },
    note: { type: String, default: "", trim: true },
  },
  { timestamps: true }
);

AttendanceSchema.index({ date: 1 });
// מונע שתי כניסות פתוחות לאותה עובדת באותו יום
AttendanceSchema.index(
  { employee: 1, date: 1 },
  { unique: true, partialFilterExpression: { isOpen: true } }
);

const Attendance = mongoose.model<IAttendance>("Attendance", AttendanceSchema);
export default Attendance;
