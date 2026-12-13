import type { AppData, Item, Log, Status } from "./types";

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function appliesOn(item: Item, d: Date): boolean {
  return !item.days || item.days.length === 0 || item.days.includes(d.getDay());
}

export function itemsFor(items: Item[], d: Date, sectionId?: string): Item[] {
  return items
    .filter((i) => appliesOn(i, d) && (!sectionId || i.sectionId === sectionId))
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
}

export function statusOf(log: Log, d: Date, itemId: string): Status | undefined {
  return log[dateKey(d)]?.[itemId];
}

/** Returns a new log with the status set, or cleared when status is undefined. */
export function setStatus(log: Log, d: Date, itemId: string, status: Status | undefined): Log {
  const key = dateKey(d);
  const day = { ...(log[key] ?? {}) };
  if (status) day[itemId] = status;
  else delete day[itemId];
  return { ...log, [key]: day };
}

export interface Progress {
  done: number;
  total: number;
}

export function progress(data: AppData, d: Date, sectionId?: string): Progress {
  const items = itemsFor(data.items, d, sectionId);
  const done = items.filter((i) => statusOf(data.log, d, i.id) === "done").length;
  return { done, total: items.length };
}

/**
 * Consecutive days, ending today, where every scheduled item in the section was done.
 * Today only counts once complete; an incomplete today does not break the streak.
 * Days with nothing scheduled are passed over.
 */
export function streak(data: AppData, today: Date, sectionId?: string, maxDays = 365): number {
  let count = 0;
  for (let i = 0; i < maxDays; i++) {
    const d = addDays(today, -i);
    const p = progress(data, d, sectionId);
    if (p.total === 0) continue;
    if (p.done === p.total) count++;
    else if (i === 0) continue;
    else break;
  }
  return count;
}

/** Items whose reminder time has passed today, that are still open and not yet notified. */
export function dueReminders(data: AppData, now: Date): Item[] {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const key = dateKey(now);
  return itemsFor(data.items, now).filter(
    (i) =>
      minutesOf(i.time) <= nowMin &&
      !statusOf(data.log, now, i.id) &&
      !data.notified.includes(`${i.id}@${key}`),
  );
}

/** Completion ratio (0..1) for each of the last `days` days, oldest first. */
export function history(data: AppData, today: Date, days: number, sectionId?: string) {
  const out: { date: Date; ratio: number | null }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const p = progress(data, d, sectionId);
    out.push({ date: d, ratio: p.total === 0 ? null : p.done / p.total });
  }
  return out;
}

/** Drops notified markers older than today so the list stays small. */
export function pruneNotified(notified: string[], today: Date): string[] {
  const key = dateKey(today);
  return notified.filter((n) => n.endsWith(`@${key}`));
}
