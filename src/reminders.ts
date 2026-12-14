import type { Checkup, Item, Section } from "./types";

export type Permission = NotificationPermission | "unsupported";

export function permission(): Permission {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export async function requestPermission(): Promise<Permission> {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.requestPermission();
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | undefined> {
  if (!("serviceWorker" in navigator)) return undefined;
  try {
    return await navigator.serviceWorker.register("./sw.js");
  } catch {
    return undefined;
  }
}

async function show(title: string, options: NotificationOptions) {
  const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) await reg.showNotification(title, options);
  else new Notification(title, options);
}

export async function notifyCheckup(c: Checkup, when: string, date: string): Promise<boolean> {
  if (permission() !== "granted") return false;
  const options: NotificationOptions & { actions?: { action: string; title: string }[] } = {
    body: `${c.expert} · ${when}. Book it, or tap Done once you've been.`,
    tag: `checkup:${c.id}@${date}`,
    icon: "./icon-192.png",
    data: { itemId: `checkup:${c.id}`, date },
    actions: [{ action: "done", title: "Done ✓" }],
  };
  await show(`${c.emoji} Checkup: ${c.title}`, options);
  return true;
}

export async function notify(item: Item, section: Section | undefined, date: string): Promise<boolean> {
  if (permission() !== "granted") return false;
  const title = `${section?.emoji ?? "✅"} Done today? ${item.title}`;
  const options: NotificationOptions & { actions?: { action: string; title: string }[] } = {
    body: `${section?.name ?? "Routine"} · ${item.time}. Tap Done or Skip.`,
    tag: `${item.id}@${date}`,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    data: { itemId: item.id, date },
    requireInteraction: true,
    actions: [
      { action: "done", title: "Done ✓" },
      { action: "skip", title: "Skip" },
    ],
  };
  await show(title, options);
  return true;
}
