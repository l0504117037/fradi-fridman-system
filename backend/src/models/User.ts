import mongoose, { Schema, Document } from "mongoose";

export interface IUser extends Document {
  username: string;
  passwordHash: string;
  email: string;
  role: "manager" | "employee";
  tokenVersion: number; // עולה בכל שינוי סיסמה, וכך מנתק את כל המכשירים
  resetCode: string | null;
  resetCodeExpiry: Date | null;
  resetAttempts: number; // ניסיונות להקליד את הקוד הנוכחי
}

const UserSchema: Schema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    passwordHash: { type: String, required: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, enum: ["manager", "employee"], default: "employee" },
    tokenVersion: { type: Number, default: 0 },
    resetCode: { type: String, default: null },
    resetCodeExpiry: { type: Date, default: null },
    resetAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const User = mongoose.model<IUser>("User", UserSchema);
export default User;
