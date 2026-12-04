export type BudgetPace = {
  fraction: number;
  over: boolean;
  dailyAverage: string | null;
  dailyTarget: string | null;
  daysLeft: number | null;
};

const DAY = 86_400_000;

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / DAY;
}

/** How a trip is tracking against its budget: share used, spend per day so far, and the per-day target. */
export function budgetPace(
  spent: number,
  budget: number,
  start: string | null,
  end: string | null,
  todayIso: string,
): BudgetPace {
  const fraction = budget > 0 ? Math.min(spent / budget, 1) : 0;
  let dailyAverage: string | null = null;
  let dailyTarget: string | null = null;
  let daysLeft: number | null = null;
  if (start && end && budget > 0) {
    const first = dayNumber(start);
    const last = dayNumber(end);
    const now = dayNumber(todayIso);
    const total = Math.max(last - first + 1, 1);
    const elapsed = Math.min(Math.max(now - first + 1, 1), total);
    dailyAverage = (spent / elapsed).toFixed(2);
    dailyTarget = (budget / total).toFixed(2);
    daysLeft = Math.max(last - now, 0);
  }
  return { fraction, over: budget > 0 && spent > budget, dailyAverage, dailyTarget, daysLeft };
}
