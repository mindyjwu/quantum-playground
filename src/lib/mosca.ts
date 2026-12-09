/**
 * Mosca's inequality: if x + y > z you have a problem.
 *   x = how many years the data must stay secret (its shelf life)
 *   y = how many years it takes to migrate to quantum-safe cryptography
 *   z = how many years until a cryptographically relevant quantum computer (CRQC) exists
 * Data encrypted today and recorded by an adversary ("harvest now, decrypt later") is exposed for the x + y − z years
 * after a CRQC arrives.
 */
export type MoscaInput = { shelfLife: number; migration: number; yearsToCrqc: number };

export type MoscaResult = {
  atRisk: boolean;
  /** Years of exposure: how long data stays readable after a CRQC appears (0 when safe). */
  exposureYears: number;
  /** Years of slack before x + y reaches z (0 when already at risk). */
  slackYears: number;
  /** The last calendar year to finish migrating so data encrypted until then stays safe for its shelf life. */
  finishMigrationBy: number;
  /** The last calendar year to start migrating, given the migration time. */
  startBy: number;
};

export function mosca({ shelfLife: x, migration: y, yearsToCrqc: z }: MoscaInput, thisYear: number): MoscaResult {
  const gap = x + y - z;
  return {
    atRisk: gap > 0,
    exposureYears: Math.max(0, gap),
    slackYears: Math.max(0, -gap),
    finishMigrationBy: thisYear + z - x,
    startBy: thisYear + z - x - y,
  };
}
