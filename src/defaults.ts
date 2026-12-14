import type { AppData, Checkup, Item, Section } from "./types";

export const DEFAULT_SECTIONS: Section[] = [
  { id: "hair", name: "Hair", emoji: "💆", color: "#7c3aed" },
  { id: "face", name: "Face", emoji: "🧴", color: "#db2777" },
  { id: "gym", name: "Gym", emoji: "🏋️", color: "#ea580c" },
  { id: "food", name: "Food", emoji: "🥗", color: "#16a34a" },
];

const MON = 1, TUE = 2, WED = 3, THU = 4, FRI = 5, SAT = 6;

// Starter routines. Everything is editable in the Routines tab.
// Hair items are general habits only: treatment choices belong with a dermatologist.
export const DEFAULT_ITEMS: Item[] = [
  { id: "hair-wash", sectionId: "hair", title: "Gentle shampoo wash", time: "08:00", days: [MON, WED, FRI] },
  { id: "hair-massage", sectionId: "hair", title: "Scalp massage (5 min)", time: "21:00" },
  {
    id: "hair-treatment",
    sectionId: "hair",
    title: "Prescribed hair treatment",
    time: "21:30",
    note: "Edit this to match what your dermatologist recommends.",
  },

  { id: "face-wash-am", sectionId: "face", title: "Face wash (morning)", time: "07:30" },
  { id: "face-serum", sectionId: "face", title: "Serum", time: "07:35" },
  { id: "face-moist-am", sectionId: "face", title: "Moisturiser (morning)", time: "07:40" },
  { id: "face-sunscreen", sectionId: "face", title: "Sunscreen", time: "07:45", note: "Reapply every 2–3 hours outdoors." },
  { id: "face-wash-pm", sectionId: "face", title: "Face wash (night)", time: "22:00" },
  { id: "face-moist-pm", sectionId: "face", title: "Moisturiser (night)", time: "22:05" },

  { id: "gym-push", sectionId: "gym", title: "Workout: Push (chest, shoulders, triceps)", time: "18:00", days: [MON, THU] },
  { id: "gym-pull", sectionId: "gym", title: "Workout: Pull (back, biceps)", time: "18:00", days: [TUE, FRI] },
  { id: "gym-legs", sectionId: "gym", title: "Workout: Legs and core", time: "18:00", days: [WED, SAT] },
  { id: "gym-walk", sectionId: "gym", title: "8,000 steps", time: "20:00" },

  { id: "food-breakfast", sectionId: "food", title: "Protein-rich breakfast", time: "08:30" },
  { id: "food-lunch", sectionId: "food", title: "Balanced lunch", time: "13:30" },
  { id: "food-water", sectionId: "food", title: "Drink 3 L of water", time: "19:00" },
  { id: "food-dinner", sectionId: "food", title: "Light dinner before 9 pm", time: "20:30" },
];

// Starting intervals only. Your doctor may suggest different ones; edit them in the Checkups tab.
export const DEFAULT_CHECKUPS: Checkup[] = [
  { id: "full-body", title: "Full body health checkup", expert: "General physician", emoji: "🩺", everyMonths: 12, note: "Blood count, sugar, lipids, thyroid, liver, kidney, vitamin D and B12." },
  { id: "derm", title: "Hair and skin review", expert: "Dermatologist", emoji: "💆", everyMonths: 3, note: "Track hair-loss progress and adjust the plan." },
  { id: "dentist", title: "Dental check and cleaning", expert: "Dentist", emoji: "🦷", everyMonths: 6 },
  { id: "eyes", title: "Eye exam", expert: "Ophthalmologist", emoji: "👁️", everyMonths: 12 },
  { id: "bp", title: "Blood pressure and weight check", expert: "Home or clinic", emoji: "❤️", everyMonths: 1 },
  { id: "diet", title: "Diet review", expert: "Nutritionist", emoji: "🥗", everyMonths: 6 },
];

export function defaultData(): AppData {
  return {
    version: 1,
    sections: DEFAULT_SECTIONS.map((s) => ({ ...s })),
    items: DEFAULT_ITEMS.map((i) => ({ ...i, days: i.days ? [...i.days] : undefined })),
    checkups: DEFAULT_CHECKUPS.map((c) => ({ ...c })),
    log: {},
    notified: [],
    remindersOn: false,
  };
}
