import Wig, { IWig } from "../models/Wig";
import { round2 } from "./salary";

const MAX_AT_ONCE = 50;

export interface WigSpec {
  code?: string;
  name: string;
  color?: string;
  size?: string;
  price: number;
  cost?: number;
  warrantyTime: number;
  supplier?: unknown;
  category?: "boutique" | "standard";
}

const text = (value: unknown): string | undefined => String(value ?? "").trim() || undefined;

const parsePrice = (value: unknown, label: string): number => {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isFinite(n) || n < 0) {
    throw new Error(`יש להזין ${label}`);
  }
  return round2(n);
};

// קוד זמני לפאות שלא קיבלו קוד: P-1, P-2...
export const temporaryCodes = async (): Promise<() => string> => {
  const used = await Wig.find({ code: /^P-\d+$/ }).select("code");
  let last = Math.max(0, ...used.map((w) => Number(w.code!.slice(2))));
  return () => `P-${++last}`;
};

export const assertCodeFree = async (code: string, exceptId?: unknown): Promise<void> => {
  if (await Wig.exists({ code, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })) {
    throw new Error(`הקוד ${code} כבר קיים אצל פאה אחרת`);
  }
};

// מכין פאה נפרדת לכל יחידה, בלי לשמור. taken = קודים שכבר ניתנו באותה פעולה
export const prepareWigs = async (
  spec: WigSpec, count: number, nextCode: () => string, taken: Set<string>
): Promise<IWig[]> => {
  if (!Number.isInteger(count) || count < 1 || count > MAX_AT_ONCE) {
    throw new Error(`אפשר להוסיף בין פאה אחת ל-${MAX_AT_ONCE} פאות בבת אחת`);
  }
  const name = text(spec.name);
  if (!name) throw new Error("יש להזין שם / דגם לפאה");
  const base = text(spec.code);
  const wigs: IWig[] = [];
  for (let i = 1; i <= count; i++) {
    const code = !base ? nextCode() : count === 1 ? base : `${base}-${i}`;
    if (taken.has(code)) throw new Error(`הקוד ${code} מופיע פעמיים`);
    await assertCodeFree(code);
    taken.add(code);
    wigs.push(new Wig({
      code, name,
      color: text(spec.color),
      size: text(spec.size),
      price: parsePrice(spec.price, "מחיר מכירה לפאה"),
      cost: spec.cost === undefined ? undefined : parsePrice(spec.cost, "מחיר קנייה לפאה"),
      warrantyTime: parsePrice(spec.warrantyTime ?? 0, "אחריות בחודשים"),
      supplier: spec.supplier || undefined,
      category: spec.category ?? "standard",
      quantity: 1,
    }));
  }
  return wigs;
};

export const wigLabel = (wig: { name: string; code?: string }): string => (wig.code ? `${wig.name} (${wig.code})` : wig.name);
