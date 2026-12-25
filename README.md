# Chronotek Virtual Office

Source: [https://github.com/Chrono-Tek/chronotek-virtual-office](https://github.com/Chrono-Tek/chronotek-virtual-office)

Chronotek Virtual Office is an open-source, read-only `agent.read` starter that reimagines Chronotek Pro live field operations as a monitorable **Virtual Operations Office**. Every Chronotek job becomes an office room labeled with its job name, so the floor works for 100% of jobs, including unmapped sites with no latitude or longitude.

The app never writes back to Chronotek. It is meant for customers, administrators, and supervisors who want a calm live view of crews, travel, breaks, and exceptions.

## What you can do

- **Today-only job offices** for jobs that are active now, missed today, upcoming today, or completed today, with illustrated rooms, people at desks, emerald staffed glow, amber upcoming clocks, crimson missed-shift / `*Open Schedule` alerts, and dimmed checkmark rooms for completed work
- **Team Wings** and a **Building Overview** that scales to large accounts, plus **All Today / Active Now / Upcoming / Done Today** filter chips. Empty wings with no jobs today stay hidden unless selected
- **Travel Fleet Bay** with employees on a travel timecard and cyan arrows to the destination office or wing
- **Break Room** for employees currently on an open meal or rest break, plus **Lobby / On-Deck** and **Off-Site / GPS Drift** zones beside the job floor. Break-compliance findings stay in the Action Queue
- **Command Mode** with an urgency-sorted Action Queue, workday scrubber, legend, and a four-stop first-time walkthrough
- **Wallboard Mode** for a clean TV view with live KPI counters
- **Dual themes**: Tactile 3D / Glass (default) and Pixel HQ (32-bit), persisted in `localStorage`
- **Privacy-by-design BFF** that strips financial, phone, payroll, address, UUID, and raw coordinate detail before anything reaches the browser

Until you sign in, the office shows clearly labeled sample operations so the floor can be explored immediately.

## Architecture

- **Next.js App Router** serves the Virtual Office and the backend-for-frontend routes
- **OAuth 2.0 Device Authorization Grant** is the primary sign-in, so the app works on any `*.apps.grok.bot` URL and inside Grok's embedded browser with zero redirect-URI setup
- **PKCE** remains available as a secondary browser-redirect option
- Chronotek tokens stay in an encrypted server-side session. The browser only stores a tiny `SameSite=None; Secure; Partitioned` HttpOnly session-ID cookie
- **BFF routes** call Chronotek MCP at [https://admin.mychronotek.com/mcp](https://admin.mychronotek.com/mcp), apply tiered caching (45s Live / 10m Warm / 45m Cold / on-demand Inspector), run six server-side CEP detectors, and return a privacy-stripped office snapshot

## Local setup

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sample operations load without a Chronotek session. A live session needs Device Code or PKCE against Chronotek Pro.

Useful scripts:

```bash
npm test
npm run typecheck
npm run build
```

## Chronotek Pro MCP setup

1. Sign in with **Device Code**. Approve the code at the Chronotek verification URL.
2. The app requests read-only `agent.read` plus `offline_access` for the MCP resource `https://admin.mychronotek.com/mcp`.
3. Authorization runs against `https://auth.mychronotek.com`.
4. The default public client is `chronotek-grok`. Override it with `CHRONOTEK_OAUTH_CLIENT_ID` if your deployment uses another client.

## Environment variables

Copy `.env.example` if you want a local starting point. None of these values are required for the sample office to boot, and none of them should contain a real secret in git.

| Variable | Required | Example | Purpose |
| --- | --- | --- | --- |
| `APP_ORIGIN` | Optional | `https://your-app.example.com` | Public origin when host headers are rewritten to an internal address |
| `CHRONOTEK_OAUTH_CLIENT_ID` | Optional | `chronotek-grok` | OAuth client ID. Defaults to the public client `chronotek-grok`. Set to `cimd` to use this app’s published metadata document |
| `TOKEN_ENCRYPTION_KEY` | Optional | `replace-with-32-byte-local-dev-key` | Key material for the encrypted server-side session payload. When unset, the server derives a deployment-wide key from stable environment values |
| `SESSION_STORE_DIR` | Optional | `/tmp/chronotek-virtual-office-sessions` | Directory for encrypted session files. Defaults to `chronotek-virtual-office-sessions` under the OS temp directory |

Published hosts may also inject a public hostname such as `VITE_PUBLIC_HOSTNAME`. Do not commit `.env` files.

## Customize with your AI agent

Fork this starter and ask your AI agent to adapt it for your Chronotek company. Good first requests:

- Rename wings or Action Queue wording for your supervisors
- Add a company-specific detector on top of the existing CEP rules
- Restyle Tactile 3D or Pixel HQ while keeping the read-only `agent.read` boundary
- Keep privacy stripping in the BFF so names, pay, phones, addresses, and raw GPS never leak into the browser

Keep the Chronotek session server-side, keep the office read-only, and treat this repo as a starting point rather than a payroll or dispatch system.
