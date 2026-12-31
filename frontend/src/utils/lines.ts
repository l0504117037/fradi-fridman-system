import { LineItem, LineKind, Wig } from "../api/types";
import { round2 } from "./payments";

export const LINE_KINDS: { value: LineKind; label: string }[] = [
  { value: "Wig", label: "פאה" },
  { value: "Product", label: "מוצר" },
  { value: "hair", label: "שיער" },
  { value: "skin", label: "סקין" },
  { value: "other", label: "אחר" },
];

export const kindLabel = (kind: LineKind): string => LINE_KINDS.find((k) => k.value === kind)?.label ?? "";
export const isStocked = (kind: LineKind): boolean => kind === "Wig" || kind === "Product";

export const describeLine = (line: LineItem): string => {
  const name = line.kind === "Product" ? `${line.description}${line.noStock ? " (בלי מלאי)" : ""}` : `${kindLabel(line.kind)}: ${line.description}`;
  return line.quantity > 1 ? `${line.quantity} × ${name}` : name;
};

export const categoryLabel = (category: Wig["category"]): string => (category === "boutique" ? "בוטיק" : "סטנדרט");

export const wigTitle = (wig: Pick<Wig, "name" | "code" | "color" | "size">): string =>
  [wig.code ? `${wig.code} · ${wig.name}` : wig.name, wig.color, wig.size].filter(Boolean).join(" · ");

export const numberOrEmpty = (value: string): number | "" => (value === "" ? "" : Number(value));

export const linesSum = (lines: { quantity: number | ""; unitPrice: number | "" }[]): number =>
  round2(lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPrice || 0), 0));
