import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultData } from "./defaults";
import {
  addDays,
  checkupDue,
  checkupsDue,
  dateKey,
  daysUntil,
  describeDue,
  dueReminders,
  history as dayHistory,
  itemsFor,
  minutesOf,
  progress,
  pruneNotified,
  setStatus,
  statusOf,
  streak,
} from "./logic";
import { notify, notifyCheckup, permission, requestPermission, type Permission } from "./reminders";
import { exportJson, importJson, load, save } from "./storage";
import type { AppData, Checkup, Item, Section, Status } from "./types";

type Tab = "today" | "progress" | "checkups" | "routines" | "settings";
const TAB_DEFS = [
  ["today", "☀️", "Today"],
  ["progress", "📈", "Progress"],
  ["checkups", "🩺", "Checkups"],
  ["routines", "📝", "Routines"],
  ["settings", "⚙️", "Settings"],
] as const;
const TABS: Tab[] = TAB_DEFS.map(([id]) => id);
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function fromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export default function App() {
  const [data, setData] = useState<AppData>(load);
  const [tab, setTab] = useState<Tab>("today");
  const now = useNow();
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    save(data);
  }, [data]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  const mark = useCallback((d: Date, itemId: string, status: Status | undefined) => {
    setData((prev) => ({ ...prev, log: setStatus(prev.log, d, itemId, status) }));
  }, []);

  // Done / Skip pressed on a reminder: from the service worker, or via URL when the app was closed.
  useEffect(() => {
    const apply = (action: string | null, itemId: string | null, date: string | null) => {
      if (!itemId || !date || (action !== "done" && action !== "skip")) return;
      if (itemId.startsWith("checkup:")) {
        if (action === "done") {
          const id = itemId.slice(8);
          setData((prev) => ({ ...prev, checkups: prev.checkups.map((c) => (c.id === id ? { ...c, lastDone: date } : c)) }));
        }
        return;
      }
      mark(fromKey(date), itemId, action === "done" ? "done" : "skipped");
    };
    const params = new URLSearchParams(location.search);
    if (params.has("item")) {
      apply(params.get("action"), params.get("item"), params.get("date"));
      window.history.replaceState(null, "", location.pathname);
    }
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "reminder-action") apply(e.data.action, e.data.itemId, e.data.date);
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, [mark]);

  // Reminder loop: ask "done today?" for each item once its time passes.
  useEffect(() => {
    const d = dataRef.current;
    if (!d.remindersOn) return;
    const key = dateKey(now);
    // Checkups: one nudge per day, from 10 am, for anything due within 3 days.
    const checkupKeys =
      now.getHours() >= 10
        ? checkupsDue(d.checkups, now, 3).filter((c) => !d.notified.includes(`checkup:${c.id}@${key}`))
        : [];
    checkupKeys.forEach((c) => notifyCheckup(c, describeDue(daysUntil(c, now), !c.lastDone), key));
    const due = dueReminders(d, now);
    if (due.length === 0 && checkupKeys.length === 0) return;
    // Only the latest few, so opening the app at night does not fire a burst.
    due.slice(-3).forEach((item) => notify(item, d.sections.find((s) => s.id === item.sectionId), key));
    setData((prev) => ({
      ...prev,
      notified: [
        ...pruneNotified(prev.notified, now),
        ...due.map((i) => `${i.id}@${key}`),
        ...checkupKeys.map((c) => `checkup:${c.id}@${key}`),
      ],
    }));
  }, [now, data.remindersOn]);

  return (
    <div className="app">
      <div className="bg-blobs" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <main>
        <div key={tab} className="page">
          {tab === "today" && <TodayView data={data} now={now} mark={mark} goCheckups={() => setTab("checkups")} />}
          {tab === "progress" && <ProgressView data={data} now={now} />}
          {tab === "checkups" && <CheckupsView data={data} setData={setData} now={now} />}
          {tab === "routines" && <RoutinesView data={data} setData={setData} />}
          {tab === "settings" && <SettingsView data={data} setData={setData} />}
        </div>
      </main>
      <nav className="tabs" style={{ ["--tab" as string]: TABS.indexOf(tab) }}>
        <span className="tab-indicator" aria-hidden />
        {TAB_DEFS.map(([id, icon, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            <span className="tab-icon">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/* ---------------- Today ---------------- */

function Ring({ value, size = 64, color = "var(--accent)" }: { value: number; size?: number; color?: string }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="ring" aria-hidden style={{ ["--c" as string]: c }}>
      <defs>
        <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / 0.25)" strokeWidth="7" fill="none" />
      <circle
        className="ring-fill"
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

function TodayView({
  data,
  now,
  mark,
  goCheckups,
}: {
  data: AppData;
  now: Date;
  mark: (d: Date, id: string, s: Status | undefined) => void;
  goCheckups: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const day = addDays(now, offset);
  const isToday = offset === 0;
  const total = progress(data, day);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dueNow = isToday ? itemsFor(data.items, day).filter((i) => minutesOf(i.time) <= nowMin && !statusOf(data.log, day, i.id)) : [];
  const ratio = total.total ? total.done / total.total : 0;
  const [burst, setBurst] = useState<{ id: number; big: boolean } | null>(null);
  const prev = useRef<Record<string, number> | null>(null);

  // Confetti when a section (or the whole day) becomes complete.
  useEffect(() => {
    const snapshot: Record<string, number> = { all: ratio };
    for (const s of data.sections) {
      const p = progress(data, day, s.id);
      snapshot[s.id] = p.total ? p.done / p.total : 0;
    }
    const before = prev.current;
    prev.current = snapshot;
    if (!before) return;
    if (snapshot.all === 1 && before.all < 1) setBurst({ id: Date.now(), big: true });
    else if (Object.keys(snapshot).some((k) => k !== "all" && snapshot[k] === 1 && (before[k] ?? 0) < 1)) setBurst({ id: Date.now(), big: false });
  });
  useEffect(() => {
    prev.current = null;
  }, [offset]);

  const label = isToday ? "Today" : offset === -1 ? "Yesterday" : day.toLocaleDateString(undefined, { weekday: "long" });

  return (
    <>
      {burst && <Confetti key={burst.id} big={burst.big} onDone={() => setBurst(null)} />}
      {ratio === 1 && <div className="all-done">🎉 Everything done for {isToday ? "today" : "this day"}. Great job!</div>}
      <header className="hero">
        <div>
          <div className="day-nav">
            <button onClick={() => setOffset(offset - 1)} aria-label="Previous day">‹</button>
            <h1>{label}</h1>
            <button onClick={() => setOffset(Math.min(0, offset + 1))} disabled={isToday} aria-label="Next day">›</button>
          </div>
          <p className="hero-sub">{day.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>
          <p className="big">
            {total.done} of {total.total} done
          </p>
        </div>
        <div className="ring-wrap">
          <Ring value={ratio} size={92} color="url(#ring-grad)" />
          <span key={total.done} className="ring-pct">{Math.round(ratio * 100)}%</span>
        </div>
      </header>

      {isToday && checkupsDue(data.checkups, now, 14).length > 0 && (
        <section className="card checkup-alert" onClick={goCheckups} role="button">
          <h2>🩺 Checkups coming up</h2>
          {checkupsDue(data.checkups, now, 14)
            .slice(0, 3)
            .map((c) => {
              const d = daysUntil(c, now);
              return (
                <div key={c.id} className="checkup-mini">
                  <span>{c.emoji}</span>
                  <span className="grow">{c.title}</span>
                  <span className={`pill ${d < 0 || !c.lastDone ? "late" : "soon"}`}>{describeDue(d, !c.lastDone)}</span>
                </div>
              );
            })}
        </section>
      )}

      {dueNow.length > 0 && (
        <section className="card due">
          <h2>⏰ Did you do these yet?</h2>
          {dueNow.map((i) => (
            <ItemRow key={i.id} item={i} section={data.sections.find((s) => s.id === i.sectionId)} status={undefined} onSet={(s) => mark(day, i.id, s)} />
          ))}
        </section>
      )}

      {data.sections.map((s) => {
        const items = itemsFor(data.items, day, s.id);
        if (items.length === 0) return null;
        const p = progress(data, day, s.id);
        return (
          <section key={s.id} className={`card section ${p.done === p.total ? "complete" : ""}`} style={{ ["--sec" as string]: s.color }}>
            <h2>
              <span className="sec-emoji">{s.emoji}</span>
              <span style={{ color: s.color }}>{s.name}</span>
              <span className="count">
                {p.done === p.total ? "✨ " : ""}
                {p.done}/{p.total}
              </span>
            </h2>
            <div className="mini-track">
              <div className="mini-fill" style={{ width: `${(100 * p.done) / p.total}%` }} />
            </div>
            {items.map((i) => (
              <ItemRow key={i.id} item={i} status={statusOf(data.log, day, i.id)} onSet={(st) => mark(day, i.id, st)} />
            ))}
          </section>
        );
      })}
    </>
  );
}

function ItemRow({ item, section, status, onSet }: { item: Item; section?: Section; status: Status | undefined; onSet: (s: Status | undefined) => void }) {
  return (
    <div className={`item ${status ?? ""}`}>
      <button
        className="check"
        aria-label={status === "done" ? `Undo ${item.title}` : `Mark ${item.title} done`}
        onClick={() => onSet(status === "done" ? undefined : "done")}
      >
        {status === "done" && (
          <svg viewBox="0 0 24 24" className="tick">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
      </button>
      <div className="item-text">
        <div className="item-title">
          {section && <span>{section.emoji} </span>}
          {item.title}
        </div>
        <div className="muted small">
          {item.time}
          {item.note ? ` · ${item.note}` : ""}
        </div>
      </div>
      <button className={`skip ${status === "skipped" ? "on" : ""}`} onClick={() => onSet(status === "skipped" ? undefined : "skipped")}>
        {status === "skipped" ? "Skipped" : "Skip"}
      </button>
    </div>
  );
}

/* ---------------- Progress ---------------- */

function ProgressView({ data, now }: { data: AppData; now: Date }) {
  const month = dayHistory(data, now, 28);
  return (
    <>
      <header className="hero simple">
        <h1>Progress</h1>
        <p className="muted">A streak counts days where every item in the section was done.</p>
      </header>
      <section className="card">
        <h2>Last 4 weeks</h2>
        <div className="heat">
          {month.map(({ date, ratio }, idx) => (
            <div
              key={dateKey(date)}
              className="heat-cell"
              title={`${date.toLocaleDateString()}: ${ratio === null ? "nothing scheduled" : Math.round(ratio * 100) + "%"}`}
              style={{
                ["--d" as string]: idx,
                background: ratio === null ? "var(--track)" : `color-mix(in srgb, var(--accent) ${Math.round(12 + ratio * 88)}%, var(--card))`,
                color: ratio !== null && ratio > 0.5 ? "#fff" : undefined,
              }}
            >
              {date.getDate()}
            </div>
          ))}
        </div>
        <p className="muted small">Darker means more of the day's routine was done.</p>
      </section>
      {data.sections.map((s) => {
        const st = streak(data, now, s.id);
        const week = dayHistory(data, now, 7, s.id);
        return (
          <section key={s.id} className="card">
            <h2 style={{ color: s.color }}>
              {s.emoji} {s.name}
              <span className={`count streak ${st > 0 ? "hot" : ""}`}>
                <span className="flame">🔥</span> {st} day{st === 1 ? "" : "s"}
              </span>
            </h2>
            <div className="bars">
              {week.map(({ date, ratio }, idx) => (
                <div key={dateKey(date)} className="bar-col">
                  <div className="bar-track">
                    <div className="bar" style={{ height: `${(ratio ?? 0) * 100}%`, background: `linear-gradient(to top, ${s.color}, color-mix(in srgb, ${s.color} 55%, white))`, ["--d" as string]: idx }} />
                  </div>
                  <span className="muted small">{DAY_LETTERS[date.getDay()]}</span>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/* ---------------- Checkups ---------------- */

function CheckupsView({ data, setData, now }: { data: AppData; setData: React.Dispatch<React.SetStateAction<AppData>>; now: Date }) {
  const [editing, setEditing] = useState<string | null>(null);
  const update = (id: string, patch: Partial<Checkup>) =>
    setData((d) => ({ ...d, checkups: d.checkups.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const sorted = [...data.checkups].sort((a, b) => daysUntil(a, now) - daysUntil(b, now));
  const add = () => {
    const id = `c-${Date.now().toString(36)}`;
    setData((d) => ({ ...d, checkups: [...d.checkups, { id, title: "New checkup", expert: "Doctor", emoji: "🩺", everyMonths: 12 }] }));
    setEditing(id);
  };

  return (
    <>
      <header className="hero simple">
        <h1>Checkups</h1>
        <p className="muted">Doctor and expert visits that repeat every few months. You get a reminder when one is close.</p>
      </header>
      {sorted.map((c) => {
        const days = daysUntil(c, now);
        const due = checkupDue(c, now);
        const span = c.everyMonths * 30.4;
        const elapsed = c.lastDone ? Math.min(1, Math.max(0, 1 - days / span)) : 1;
        const tone = !c.lastDone || days < 0 ? "late" : days <= 14 ? "soon" : "ok";
        return (
          <section key={c.id} className={`card checkup ${tone}`}>
            <div className="checkup-head">
              <span className="checkup-emoji">{c.emoji}</span>
              <div className="grow">
                <div className="checkup-title">{c.title}</div>
                <div className="muted small">
                  {c.expert} · every {c.everyMonths} month{c.everyMonths === 1 ? "" : "s"}
                </div>
              </div>
              <span className={`pill ${tone}`}>{describeDue(days, !c.lastDone)}</span>
            </div>
            <div className="mini-track">
              <div className="mini-fill" style={{ width: `${elapsed * 100}%` }} />
            </div>
            <div className="muted small">
              {c.lastDone ? `Last visit ${fromKey(c.lastDone).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} · next ${due.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "No visit logged yet."}
              {c.note ? ` · ${c.note}` : ""}
            </div>
            <div className="btn-row checkup-actions">
              <button className="primary" onClick={() => update(c.id, { lastDone: dateKey(now) })}>
                ✓ Done today
              </button>
              <button onClick={() => setEditing(editing === c.id ? null : c.id)}>{editing === c.id ? "Close" : "Edit"}</button>
            </div>
            {editing === c.id && (
              <div className="checkup-edit">
                <div className="edit-top">
                  <input className="emoji-input" value={c.emoji} aria-label="Emoji" onChange={(e) => update(c.id, { emoji: e.target.value })} />
                  <input value={c.title} aria-label="Checkup" onChange={(e) => update(c.id, { title: e.target.value })} />
                </div>
                <label>
                  Who
                  <input value={c.expert} onChange={(e) => update(c.id, { expert: e.target.value })} />
                </label>
                <label>
                  Every (months)
                  <input type="number" min={1} max={60} value={c.everyMonths} onChange={(e) => update(c.id, { everyMonths: Math.max(1, Number(e.target.value) || 1) })} />
                </label>
                <label>
                  Last visit
                  <input type="date" value={c.lastDone ?? ""} max={dateKey(now)} onChange={(e) => update(c.id, { lastDone: e.target.value || undefined })} />
                </label>
                <label>
                  Note
                  <input value={c.note ?? ""} onChange={(e) => update(c.id, { note: e.target.value || undefined })} />
                </label>
                <button
                  className="link danger"
                  onClick={() => confirm(`Remove "${c.title}"?`) && setData((d) => ({ ...d, checkups: d.checkups.filter((x) => x.id !== c.id) }))}
                >
                  Remove checkup
                </button>
              </div>
            )}
          </section>
        );
      })}
      <button className="add-wide" onClick={add}>
        + Add a checkup or expert
      </button>
      <p className="muted small disclaimer">
        These intervals are general starting points, not medical advice. Ask your doctor how often you need each one, and set it here.
      </p>
    </>
  );
}

/* ---------------- Routines ---------------- */

function RoutinesView({ data, setData }: { data: AppData; setData: React.Dispatch<React.SetStateAction<AppData>> }) {
  const [newSection, setNewSection] = useState("");
  const updateItem = (id: string, patch: Partial<Item>) =>
    setData((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const removeItem = (id: string) => setData((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }));
  const addItem = (sectionId: string) =>
    setData((d) => ({
      ...d,
      items: [...d.items, { id: `${sectionId}-${Date.now().toString(36)}`, sectionId, title: "New item", time: "09:00" }],
    }));
  const removeSection = (id: string) => {
    if (!confirm("Delete this section and all its items?")) return;
    setData((d) => ({ ...d, sections: d.sections.filter((s) => s.id !== id), items: d.items.filter((i) => i.sectionId !== id) }));
  };
  const addSection = () => {
    const name = newSection.trim();
    if (!name) return;
    const colors = ["#0891b2", "#4f46e5", "#ca8a04", "#be123c", "#0d9488"];
    setData((d) => ({
      ...d,
      sections: [...d.sections, { id: `s-${Date.now().toString(36)}`, name, emoji: "⭐", color: colors[d.sections.length % colors.length] }],
    }));
    setNewSection("");
  };

  return (
    <>
      <header className="hero simple">
        <h1>Routines</h1>
        <p className="muted">Edit what you track, when you are reminded, and on which days.</p>
      </header>
      {data.sections.map((s) => (
        <section key={s.id} className="card">
          <h2 style={{ color: s.color }}>
            <input
              className="emoji-input"
              value={s.emoji}
              aria-label="Section emoji"
              onChange={(e) => setData((d) => ({ ...d, sections: d.sections.map((x) => (x.id === s.id ? { ...x, emoji: e.target.value } : x)) }))}
            />
            <input
              className="name-input"
              value={s.name}
              aria-label="Section name"
              onChange={(e) => setData((d) => ({ ...d, sections: d.sections.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) }))}
            />
            <button className="link danger" onClick={() => removeSection(s.id)}>
              Delete
            </button>
          </h2>
          {data.items
            .filter((i) => i.sectionId === s.id)
            .sort((a, b) => minutesOf(a.time) - minutesOf(b.time))
            .map((i) => (
              <div key={i.id} className="edit-row">
                <div className="edit-top">
                  <input value={i.title} aria-label="Item" onChange={(e) => updateItem(i.id, { title: e.target.value })} />
                  <input type="time" value={i.time} aria-label="Reminder time" onChange={(e) => updateItem(i.id, { time: e.target.value || "09:00" })} />
                  <button className="link danger" aria-label={`Remove ${i.title}`} onClick={() => removeItem(i.id)}>
                    ✕
                  </button>
                </div>
                <div className="days">
                  {DAY_LETTERS.map((l, dow) => {
                    const on = !i.days || i.days.length === 0 || i.days.includes(dow);
                    return (
                      <button
                        key={dow}
                        className={on ? "on" : ""}
                        onClick={() => {
                          const cur = !i.days || i.days.length === 0 ? [0, 1, 2, 3, 4, 5, 6] : i.days;
                          const next = on ? cur.filter((x) => x !== dow) : [...cur, dow].sort();
                          updateItem(i.id, { days: next.length === 7 ? undefined : next.length === 0 ? cur : next });
                        }}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
                {i.note !== undefined && (
                  <input className="note-input" value={i.note} placeholder="Note" onChange={(e) => updateItem(i.id, { note: e.target.value })} />
                )}
              </div>
            ))}
          <button className="link" onClick={() => addItem(s.id)}>
            + Add item
          </button>
        </section>
      ))}
      <section className="card">
        <h2>Add a section</h2>
        <div className="edit-top">
          <input value={newSection} placeholder="e.g. Sleep, Teeth, Skin body care" onChange={(e) => setNewSection(e.target.value)} />
          <button className="primary" onClick={addSection}>
            Add
          </button>
        </div>
      </section>
      <p className="muted small disclaimer">
        Hair-loss items are general habits. For the cause and the right treatment, see a dermatologist, then set the items to match their plan.
      </p>
    </>
  );
}

/* ---------------- Settings ---------------- */

function SettingsView({ data, setData }: { data: AppData; setData: React.Dispatch<React.SetStateAction<AppData>> }) {
  const [perm, setPerm] = useState<Permission>(permission);
  const fileRef = useRef<HTMLInputElement>(null);
  const standalone = useMemo(() => window.matchMedia?.("(display-mode: standalone)").matches, []);

  const toggleReminders = async () => {
    if (data.remindersOn) {
      setData((d) => ({ ...d, remindersOn: false }));
      return;
    }
    const p = await requestPermission();
    setPerm(p);
    // Mark everything already past as notified so turning reminders on does not fire a burst.
    const now = new Date();
    const key = dateKey(now);
    setData((d) => ({
      ...d,
      remindersOn: true,
      notified: [...pruneNotified(d.notified, now), ...dueReminders(d, now).map((i) => `${i.id}@${key}`)],
    }));
  };

  const download = () => {
    const blob = new Blob([exportJson(data)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `body-care-backup-${dateKey(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const upload = async (file: File) => {
    try {
      setData(importJson(await file.text()));
      alert("Backup restored.");
    } catch (e) {
      alert((e as Error).message);
    }
  };

  return (
    <>
      <header className="hero simple">
        <h1>Settings</h1>
      </header>
      <section className="card">
        <h2>Reminders</h2>
        <div className="setting">
          <div>
            <div>Ask me “done today?”</div>
            <div className="muted small">
              {perm === "unsupported"
                ? "This browser can't show notifications. Add the app to your home screen first."
                : perm === "denied"
                  ? "Notifications are blocked. Allow them in your browser or phone settings."
                  : "A notification with Done and Skip buttons at each item's time."}
            </div>
          </div>
          <button className={`switch ${data.remindersOn ? "on" : ""}`} onClick={toggleReminders} aria-pressed={data.remindersOn} aria-label="Reminders">
            <span />
          </button>
        </div>
        <p className="muted small">
          For now, reminders fire while the app is open or in the background. Reminders while the phone is locked and the app is closed need a small push server, which is the next step.
        </p>
      </section>
      {!standalone && (
        <section className="card">
          <h2>Install on your phone</h2>
          <p className="small">
            <b>Android (Chrome):</b> menu ⋮ → <i>Add to Home screen</i>.<br />
            <b>iPhone (Safari, iOS 16.4+):</b> Share → <i>Add to Home Screen</i>, then open it from the icon to allow notifications.
          </p>
        </section>
      )}
      <section className="card">
        <h2>Your data</h2>
        <p className="muted small">Everything is stored only on this device. Download a backup to move it to another phone.</p>
        <div className="btn-row">
          <button onClick={download}>Download backup</button>
          <button onClick={() => fileRef.current?.click()}>Restore backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </div>
        <button
          className="link danger"
          onClick={() => confirm("Reset routines and erase all history?") && setData(defaultData())}
        >
          Reset everything
        </button>
      </section>
    </>
  );
}

/* ---------------- Confetti ---------------- */

const CONFETTI_COLORS = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#a855f7", "#14b8a6", "#facc15"];

function Confetti({ big, onDone }: { big: boolean; onDone: () => void }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: big ? 90 : 40 }, (_, i) => ({
        i,
        left: Math.random() * 100,
        dx: (Math.random() - 0.5) * 220,
        rot: Math.random() * 720 - 360,
        delay: Math.random() * 0.25,
        dur: 1.4 + Math.random() * 1.1,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        round: Math.random() < 0.35,
      })),
    [big],
  );
  useEffect(() => {
    const t = setTimeout(onDone, 2800);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((p) => (
        <span
          key={p.i}
          className={p.round ? "round" : ""}
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.dur}s`,
            ["--dx" as string]: `${p.dx}px`,
            ["--rot" as string]: `${p.rot}deg`,
          }}
        />
      ))}
    </div>
  );
}
