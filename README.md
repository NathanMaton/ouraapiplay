# Health Lab (`ouraapiplay`)

Personal health data hub that unites **Whoop**, **Oura Ring**, **daily energy check-ins**, **N=1 experiments**, and an **AI Health & Experiment Coach** — with an extensible data model ready for passive workspace camera feeds.

> Original Python Oura/Garmin alert scripts are preserved under `legacy/`.

## Features
- **Whoop API v2 Integration**: OAuth 2.0 (with `offline` refresh), direct access token connect, and `physiological_cycles.csv` export import (Recovery %, HRV, Resting HR, Strain, Sleep).
- **Oura API v2 Integration**: Instant Personal Access Token connect + OAuth 2.0 support (Readiness, Sleep Score, Activity Score, HRV, Resting HR, Sleep duration).
- **Unified Extensible Data Model (`supabase/migrations/001_health_lab_schema.sql`)**:
  - `hl_sources` & server-only AES-256-GCM encrypted `hl_source_credentials`
  - `hl_observations` (unified time-series across wearables, manual check-ins, and future passive camera/environment sensors)
  - `hl_media_events` + `POST /api/ingest/passive` (ready for Phase 2 workspace camera feeds)
  - `hl_experiments`, `hl_experiment_logs`, `hl_chat_messages` (all RLS-protected)
- **N=1 Experiment Tracker**: Automatic Before/Baseline vs During/Adhered metric delta calculations across Whoop, Oura, and subjective energy.
- **AI Health & Experiment Coach**: Conversational chat grounded in your last 14 days of biometrics, active experiments, and passive events via Vercel AI Gateway.

## Local Development
```bash
npm install
cp .env.example .env.local
# Fill in Supabase keys & APP_ENCRYPTION_SECRET
npm run dev
```

## Checks
```bash
npm run typecheck
npm test
npm run build
```
