# IRON HOUSE — Gym Management System

A management system for a gym in Egypt: members and subscriptions,
personal-training packages, group classes, attendance, payments, trainer
commissions, and daily reports. The interface works in Arabic (RTL) and
English (LTR).

**Live site:** https://gym-management-delta-tan.vercel.app

![IRON HOUSE home page](https://gym-management-delta-tan.vercel.app/images/readme-home.jpg)

## How it works

Gym membership and personal training are separate products. A member can
train on their own with a membership, or add a personal-training package
(4, 8, or 12 sessions) with a specific coach. Personal-training sessions
can only be used while the gym membership is active and fully paid.

## Features

- **Public site:** plans, trainers, personal training, and group classes
  with live prices and available spots; sign up and pay online
- **Admin / reception:** member registration and renewal in one screen,
  attendance by QR code or manual code, payments and refunds, trainer
  commissions and payouts, day-closing reports, and an audit log
- **Trainer:** assigned clients, weekly availability, session schedule,
  and commission earnings
- **Member:** membership status and remaining days, entry QR code,
  personal-training sessions, class booking, payments and receipts

Rules enforced across the system: a membership activates only when fully
paid; a personal-training session is deducted on completion, late
cancellation (under 12 hours), or no-show, and cancelling earlier returns
the credit; a trainer commission is created once, when the session
completes; expired or suspended members cannot check in.

## Tech stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript (REST API)
- **Database:** PostgreSQL with Prisma ORM
- **Auth:** server-side sessions with HttpOnly cookies and CSRF protection
- **Validation:** Zod on the frontend and backend
- **Tests:** Vitest and Supertest against a real PostgreSQL database
  (62 backend tests)
- **Hosting:** Vercel for the frontend and API, Neon for PostgreSQL

Online checkout currently runs in sandbox mode; connecting a live payment
gateway is the next step.

## Run locally

Prerequisites: Node.js 20+ and PostgreSQL (a Docker Compose file is
included).

```bash
docker compose up -d

cd backend
cp .env.example .env
npm install
npx prisma migrate dev
npm run db:seed
npm run dev

cd ../frontend
npm install
npm run dev
```

## Project structure

```
frontend/   Next.js app: public site and admin/trainer/member dashboards
backend/    Express API: routes by role, business rules in services
docs/       Requirements, database design, and API contract
```
