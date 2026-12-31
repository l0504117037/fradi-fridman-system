import mongoose, { Schema, Document, Types } from "mongoose";

// שיער שנלקח מספק בקומיסיון. אין עליו חוב עד שמחזירים את מה שנשאר ומחשבים כמה השתמשו
export interface ISupplierConsignment extends Document {
  supplier: Types.ObjectId;
  description: string;
  grams: number;
  price: number;
  per: number; // המחיר הוא לכמה גרם: 1, 100 או 1000
  takenAt: Date;
  status: "out" | "closed";
  returnedGrams?: number;
  closedAt?: Date;
  purchase?: Types.ObjectId; // הקנייה שנוצרה ממה שהשתמשו. חסר כשהכול הוחזר
}

const SupplierConsignmentSchema: Schema = new Schema(
  {
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    description: { type: String, required: true, trim: true },
    grams: { type: Number, required: true, min: 0.01 },
    price: { type: Number, required: true, min: 0.01 },
    per: { type: Number, enum: [1, 100, 1000], required: true },
    takenAt: { type: Date, required: true },
    status: { type: String, enum: ["out", "closed"], default: "out" },
    returnedGrams: { type: Number, min: 0 },
    closedAt: { type: Date },
    purchase: { type: Schema.Types.ObjectId },
  },
  { timestamps: true }
);

const SupplierConsignment = mongoose.model<ISupplierConsignment>("SupplierConsignment", SupplierConsignmentSchema);
export default SupplierConsignment;
