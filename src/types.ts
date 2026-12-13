export type Status = "done" | "skipped";

export interface Section {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export interface Item {
  id: string;
  sectionId: string;
  title: string;
  /** Reminder time, "HH:MM" in local time. */
  time: string;
  /** Days of week the item applies to, 0 = Sunday. Empty or missing = every day. */
  days?: number[];
  note?: string;
}

/** dateKey ("YYYY-MM-DD") -> itemId -> status */
export type Log = Record<string, Record<string, Status>>;

export interface AppData {
  version: 1;
  sections: Section[];
  items: Item[];
  log: Log;
  /** itemId@dateKey entries we already notified about, so reminders fire once. */
  notified: string[];
  remindersOn: boolean;
}
