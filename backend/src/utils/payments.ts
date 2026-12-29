// האם כבר נרשם תשלום על הקנייה / השירות. מה ששולם אסור למחוק
export const hasPayments = (record: { payments: { amount: number }[] }): boolean =>
  record.payments.some((p) => p.amount > 0);
