export type Extras = {
  base: number;
  modifier: string;
  amount: number;
  discount: number | null;
  rate: number | null;
};
export function amounts(e: Extras) {
  const gross = e.base + e.amount;
  const discount = Math.round((gross * Math.round((e.discount ?? 0) * 100)) / 10000);
  const net = gross - discount;
  const tax = Math.round((net * Math.round((e.rate ?? 0) * 100)) / 10000);
  return { discount, net, tax, total: net + tax };
}
export function validExtras(e: Extras) {
  return (
    Number.isSafeInteger(e.amount) &&
    e.amount >= 0 &&
    e.modifier.length <= 60 &&
    (!e.amount || !!e.modifier.trim()) &&
    [e.rate, e.discount].every(
      (v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 100 && Number(v.toFixed(2)) === v),
    ) &&
    e.discount !== 100
  );
}
