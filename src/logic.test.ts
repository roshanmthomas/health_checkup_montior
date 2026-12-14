import { describe, expect, it } from "vitest";
import { defaultData } from "./defaults";
import { addDays, addMonths, appliesOn, checkupsDue, daysUntil, dateKey, dueReminders, history, itemsFor, progress, setStatus, streak } from "./logic";
import type { AppData } from "./types";

// Wednesday 10 Dec 2025, 09:00 local time.
const WED = new Date(2025, 11, 10, 9, 0);

function data(): AppData {
  return {
    ...defaultData(),
    sections: [{ id: "face", name: "Face", emoji: "🧴", color: "#000" }],
    items: [
      { id: "wash", sectionId: "face", title: "Wash", time: "07:30" },
      { id: "sun", sectionId: "face", title: "Sunscreen", time: "07:45" },
      { id: "night", sectionId: "face", title: "Night", time: "22:00" },
      { id: "mon", sectionId: "face", title: "Mondays", time: "08:00", days: [1] },
    ],
  };
}

function doAll(d: AppData, day: Date): AppData {
  let log = d.log;
  for (const i of itemsFor(d.items, day)) log = setStatus(log, day, i.id, "done");
  return { ...d, log };
}

describe("schedule", () => {
  it("formats date keys in local time", () => {
    expect(dateKey(WED)).toBe("2025-12-10");
  });
  it("respects days of week", () => {
    const mon = data().items[3];
    expect(appliesOn(mon, WED)).toBe(false);
    expect(appliesOn(mon, addDays(WED, -2))).toBe(true);
  });
  it("sorts items by time", () => {
    expect(itemsFor(data().items, WED).map((i) => i.id)).toEqual(["wash", "sun", "night"]);
  });
});

describe("progress and streaks", () => {
  it("counts done items only", () => {
    let d = data();
    d = { ...d, log: setStatus(d.log, WED, "wash", "done") };
    d = { ...d, log: setStatus(d.log, WED, "sun", "skipped") };
    expect(progress(d, WED)).toEqual({ done: 1, total: 3 });
  });
  it("clears a status", () => {
    const d = data();
    const log = setStatus(setStatus(d.log, WED, "wash", "done"), WED, "wash", undefined);
    expect(log["2025-12-10"]).toEqual({});
  });
  it("counts consecutive complete days and ignores an unfinished today", () => {
    let d = data();
    for (let i = 1; i <= 3; i++) d = doAll(d, addDays(WED, -i));
    expect(streak(d, WED)).toBe(3);
    d = doAll(d, WED);
    expect(streak(d, WED)).toBe(4);
  });
  it("breaks the streak on a missed day", () => {
    let d = data();
    d = doAll(d, addDays(WED, -1));
    d = doAll(d, addDays(WED, -3));
    expect(streak(d, WED)).toBe(1);
  });
  it("builds history oldest first", () => {
    const d = doAll(data(), WED);
    const h = history(d, WED, 3);
    expect(h.map((x) => x.ratio)).toEqual([0, 0, 1]);
  });
});

describe("reminders", () => {
  it("returns past, open, un-notified items", () => {
    let d = data();
    expect(dueReminders(d, WED).map((i) => i.id)).toEqual(["wash", "sun"]);
    d = { ...d, log: setStatus(d.log, WED, "wash", "done"), notified: ["sun@2025-12-10"] };
    expect(dueReminders(d, WED)).toEqual([]);
  });
});

describe("checkups", () => {
  const base = { id: "c", title: "T", expert: "E", emoji: "x", everyMonths: 6 };
  it("adds months, clamping to month end", () => {
    expect(dateKey(addMonths(new Date(2025, 7, 31), 6))).toBe("2026-02-28");
  });
  it("is due today when never done", () => {
    expect(daysUntil(base, WED)).toBe(0);
  });
  it("counts days until and overdue", () => {
    expect(daysUntil({ ...base, lastDone: "2025-06-20" }, WED)).toBe(10);
    expect(daysUntil({ ...base, lastDone: "2025-06-01" }, WED)).toBe(-9);
  });
  it("lists due checkups, most urgent first", () => {
    const list = [
      { ...base, id: "later", lastDone: "2025-11-01" },
      { ...base, id: "soon", lastDone: "2025-06-15" },
      { ...base, id: "over", lastDone: "2025-05-01" },
    ];
    expect(checkupsDue(list, WED).map((c) => c.id)).toEqual(["over", "soon"]);
  });
});
