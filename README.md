# RPS NEON ARENA — Full-Stack Edition

Futuristic **Rock Paper Scissors** game upgraded with **Node.js + Express + Supabase Auth & Postgres** user accounts, personalized dashboards, achievements, account management, and a global leaderboard.

## Features
- **Existing Game Preserved 100%:** Dark neon glassmorphism UI, Dark/Light theme, SFX mute toggle, Player vs Computer (fair Web Crypto RNG), Two Player same-device mode, `3-2-1-GO!` countdown, **Center Move Duel animation** (`SMASH!`, `SNIP!`, `WRAP!`, `CLASH!`), Best of 3 / 5 / 10, scoreboard, last-12 match history, and Guest play via `localStorage`.
- **Authentication Portal:** Login with username or email, show/hide password, Remember Me, Forgot Password, Registration with password strength meter & Terms checkbox, and duplicate username/email protection.
- **Personalized Dashboard:** Welcome banner, avatar selector (12 neon avatars), individual user stats, streaks, and **10 unlockable Achievements**.
- **Account Management:** Edit username & full name, update avatar, change password (requires current password), log out, and permanently delete account with confirmation.
- **Global Leaderboard:** Safe public ranking (`Rank`, `Avatar`, `Username`, `Total Wins`, `Win %`, `Matches`, `Best Streak`) with emails kept strictly private.
- **Security:** Supabase Auth password hashing, `HttpOnly; SameSite=Lax` cookies, server-side JWT verification, CSRF origin check, Helmet headers, rate limiting, `service_role` key kept strictly on the backend, RLS enabled on all Supabase tables, and server-side match outcome & achievement calculation.

## Setup Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Supabase
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard and run [supabase/schema.sql](supabase/schema.sql).
3. Go to **Project Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY`
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY`

### 3. Create `.env`
Copy `.env.example` to `.env` and fill in your credentials:
```bash
cp .env.example .env
```
> **Security Note:** Never commit `.env` or expose `SUPABASE_SERVICE_ROLE_KEY` in frontend files.

### 4. Run the Server
```bash
npm start
```
Then open `http://localhost:3000`.

### 5. Run Automated API & Security Tests
```bash
npm test
```
Runs all registration, validation, duplicate check, login, session persistence, data isolation, leaderboard privacy, password change, logout, and account deletion tests against an isolated in-memory stub.
