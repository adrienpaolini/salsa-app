# Salsa Moves

A personal library of salsa videos for an Android phone. You can tag each move (figure, starting position, ending position, type, plus any category you add), search and filter the library, and practise with slow motion, A–B loop, mirror and frame-by-frame playback.

It is an installable web app (PWA). Videos and tags are kept in your Google Drive:

- Videos you upload go to the **Salsa Moves** folder in your Drive.
- Tags are saved in a hidden app file (`library.json`) in your Drive.
- Videos you have already watched are kept on the phone, so they replay instantly without using data.

Without any Google setup, the app runs in **local mode**: everything is stored in the browser on that one device. That is handy for trying the app, but it has no backup.

## Running it on your PC

Node.js is installed as a portable copy in `C:\Users\AD-li\Tools\node`. In Git Bash:

```bash
export PATH="/c/Users/AD-li/Tools/node:$PATH"
cd /c/Users/AD-li/Projects/salsa-app
npm run dev        # app at http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```

## Connecting Google Drive (one time, about 10 minutes)

1. Open <https://console.cloud.google.com/> and create a project, for example "Salsa Moves".
2. Go to **APIs & Services → Library** and enable **Google Drive API** and **Google Picker API**.
3. Go to **Google Auth Platform** (the OAuth consent screen) and click **Get started**:
   - App name: Salsa Moves. Use your own email as support and contact email. Audience: **External**.
   - Under **Audience → Test users**, add your Google address.
   - Under **Data access → Add or remove scopes**, add `.../auth/drive.file` and `.../auth/drive.appdata`.
4. Go to **Clients → Create client** and choose **Web application**. Under **Authorized JavaScript origins**, add:
   - `http://localhost:5173`
   - `https://<your-github-username>.github.io` (once you host it)

   Copy the **Client ID**.
5. Go to **APIs & Services → Credentials → Create credentials → API key**. Restrict it to the *Google Picker API* and to the two websites above. Copy the key.
6. Copy the **Project number** from the project's **Dashboard** (or **IAM & Admin → Settings**).
7. In this folder, copy `.env.example` to `.env.local` and fill in:

   ```
   VITE_GOOGLE_CLIENT_ID=<client id>
   VITE_GOOGLE_API_KEY=<api key>
   VITE_GOOGLE_APP_ID=<project number>
   ```

8. Restart `npm run dev`. The app now asks you to **Connect Google Drive**.

While the app is in *Testing* mode, Google may ask you to approve it again after a few days. To avoid that, click **Publish app** in Google Auth Platform → Audience. The two Drive permissions the app uses only give it access to its own files and the videos you pick.

The app can only see files it created and the videos you choose in the Drive picker. It never sees the rest of your Drive.

## Putting it on your phone (GitHub Pages, free)

1. Create a GitHub repository named `salsa-app` and push this folder to it.
2. In the repository, go to **Settings → Pages → Source: GitHub Actions**.
3. Go to **Settings → Secrets and variables → Actions → Variables** and add `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY` and `VITE_GOOGLE_APP_ID`.
4. Each push to `main` publishes the app to `https://<username>.github.io/salsa-app/`. You can see the run in `.github/workflows/deploy.yml`.
5. On the phone, open that address in Chrome and choose **⋮ → Add to Home screen / Install app**.

The Client ID and the API key end up in the public web page. That is normal for browser apps. Your files are still protected by your Google sign-in, and the key is restricted to your site.

## How it is built

| Part | Where |
|---|---|
| Data model (videos → moves/segments → tags) | `src/lib/types.ts`, `src/lib/library.ts` |
| Search (typo-tolerant, on the phone) | `src/lib/search.ts` (MiniSearch) |
| Google sign-in, Drive and Picker | `src/storage/google.ts`, `src/storage/backend.ts` |
| App state and syncing | `src/state/store.tsx` |
| Player (slow-mo, A–B loop, mirror, frame step) | `src/components/Player.tsx` |
| Screens | `src/pages/` |

The stack is React, TypeScript, Vite, Tailwind CSS and vite-plugin-pwa.
