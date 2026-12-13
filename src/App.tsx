import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultData } from "./defaults";
import {
  addDays,
  dateKey,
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
import { notify, permission, requestPermission, type Permission } from "./reminders";
import { exportJson, importJson, load, save } from "./storage";
import type { AppData, Item, Section, Status } from "./types";

type Tab = "today" | "progress" | "routines" | "settings";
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

  useEffect(() => save(data), [data]);

  const mark = useCallback((d: Date, itemId: string, status: Status | undefined) => {
    setData((prev) => ({ ...prev, log: setStatus(prev.log, d, itemId, status) }));
  }, []);

  // Done / Skip pressed on a reminder: from the service worker, or via URL when the app was closed.
  useEffect(() => {
    const apply = (action: string | null, itemId: string | null, date: string | null) => {
      if (!itemId || !date || (action !== "done" && action !== "skip")) return;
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
    const due = dueReminders(d, now);
    if (due.length === 0) return;
    const key = dateKey(now);
    // Only the latest few, so opening the app at night does not fire a burst.
    due.slice(-3).forEach((item) => notify(item, d.sections.find((s) => s.id === item.sectionId), key));
    setData((prev) => ({
      ...prev,
      notified: [...pruneNotified(prev.notified, now), ...due.map((i) => `${i.id}@${key}`)],
    }));
  }, [now, data.remindersOn]);

  return (
    <div className="app">
      <main>
        {tab === "today" && <TodayView data={data} now={now} mark={mark} />}
        {tab === "progress" && <ProgressView data={data} now={now} />}
        {tab === "routines" && <RoutinesView data={data} setData={setData} />}
        {tab === "settings" && <SettingsView data={data} setData={setData} />}
      </main>
      <nav className="tabs">
        {(
          [
            ["today", "☀️", "Today"],
            ["progress", "📈", "Progress"],
            ["routines", "📝", "Routines"],
            ["settings", "⚙️", "Settings"],
          ] as const
        ).map(([id, icon, label]) => (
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
    <svg width={size} height={size} className="ring" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" strokeWidth="6" fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

function TodayView({ data, now, mark }: { data: AppData; now: Date; mark: (d: Date, id: string, s: Status | undefined) => void }) {
  const [offset, setOffset] = useState(0);
  const day = addDays(now, offset);
  const isToday = offset === 0;
  const total = progress(data, day);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dueNow = isToday ? itemsFor(data.items, day).filter((i) => minutesOf(i.time) <= nowMin && !statusOf(data.log, day, i.id)) : [];
  const label = isToday ? "Today" : offset === -1 ? "Yesterday" : day.toLocaleDateString(undefined, { weekday: "long" });

  return (
    <>
      <header className="hero">
        <div>
          <div className="day-nav">
            <button onClick={() => setOffset(offset - 1)} aria-label="Previous day">‹</button>
            <h1>{label}</h1>
            <button onClick={() => setOffset(Math.min(0, offset + 1))} disabled={isToday} aria-label="Next day">›</button>
          </div>
          <p className="muted">{day.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</p>
          <p className="big">
            {total.done} of {total.total} done
          </p>
        </div>
        <div className="ring-wrap">
          <Ring value={total.total ? total.done / total.total : 0} size={84} />
          <span>{total.total ? Math.round((100 * total.done) / total.total) : 0}%</span>
        </div>
      </header>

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
          <section key={s.id} className="card">
            <h2 style={{ color: s.color }}>
              {s.emoji} {s.name}
              <span className="count">
                {p.done}/{p.total}
              </span>
            </h2>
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
        {status === "done" ? "✓" : ""}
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
          {month.map(({ date, ratio }) => (
            <div
              key={dateKey(date)}
              className="heat-cell"
              title={`${date.toLocaleDateString()}: ${ratio === null ? "nothing scheduled" : Math.round(ratio * 100) + "%"}`}
              style={{ background: ratio === null ? "var(--track)" : `color-mix(in srgb, var(--accent) ${Math.round(15 + ratio * 85)}%, white)` }}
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
              <span className="count">🔥 {st} day{st === 1 ? "" : "s"}</span>
            </h2>
            <div className="bars">
              {week.map(({ date, ratio }) => (
                <div key={dateKey(date)} className="bar-col">
                  <div className="bar-track">
                    <div className="bar" style={{ height: `${(ratio ?? 0) * 100}%`, background: s.color }} />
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
