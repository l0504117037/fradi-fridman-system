const isBlank = (value: unknown): boolean => value === null || (typeof value === "string" && value.trim() === "");

// שדה שנשאר ריק נשמר כחסר, כדי ששתי רשומות בלי מייל לא ייחשבו כפולות
export const withoutBlanks = (body: Record<string, unknown>, fields: string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body ?? {}).filter(([key, value]) => !(fields.includes(key) && isBlank(value))));

// אותו דבר לעדכון: שדה שרוקן בטופס נמחק מהרשומה
export const updateWithBlanks = (body: Record<string, unknown>, fields: string[]): Record<string, unknown> => {
  const blanks = fields.filter((field) => body?.[field] !== undefined && isBlank(body[field]));
  const data = withoutBlanks(body, fields);
  return blanks.length ? { ...data, $unset: Object.fromEntries(blanks.map((field) => [field, 1])) } : data;
};
