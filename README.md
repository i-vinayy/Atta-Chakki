# Atta Chakki Ledger — Wholesale Wheat Flour Enterprise App

A mobile-first, responsive **Next.js (App Router + TypeScript + Tailwind CSS)** application for wholesale wheat flour (`Atta`, `Sharbati`, `Maida`, `Suji`, `Chokar`) shops. Built using the **Quiet Ledger** design aesthetic from `storeledger` and streamlined operational workflows inspired by `Biogen-Store-Management`.

## Features

- **Dashboard:** KPIs for Total Earnings, Total Expenses (Stock + Ops), Pending Shop Udhaar (Receivables), Mill Payables, Low Stock Alerts, Quick Stock Overview, 7-day Sales vs. Spend chart, and 1-tap Quick Actions.
- **Flour Inventory Management:** Track varieties by brand, bag weight (`10kg`, `25kg`, `35kg`, `50kg`, `100kg` Quintal), purchase rate, wholesale rate, and low-stock thresholds. Stock auto-increments on Mill Purchases and auto-decrements on Sales Invoices.
- **Incoming Stock / Mill Purchase Entry (Dual Mode):** Snap a bill photo with mobile camera (`capture="environment"`), upload from gallery, enter manual flour line items, or combine both. View saved invoice photos anytime.
- **Wholesale Invoice Generator & WhatsApp Sharing:** Create itemized bills with optional discounts and prior Udhaar snapshot, download clean PDFs (`jspdf` + `html2canvas`), share the bill image via mobile Web Share API (`navigator.share`), or open WhatsApp (`wa.me`) pre-filled with the formatted bill summary and invoice link.
- **Khata Ledger (Small Shops & Flour Mills):** Complete running balance and chronological transaction history per shop/mill, quick payment recording (Cash / UPI / Bank Transfer) with FIFO bill settlement, and 1-tap WhatsApp Udhaar reminders.
- **Operational Expense Tracker:** Log transport/freight, palledari labor, godown rent, electricity, and maintenance.

---

## Local Development (Zero-Config)

When `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` are unset, the app automatically runs an embedded local PostgreSQL instance (`@electric-sql/pglite` in `.data/pglite`) with seeded wholesale flour data and stores uploaded invoice images in `.data/uploads/`.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Deploying to Vercel (Free PostgreSQL + Image Storage)

### 1. Create a Free PostgreSQL Database
Use **Neon** ([neon.tech](https://neon.tech)) or **Supabase** ([supabase.com](https://supabase.com)) and copy your PostgreSQL connection string (`DATABASE_URL`).

### 2. Push Schema & Seed Data
```bash
# Copy env template and set DATABASE_URL
cp .env.example .env

# Push Drizzle schema to PostgreSQL
npm run db:push

# (Optional) Generate SQL migrations
npm run db:generate
npm run db:migrate

# Seed realistic wholesale wheat flour test data
npm run db:seed
```

### 3. Enable Cloud Image Storage on Vercel
In your Vercel project dashboard:
1. Go to **Storage** -> **Create Database** -> **Blob** (Vercel Blob free tier).
2. Connect the Blob store to your project — this automatically sets `BLOB_READ_WRITE_TOKEN`.

### 4. Configure Environment Variables & Deploy
Add these environment variables in **Vercel -> Project Settings -> Environment Variables**:
- `DATABASE_URL` — Your Neon or Supabase PostgreSQL URI
- `BLOB_READ_WRITE_TOKEN` — Provided automatically by Vercel Blob
- `NEXT_PUBLIC_BUSINESS_NAME` — Your mill / shop name
- `NEXT_PUBLIC_BUSINESS_PHONE` — Your WhatsApp / contact number
- `NEXT_PUBLIC_BUSINESS_ADDRESS` — Your mandi / shop address

Then deploy via GitHub integration or Vercel CLI:
```bash
npx vercel --prod
```

