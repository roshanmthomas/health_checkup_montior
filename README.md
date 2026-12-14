# Body Care

A personal body-care tracker you install on your phone. Each part of your routine (hair, face, gym, food, and any section you add) has a daily checklist. At each item's time the app asks "Done today?", with **Done** and **Skip** buttons, and the Progress tab shows streaks and history.

## Features

- **Today:** today's checklist by section, a "Did you do these yet?" card for anything overdue, and ‹ › to fill in past days.
- **Progress:** a 4-week heat map, plus a streak and 7-day chart for each section.
- **Routines:** edit items, reminder times and days of the week, and add or remove sections.
- **Checkups:** repeat doctor and expert visits (full body checkup, dermatologist, dentist, eyes, BP, nutritionist) with due/overdue status and reminders.
- **Reminders:** notifications with Done and Skip buttons.
- **Private:** all data stays on the device (localStorage). Back it up to a JSON file and restore it from Settings.

Hair-loss items are general habits only. A dermatologist should diagnose the cause and recommend treatment; then edit the Hair section to match their plan.

## Run it

```bash
npm install
npm run dev      # local dev server
npm test         # unit tests
npm run build    # production build in dist/
```

Pushes to `main` deploy to GitHub Pages (set Settings → Pages → Source to "GitHub Actions" once). To install on a phone, open the Pages URL (or any HTTPS host serving `dist/`), open it in the phone's browser, and choose **Add to Home Screen** (iPhone needs iOS 16.4+ for notifications).

## Known limits and next steps

- Reminders fire while the app is open or in the background. Getting them while the app is closed needs Web Push with a small server, which is the next step.
- Data is stored per device, with no sync yet.
