import mongoose, { Schema, Document, Types } from "mongoose";

// שעות עבודות יד שעובדת רשמה לעצמה, ומחכות לאישור המנהלת.
// נשמרות בנפרד מהנוכחות, ולכן לא נכנסות לשכר או לאקסל לפני האישור
export interface IHoursRequest extends Document<Types.ObjectId> {
  employee: Types.ObjectId;
  date: string; // YYYY-MM-DD
  hours: number;
  note: string;
}

const HoursRequestSchema: Schema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    hours: { type: Number, required: true, min: 0 },
    note: { type: String, default: "", trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

// בקשה אחת ליום, כדי ששליחה כפולה לא תירשם פעמיים
HoursRequestSchema.index({ employee: 1, date: 1 }, { unique: true });

const HoursRequest = mongoose.model<IHoursRequest>("HoursRequest", HoursRequestSchema);
export default HoursRequest;
