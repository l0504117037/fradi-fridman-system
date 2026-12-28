export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

interface Rates {
  hourlyRate: number; // שכר לשעה - סטודיו
  handworkRate?: number; // שכר לשעה - עבודות יד
}

export const calcSalary = (rates: Rates, studioHours: number, handworkHours: number): number =>
  round2(studioHours * rates.hourlyRate + handworkHours * (rates.handworkRate ?? 0));

// פיצול השעות של רשומה חודשית. ברשומות ישנות אין פיצול, וכל השעות נחשבות סטודיו
export const splitHours = (rec: {
  hoursWorked: number;
  studioHours?: number;
  handworkHours?: number;
}): { studioHours: number; handworkHours: number } => {
  const handworkHours = rec.handworkHours ?? 0;
  return { studioHours: rec.studioHours ?? rec.hoursWorked - handworkHours, handworkHours };
};
