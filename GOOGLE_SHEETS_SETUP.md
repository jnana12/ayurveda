# Google Sheets Setup Guide

This guide walks you through connecting your Ayurveda Formulary app to a Google Sheet so **anyone** can edit medicine data and have it appear in the app automatically — no coding or terminal commands needed.

> [!IMPORTANT]
> After this one-time setup, editing the Google Sheet is all that's needed. The app polls for changes every 60 seconds automatically.

---

## Step 1: Create the Google Sheet

1. Go to [Google Sheets](https://sheets.google.com) and create a new spreadsheet
2. Name it **"Ayurveda Medicines"** (or anything you like)
3. Set up the **header row** (Row 1) with these exact column names:

| Column | Name | Required? | Description |
|--------|------|-----------|-------------|
| A | `sku_id` | ✅ Yes | Unique ID like `AYU-001` |
| B | `medicine_name` | ✅ Yes | Name of the medicine |
| C | `sanskrit_name` | Optional | Sanskrit/botanical name |
| D | `category` | ✅ Yes | Category (Rasayana, Digestive, etc.) |
| E | `what_it_fixes` | ✅ Yes | What conditions it helps with |
| F | `ingredients` | Optional | List of ingredients |
| G | `specifications` | Optional | Form, quantity, packaging |
| H | `dosage` | Optional | Dosage instructions |
| I | `contraindications` | Optional | Safety warnings |
| J | `image_url` | Optional | Public image URL (see Step 3) |

4. Add your medicine data starting from Row 2

### Sample Data

| sku_id | medicine_name | sanskrit_name | category | what_it_fixes | ingredients | specifications | dosage | contraindications | image_url |
|--------|---------------|---------------|----------|---------------|-------------|----------------|--------|-------------------|-----------|
| AYU-001 | Ashwagandha Churna | Withania somnifera (Balya) | Rasayana | Chronic stress, fatigue, poor sleep quality | Pure Withania somnifera root powder (100%) | Fine 80-mesh root churna, 100g jar | 1/2 to 1 tsp twice daily with warm milk | Avoid during pregnancy | (paste image URL here) |

---

## Step 2: Publish the Sheet to the Web

This makes the sheet **readable** by the app (it stays read-only — nobody can edit via the app).

1. In your Google Sheet, click **File → Share → Publish to web**
2. Under "Publish", select **Entire Document**
3. Click **Publish** → confirm with **OK**
4. ✅ Done! The sheet is now publicly readable

> [!NOTE]
> Publishing to the web is different from sharing. The sheet is read-only via this link. Only people you explicitly share the sheet with (via the Share button) can edit it.

---

## Step 3: Add Images (from Google Drive)

For each medicine, you can add an image:

### Option A: Google Drive (Recommended)
1. Upload the image to **Google Drive**
2. Right-click the image → **Share** → **General access** → Change to **"Anyone with the link"**
3. Click **Copy link** — you'll get something like:
   ```
   https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing
   ```
4. Paste this link in the `image_url` column — the app auto-converts it to a direct image URL

### Option B: Any Public Image URL
You can also paste any publicly accessible image URL directly:
```
https://example.com/images/ashwagandha.jpg
```

---

## Step 4: Connect the Sheet to the App

1. Copy the **Sheet URL** from your browser's address bar. It looks like:
   ```
   https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/edit
   ```

2. Open the file `ayurveda-app/.env` and set:
   ```
   VITE_GOOGLE_SHEET_ID=1AbCdEfGhIjKlMnOpQrStUv
   ```
   (Just the ID part from the URL — between `/d/` and `/edit`)

   **OR** paste the full URL — the app extracts the ID automatically:
   ```
   VITE_GOOGLE_SHEET_ID=https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUv/edit
   ```

3. Also set the same ID in `ayurveda-app/.env.production` for the APK build

4. Restart the dev server: `npm run dev`

---

## Step 5: Share with Friends

- **To let a friend edit medicines**: Share the Google Sheet with them (Share button → add their email)
- **To let a friend view the app**: Send them the app URL or APK
- The app automatically picks up changes within **60 seconds** — no commands needed!

---

## How Auto-Sync Works

```
┌─────────────────────┐
│   Google Sheet      │  ← Anyone with edit access can change data
│   (source of truth) │
└──────────┬──────────┘
           │  fetched every 60 seconds
           ▼
┌─────────────────────┐
│   App (browser/APK) │  ← Compares with local cache
│   IndexedDB cache   │  ← Shows cached data when offline
└─────────────────────┘
```

- **Online**: App fetches fresh data from the Sheet every 60 seconds
- **Offline**: App shows the last cached version from IndexedDB
- **Back online**: App immediately syncs the latest data
- **Pull-to-refresh**: On mobile, pull down to force an immediate sync

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "No data source configured" | Make sure `VITE_GOOGLE_SHEET_ID` is set in `.env` |
| Sheet data not showing | Make sure the sheet is **Published to the web** (Step 2) |
| Images not loading | Make sure Google Drive images are shared as **"Anyone with the link"** |
| Changes not appearing | Wait up to 60 seconds, or pull-to-refresh / tap the sync button |
| Column names not matching | Make sure Row 1 headers match exactly: `sku_id`, `medicine_name`, etc. |
