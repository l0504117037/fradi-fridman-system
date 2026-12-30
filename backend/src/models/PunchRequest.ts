import mongoose, { Schema, Document, Types } from "mongoose";

// תיקון החתמה שעובדת ביקשה, ומחכה לאישור המנהלת. לא משפיע על השעות לפני האישור
export interface IPunchRequest extends Document<Types.ObjectId> {
  employee: Types.ObjectId;
  date: string; // YYYY-MM-DD
  clockIn: Date;
  clockOut: Date;
  attendance?: Types.ObjectId; // הכניסה הפתוחה שחסרה לה יציאה. ריק = יום שלא הוחתם
  note: string;
}

const PunchRequestSchema: Schema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    clockIn: { type: Date, required: true },
    clockOut: { type: Date, required: true },
    attendance: { type: Schema.Types.ObjectId, ref: "Attendance" },
    note: { type: String, default: "", trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

// בקשה אחת ליום, כדי ששליחה כפולה לא תירשם פעמיים
PunchRequestSchema.index({ employee: 1, date: 1 }, { unique: true });

const PunchRequest = mongoose.model<IPunchRequest>("PunchRequest", PunchRequestSchema);
export default PunchRequest;
