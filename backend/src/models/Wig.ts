import mongoose, { Schema, Document, Types } from "mongoose";

export interface IWig extends Document {
  code?: string; // קוד/מק"ט שאת קובעת בעצמך, בנוסף ל-id האוטומטי
  name: string;
  color?: string;
  size?: string;
  price: number;
  cost?: number; // כמה עלתה לי
  quantity: number; // כל רשומה היא פאה אחת: 1 = נמצאת אצלי, 0 = אצל פאנית / נמכרה / הוחזרה
  returnedToSupplier?: boolean;
  warrantyTime: number; // חודשים
  supplier?: Types.ObjectId;
  category: "boutique" | "standard";
}

const WigSchema: Schema = new Schema(
  {
    code: { type: String },
    name: { type: String, required: true },
    color: { type: String },
    size: { type: String },
    price: { type: Number, required: true },
    cost: { type: Number, min: 0 },
    quantity: { type: Number, required: true },
    returnedToSupplier: { type: Boolean },
    warrantyTime: { type: Number, required: true },
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier" },
    category: { type: String, enum: ["boutique", "standard"], required: true, default: "standard" },
  },
  { timestamps: true }
);

const Wig = mongoose.model<IWig>("Wig", WigSchema);
export default Wig;
