export function harvestWeights(totalInput: string, usableInput: string) {
  const totalText = totalInput.trim().replace(',', '.');
  const usableText = usableInput.trim().replace(',', '.');
  const decimal = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (!decimal.test(totalText) || !decimal.test(usableText)) return null;

  const totalWeightKg = Number(totalText);
  const usableWeightKg = Number(usableText);
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0 || usableWeightKg > totalWeightKg) return null;

  const precision = Math.max(totalText.split('.')[1]?.length ?? 0, usableText.split('.')[1]?.length ?? 0);
  const rejectedWeightKg = Number((totalWeightKg - usableWeightKg).toFixed(Math.min(precision, 100)));
  return { totalWeightKg, usableWeightKg, rejectedWeightKg };
}
