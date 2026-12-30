import mongoose, { Schema, Document } from "mongoose";

export interface IEmployee extends Document {
  firstName: string;
  lastName: string;
  phone?: string;
  email?: string;
  hourlyRate: number; // שכר לשעה - סטודיו
  handworkRate: number; // שכר לשעה - עבודות יד
  clockCode?: string; // קוד אישי לשעון הנוכחות
}

const EmployeeSchema: Schema = new Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    phone: { type: String },
    email: { type: String },
    hourlyRate: { type: Number, required: true },
    handworkRate: { type: Number, default: 0, min: 0 },
    clockCode: { type: String, match: /^\d{4}$/ },
  },
  { timestamps: true }
);

// מייל ייחודי, רק לעובדות שיש להן מייל
EmployeeSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });

// קוד ייחודי, רק לעובדות שיש להן קוד
EmployeeSchema.index(
  { clockCode: 1 },
  { unique: true, partialFilterExpression: { clockCode: { $type: "string" } } }
);

const Employee = mongoose.model<IEmployee>("Employee", EmployeeSchema);
export default Employee;
