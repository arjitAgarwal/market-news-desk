# Market News Desk – working rules

## Git workflow (always follow)
1. Every new feature or change starts on a **new branch** off the latest `main`:
   `feature/<short-name>` for features, `fix/<short-name>` for bug fixes, `docs/<short-name>` for docs.
2. Never commit directly to `main`.
3. When the work is done and tested, push the branch to GitHub (`origin`).
4. Open a **pull request** into `main` with a clear title and a description of
   what changed, how it was tested, and any known limitations.
5. The owner reviews and merges the PR. Start the next feature from the updated `main`.

## Project notes
- Electron app for Windows. Run with `npm install && npm start`; build with `npm run pack:win`.
- New platforms (X, Telegram, YouTube…) are added in `renderer/sources.js`.
- New column kinds (e.g. watchlist, alerts) are added to `COLUMN_TYPES` in `renderer/app.js`.
- Anything needing Node/network goes in `main.js` as an `ipcMain.handle` and is exposed via `preload.js`.
- Keep the README's feature list up to date in the same PR as the feature.
