import type { AppData, Checkup, Item, Log, Status } from "./types";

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

export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addMonths(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(d.getDate(), last));
  return r;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Next due date; a checkup never done is due today. */
export function checkupDue(c: Checkup, today: Date): Date {
  return c.lastDone ? addMonths(fromDateKey(c.lastDone), c.everyMonths) : startOfDay(today);
}

/** Whole days until due; negative when overdue. */
export function daysUntil(c: Checkup, today: Date): number {
  return Math.round((checkupDue(c, today).getTime() - startOfDay(today).getTime()) / 86_400_000);
}

/** Checkups due within `withinDays`, most urgent first. */
export function checkupsDue(checkups: Checkup[], today: Date, withinDays = 7): Checkup[] {
  return checkups
    .filter((c) => daysUntil(c, today) <= withinDays)
    .sort((a, b) => daysUntil(a, today) - daysUntil(b, today));
}

export function describeDue(days: number, neverDone: boolean): string {
  if (neverDone) return "Not done yet";
  if (days < 0) return `Overdue by ${-days} day${days === -1 ? "" : "s"}`;
  if (days === 0) return "Due today";
  if (days < 45) return `Due in ${days} day${days === 1 ? "" : "s"}`;
  return `Due in ${Math.round(days / 30)} months`;
}
