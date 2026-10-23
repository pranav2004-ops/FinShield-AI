# FinShield-AI Backend Server

Decoupled service providing Neon Database persistence and secure server-side API proxying for AML intelligence operations.

## Setup Instructions

1. Install dependencies:
   ```bash
   cd backend
   npm install
   ```

2. Configure environment:
   ```bash
   cp .env.example .env
   ```
   Add your `DATABASE_URL` from the [Neon Console](https://console.neon.tech).

3. Start server:
   ```bash
   npm run dev
   ```
   Service will be active on `http://localhost:3001`.

