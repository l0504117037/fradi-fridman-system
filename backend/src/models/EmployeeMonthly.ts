import mongoose, { Schema, Document } from "mongoose";
import { IEmployee } from "./Employee";
import { IPayment, PaymentSchema } from "./Payment";

export interface IEmployeeMonthly extends Document {
  employee: IEmployee["_id"];
  date: Date;
  hoursWorked: number; // סה"כ שעות
  studioHours?: number; // חסר ברשומות ישנות - אז הכל סטודיו
  handworkHours?: number;
  salaryDue: number;
  salaryPaid: number; // סך כל מה ששולם, כולל סכומים ישנים בלי פירוט
  payments: IPayment[];
  fromClock?: boolean; // השעות נלקחות משעון הנוכחות
}

const EmployeeMonthlySchema: Schema = new Schema(
  {
    employee: {
      type: Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    date: { type: Date, required: true },
    hoursWorked: { type: Number, required: true },
    studioHours: { type: Number, min: 0 },
    handworkHours: { type: Number, min: 0 },
    salaryDue: { type: Number, required: true },
    salaryPaid: { type: Number, required: true },
    payments: [PaymentSchema],
    fromClock: { type: Boolean },
  },
  { timestamps: true }
);

// למנוע כפילות של אותו חודש לאותה עובדת
EmployeeMonthlySchema.index(
  { employee: 1, date: 1 },
  { unique: true }
);
const EmployeeMonthly = mongoose.model<IEmployeeMonthly>(
  "EmployeeMonthly",
  EmployeeMonthlySchema
);

export default EmployeeMonthly;
