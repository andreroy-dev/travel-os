/** Trip-scoped modules: opened from a travel space (`?space=<id>`) a screen is locked to that trip and shows no trip picker. */

export function lockedSpace(param?: string | string[] | null): string | null {
  const value = Array.isArray(param) ? param[0] : param;
  return value && value.trim() ? value : null;
}

/** The trip a screen should show: the locked one, else the chosen one if still open, else the first open trip. */
export function pickSpace(locked: string | null, chosen: string | null, openIds: string[]): string | null {
  if (locked) return locked;
  return chosen && openIds.includes(chosen) ? chosen : openIds[0] ?? null;
}

export type Suggestion = { label: string; kind: string; trips: number; from_trip: string };

/** Hides a suggestion once its label is on the list (case-insensitive), so Add can't create a duplicate. */
export function withoutListed(suggestions: Suggestion[], labels: string[]): Suggestion[] {
  const have = new Set(labels.map((label) => label.trim().toLowerCase()));
  return suggestions.filter((suggestion) => !have.has(suggestion.label.trim().toLowerCase()));
}
