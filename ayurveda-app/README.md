# Offline-First Ayurvedic Formulary & Automatic Excel Sync

## 1. Setup Supabase
1. Run `supabase/schema.sql` in your Supabase SQL Editor (creates `public.medicines`, RLS policies, `medicine-images` bucket, and enables Realtime).
2. Add your Supabase credentials to `.env` (in `ayurveda-app/.env` or the parent folder):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_OWNER_EMAIL` + `SUPABASE_OWNER_PASSWORD` (or `SUPABASE_SERVICE_ROLE_KEY`) for the automatic Excel watcher.

## 2. Automatic Excel-to-App Live Sync (No Manual Upload)
Edit `data/medicines.xlsx` and drop product photos into `data/images/` while running:
```bash
npm run watch:excel
```
Every time you save `medicines.xlsx` in Excel:
- All `PRIVATE_*` and non-schema columns are **strictly stripped locally** before anything leaves your computer.
- Only changed rows and changed images are pushed to Supabase automatically.
- Connected apps receive live updates via Supabase Realtime (and offline devices delta-sync automatically as soon as they reconnect).

## 3. Run Mobile/Web Preview & Build Android APK
```bash
npm run dev
```
Build APK:
```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
The debug APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
