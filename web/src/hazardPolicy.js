export const PRIORITY_LEVELS = ['NONE', 'LOW', 'MEDIUM', 'HIGH'];

// A detection becomes a priority only when the user assigns its class a level.
// The model's label and confidence alone are not evidence that the object is hazardous.
export function priorityFor(label, rules) {
  const value = rules[label];
  return PRIORITY_LEVELS.includes(value) ? value : 'NONE';
}

export function priorityRank(priority) {
  return { HIGH: 3, MEDIUM: 2, LOW: 1, NONE: 0 }[priority] ?? 0;
}
