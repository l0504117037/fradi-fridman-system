import { IPayment, PAYMENT_METHODS, PaymentMethod } from "../models/Payment";
import { addMonthsClamped, israelDateKey } from "./date";
import { round2 } from "./salary";

const MAX_INSTALLMENTS = 36;

// האם כבר נרשם תשלום על הקנייה / השירות. מה ששולם אסור למחוק
export const hasPayments = (record: { payments: { amount: number }[] }): boolean =>
  record.payments.some((p) => p.amount > 0);

export interface PaymentInput {
  method: PaymentMethod;
  amount: number;
  date?: string; // YYYY-MM-DD - מתי נכנס התשלום הראשון
  installments?: number; // אשראי / צ'קים
  rows?: { amount: number; date: string; chequeNumber?: string }[]; // פירוט צ'קים
}

export interface PaymentsBody {
  payments?: PaymentInput[];
  payment?: { amount: number; date?: string }; // הפורמט הישן, בלי אופן תשלום
}

export const parseAmount = (value: unknown): number => {
  const amount = round2(Number(value));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("יש להזין סכום תשלום גדול מאפס");
  return amount;
};

export const parseDateKey = (value: unknown): string => {
  const key = String(value).slice(0, 10);
  const date = new Date(`${key}T00:00:00Z`);
  const valid = /^20\d\d-\d\d-\d\d$/.test(key) && !isNaN(date.getTime()) && date.toISOString().startsWith(key);
  if (!valid) throw new Error("תאריך התשלום לא תקין");
  return key;
};

export const parseMethod = (value: unknown): PaymentMethod => {
  if (!PAYMENT_METHODS.includes(value as PaymentMethod)) throw new Error("יש לבחור אופן תשלום");
  return value as PaymentMethod;
};

const toDate = (key: string): Date => new Date(`${key}T00:00:00Z`);

// חלוקה באגורות, כך שהסכום תמיד מדויק. השארית נכנסת לתשלום הראשון
export const splitAmount = (total: number, count: number): number[] => {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (i === 0 ? cents - base * (count - 1) : base) / 100);
};

const expand = (input: PaymentInput): IPayment[] => {
  const method = parseMethod(input.method);
  const amount = parseAmount(input.amount);
  const canSplit = method === "credit" || method === "cheque";

  if (method === "cheque" && input.rows?.length) {
    const rows = input.rows;
    if (rows.length > MAX_INSTALLMENTS) throw new Error(`אפשר עד ${MAX_INSTALLMENTS} תשלומים`);
    const amounts = rows.map((r) => parseAmount(r.amount));
    if (round2(amounts.reduce((s, a) => s + a, 0)) !== amount) {
      throw new Error("סכום הצ'קים לא שווה לסכום התשלום");
    }
    return rows.map((r, i) => ({
      amount: amounts[i],
      date: toDate(parseDateKey(r.date)),
      method,
      chequeNumber: r.chequeNumber?.trim() || undefined,
      ...(rows.length > 1 && { installment: i + 1, installments: rows.length }),
    }));
  }

  const count = canSplit ? Number(input.installments ?? 1) : 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) {
    throw new Error(`מספר התשלומים צריך להיות בין 1 ל-${MAX_INSTALLMENTS}`);
  }
  const first = input.date ? parseDateKey(input.date) : israelDateKey();
  const amounts = splitAmount(amount, count);
  if (amounts.some((a) => a <= 0)) throw new Error("הסכום קטן מדי למספר התשלומים");
  return amounts.map((a, i) => ({
    amount: a,
    date: toDate(addMonthsClamped(first, i)),
    method,
    ...(count > 1 && { installment: i + 1, installments: count }),
  }));
};

export const activeSum = (payments: IPayment[]): number =>
  round2(payments.reduce((s, p) => s + (p.returned ? 0 : p.amount), 0));

// הופך את מה שנשלח מהטופס לשורות תשלום, וזורק שגיאה אם משהו לא תקין.
// יש לקרוא לפני שינוי מלאי, כדי ששגיאה לא תשאיר חצי פעולה
export const buildPayments = (
  body: PaymentsBody,
  total: number,
  legacyDate: Date = new Date(),
  existing: IPayment[] = []
): IPayment[] => {
  const added = body.payments?.length
    ? body.payments.flatMap(expand)
    : body.payment
      ? [{ amount: parseAmount(body.payment.amount), date: body.payment.date ? toDate(parseDateKey(body.payment.date)) : legacyDate }]
      : [];

  if (added.length && round2(activeSum(existing) + activeSum(added)) > round2(total)) {
    throw new Error("סכום התשלומים גבוה ממה שנשאר לשלם");
  }
  return added;
};

// תוספת תשלומים לקנייה קיימת. מקבל גם את הפורמט הישן { amount, date }
export const buildPaymentsToAdd = (
  body: PaymentsBody & { amount?: number; date?: string },
  total: number,
  existing: IPayment[]
): IPayment[] => {
  const added = buildPayments(
    body.payments ? body : { payment: { amount: Number(body.amount), date: body.date } },
    total,
    new Date(),
    existing
  );
  if (!added.length) throw new Error("יש להזין תשלום");
  return added;
};

export interface PaymentPatch {
  // מה שהוצג במסך: מוודא שמתקנים את השורה הנכונה
  expected: { amount: number; date: string };
  amount?: number;
  date?: string;
  method?: PaymentMethod;
  chequeNumber?: string;
  returned?: boolean;
}

// תיקון שורת תשלום קיימת, לפי המיקום שלה ברשימה (שורות נוספות רק בסוף, ולעולם לא נמחקות)
export const patchPayment = (payments: IPayment[], index: number, patch: PaymentPatch, total: number): void => {
  const payment = payments[index];
  const same =
    payment &&
    payment.amount === patch.expected?.amount &&
    payment.date.getTime() === new Date(patch.expected.date).getTime();
  if (!same) throw new Error("התשלום השתנה בינתיים, יש לרענן את הדף");

  const before = activeSum(payments);
  if (patch.amount !== undefined) payment.amount = parseAmount(patch.amount);
  if (patch.date !== undefined) payment.date = toDate(parseDateKey(patch.date));
  if (patch.method !== undefined) payment.method = parseMethod(patch.method);
  if (patch.chequeNumber !== undefined) payment.chequeNumber = patch.chequeNumber.trim() || undefined;
  if (patch.returned !== undefined) payment.returned = patch.returned === true;

  const after = activeSum(payments);
  if (after > before && after > round2(total)) throw new Error("סכום התשלומים גבוה מהמחיר");
};

export const paymentDay = (payment: { date: Date }): string => payment.date.toISOString().slice(0, 10);

export interface PaymentsSummary {
  received: number; // נכנס עד היום
  upcoming: number; // יש עליו תשלום עתידי
  unsettled: number; // עוד אין עליו תשלום
}

export const summarizePayments = (payments: IPayment[], total: number): PaymentsSummary => {
  const today = israelDateKey();
  const received = activeSum(payments.filter((p) => paymentDay(p) <= today));
  const upcoming = activeSum(payments.filter((p) => paymentDay(p) > today));
  return { received, upcoming, unsettled: round2(total - received - upcoming) };
};
