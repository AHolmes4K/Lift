# Lift for iPhone: how to get it on her phone

These files are a web app. Once they're on a free web host, she opens the link in Safari,
adds it to her Home Screen, and it runs full screen like an app and works offline.
Her workouts stay on her phone.

## 1. Host it for free (GitHub Pages, about 5 minutes)

1. Make a free account at github.com if you don't have one.
2. Click **New repository**. Name it `lift`, set it to **Public**, and click **Create repository**.
3. Click **uploading an existing file**, drag in **every file in this folder** (not the folder itself), and click **Commit changes**.
4. Go to **Settings › Pages**. Under Branch pick **main** and **/ (root)**, then click **Save**.
5. After a minute the page shows her link, like `https://YOURNAME.github.io/lift/`.

(Netlify or Cloudflare Pages work too: drag the folder in.)

## 2. Install on her iPhone

1. Open the link in **Safari** (not Chrome or an in-app browser).
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open Lift from the new icon. The first open downloads the exercise library; after that it works without signal.

## 3. Updating

Upload changed files to the same repository. The app picks up the new version the next time
she opens it with signal (sometimes it takes a second open).

## Bringing over Strong or Hevy history

Profile › Import From Strong or Hevy. Pick the CSV export (Strong: Settings › Export Data; Hevy: Settings ›
Export & Import Data). It shows how many workouts and which exercises matched before anything is added,
skips workouts already in the app, and Profile › Remove Imported Workouts undoes it.

## Good to know

- Data lives on her phone only. Profile › Save Backup File makes a copy she can keep in Files or iCloud Drive.
  Profile › Restore From File brings it back (it merges, never duplicates).
- Deleting the Home Screen icon deletes its data, so back up first.
- iPhones don't let web apps vibrate. The rest timer beeps instead (with the ringer on), and the
  mini bar shows the countdown when the workout is minimized.
- Study content and the exercise library come from the Android app. To refresh them after
  changing Study.kt there, run `StudyExportTest` and copy `app/build/study.json` here.
