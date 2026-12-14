import { defaultData } from "./defaults";
import type { AppData } from "./types";

const KEY = "body-care:v1";

export function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultData();
    const parsed = JSON.parse(raw) as AppData;
    if (parsed.version !== 1) return defaultData();
    return { ...defaultData(), ...parsed };
  } catch {
    return defaultData();
  }
}

export function save(data: AppData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function exportJson(data: AppData): string {
  return JSON.stringify(data, null, 2);
}

export function importJson(text: string): AppData {
  const parsed = JSON.parse(text) as AppData;
  if (parsed.version !== 1 || !Array.isArray(parsed.items) || !Array.isArray(parsed.sections)) {
    throw new Error("This file is not a Body Care backup.");
  }
  return { ...defaultData(), ...parsed };
}
