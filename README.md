# Vijayalaxmi Hospital Management System

A full-stack Multi-Role Hospital Management System with Centralized Patient Health Records (EHR), role-protected dashboards (**Admin**, **Doctor**, **Nurse / Hospital Staff**, and **Patient**), Recharts health & operational analytics, rooms/beds tracking, pharmacy overview, notifications, and printable PDF medical documents.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Recharts
- **Backend:** Express 4, TypeScript (`tsx`), Zod validation, PDFKit
- **Database:** PostgreSQL (Cloud SQL) with Drizzle ORM
- **Auth & Sessions:** `scrypt` password hashing, server-backed `user_sessions`, Bearer token auth (plus optional Google Sign-In via Firebase Client/Admin SDK)

## Project Structure

```text
vijayalaxmi-hospital-management-system/
├── index.html                  # HTML entry point
├── package.json                # Dependencies & scripts
├── server.ts                   # Express server + Vite dev middleware
├── tsconfig.json               # TypeScript configuration
├── vite.config.ts              # Vite build & asset configuration
├── .env.example                # Environment variable template (no secrets)
├── firebase-applet-config.example.json
└── src/
    ├── App.tsx                 # Top-level routing & auth state
    ├── main.tsx                # React mount entry
    ├── index.css               # Tailwind CSS v4 styles & theme fonts
    ├── assets/images/          # Campus photography & role avatars
    ├── components/
    │   ├── PublicHome.tsx      # Public hospital website
    │   ├── PublicHeader.tsx    # Navigation header
    │   ├── DoctorDetailModal.tsx
    │   ├── PortalWorkspace.tsx # Navy sidebar shell, global search, notifications bell
    │   ├── Reveal.tsx
    │   ├── auth/               # Split-screen login, multi-role registration, forgot password
    │   └── portal/
    │       ├── RoleDashboards.tsx           # Admin, Doctor, Nurse & Patient dashboards
    │       ├── CentralizedPatientProfile.tsx# Shared single-source EHR + Recharts trends
    │       ├── OperationsTabs.tsx           # Rooms & Beds, Pharmacy, Departments, Notifications
    │       ├── PatientsTab.tsx
    │       ├── DoctorsTab.tsx
    │       ├── StaffApprovalsTab.tsx
    │       ├── AppointmentsTab.tsx
    │       ├── ConsultationsTab.tsx
    │       ├── PrescriptionsTab.tsx
    │       ├── BillingTab.tsx
    │       ├── AdminOpsTab.tsx              # Reports, Users, Audit Logs, Settings & ZIP export
    │       └── Avatar.tsx
    ├── db/
    │   ├── drizzle.config.ts   # Drizzle Kit configuration
    │   ├── index.ts            # PostgreSQL pool & Drizzle client
    │   ├── schema.ts           # Full relational schema & enums
    │   └── seed.ts             # Initial hospital seed data
    ├── lib/
    │   ├── authCrypto.ts       # Password hashing & token helpers
    │   ├── firebase.ts         # Client auth & authenticated fetch helper
    │   ├── firebase-admin.ts   # Server Firebase Admin verification
    │   ├── hospitalRules.ts    # Pure BMI, ID, slot, billing & transition logic
    │   └── hospitalRules.test.ts # Unit tests (node:test)
    ├── middleware/
    │   └── auth.ts             # Session verification & RBAC middleware
    ├── routes/
    │   ├── authRoutes.ts       # Login, registration, password reset, demo accounts
    │   ├── publicRoutes.ts     # Public departments, doctors, slots & settings
    │   ├── clinicalRoutes.ts   # Patients, appointments, consultations, prescriptions
    │   ├── ehrRoutes.ts        # Centralized EHR, vitals, conditions, meds, reports, rooms, analytics
    │   ├── billingRoutes.ts    # Invoices, offline payments, concessions & PDFs
    │   └── adminRoutes.ts      # Approvals, users, audit logs, reports, ZIP export
    ├── services/
    │   ├── auditService.ts     # Immutable audit logging
    │   └── pdfService.ts       # PDF prescriptions, invoices, receipts & medical summaries
    └── types/
        └── hospital.ts         # Shared TypeScript interfaces & formatters
```

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your PostgreSQL connection settings, `APP_URL`, and optional Firebase / Gemini keys. Do **not** commit `.env`.

   If using Google Sign-In, copy `firebase-applet-config.example.json` to `firebase-applet-config.json` and populate your Firebase web app config.

3. **Run unit tests**
   ```bash
   npx tsx --test src/lib/hospitalRules.test.ts
   ```

4. **Development server**
   ```bash
   npm run dev
   ```
   Opens on `http://localhost:3000`.

5. **Type-check & production build**
   ```bash
   npm run lint
   npm run build
   npm start
   ```

## Security & Demo Accounts

- Demo accounts are **strictly disabled** when `NODE_ENV=production` or `ENABLE_DEMO_ACCOUNTS=false`.
- Session tokens are kept in memory on the client (never stored in `localStorage` or `sessionStorage`).
- Only verified, approved doctors may mark medical conditions as `resolved`.
- Illustrative historical EHR trend data is seeded exclusively for demo patient `P008` and tagged with a visible **Demonstration Data** badge.
