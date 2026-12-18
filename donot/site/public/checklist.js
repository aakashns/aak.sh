// Encode local calendar dates as whole days, independent of DST and offset changes.
const dayMs = 86400000;

export function localDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;
}

export function dateFor(day) {
  return new Date(day * dayMs);
}

export function actionFrom(text) {
  return text.trim().replace(/^do not(?:\s+|$)/i, "");
}

export function active(item, day) {
  return item.start <= day && (item.end == null || day < item.end);
}

export function toggle(item, day, outcome) {
  if (!active(item, day)) return;
  if (item.outcomes[day] === outcome) delete item.outcomes[day];
  else item.outcomes[day] = outcome;
}

export function remove(items, item, today) {
  if (!active(item, today)) return;
  if (item.start === today) {
    items.splice(items.indexOf(item), 1);
    return;
  }
  item.end = today;
  for (const day in item.outcomes) {
    if (Number(day) >= today) delete item.outcomes[day];
  }
}
