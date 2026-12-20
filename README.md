# Ark Intelligence

Professional AI-driven trading intelligence dashboard for macro and technical analysis.

## Overview

Ark Intelligence is a data-dense, AI-first platform that transforms raw market data into actionable intelligence through three layers:

1. **Data Ingestion & Synthesis** - Macro feeds, technical engines, and sentiment analysis
2. **Dashboard Modules** - AI Session Briefing, Pulse Meter, Edge Factor, and specialized desks
3. **Institutional UI/UX** - Dark theme, high information density, real-time alerts

## Features

### Core Components
- **AI Session Brief**: Automated market narrative generation
- **Live Macro Feed**: Real-time news with AI sentiment scoring
- **Edge Factor**: Dynamic confidence scoring (0-100%)
- **Market Regime Detection**: Multi-timeframe analysis
- **Live Ticker**: Real-time price updates for DXY, XAUUSD, XAGUSD, US10Y

### Technical Architecture
- **Frontend**: Next.js 16 with App Router, TypeScript, Tailwind CSS
- **State Management**: Convex subscriptions for live journal data; TanStack Query for client-side API caching
- **Charts**: Lightweight Charts (TradingView) integration ready
- **Backend**: Convex for authenticated journal data and scheduled sync, with Next.js route handlers for browser and MT5 integrations
- **Real-time**: WebSocket support for live data streaming

## Getting Started

### Prerequisites
- Node.js 22.x (required for local Convex Node.js actions; Node.js 24.x is also supported)
- npm or yarn

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set up environment variables:
```bash
cp .env.local.example .env.local
```

3. Add your API keys to `.env.local`:
```env
FINNHUB_API_KEY=your_finnhub_api_key
OPENAI_API_KEY=your_openai_api_key
# ... other API keys
```

4. Start the development server:
```bash
npm run dev
```

5. Open [http://localhost:3000](http://localhost:3000) in your browser

## Project Structure

```
src/
├── app/                    # Next.js App Router
│   ├── api/               # API routes
│   │   ├── ai/           # AI processing endpoints
│   │   ├── market/       # Market data endpoints
│   │   └── news/         # News feed endpoints
│   ├── globals.css        # Global styles
│   ├── layout.tsx         # Root layout
│   └── page.tsx          # Dashboard page
├── components/
│   ├── dashboard/         # Dashboard components
│   │   ├── MainLayout.tsx
│   │   ├── Sidebar.tsx
│   │   ├── Header.tsx
│   │   ├── AISessionBrief.tsx
│   │   ├── MacroDesk.tsx
│   │   └── EdgeFactor.tsx
│   ├── charts/           # Chart components
│   └── ui/               # Reusable UI components
├── lib/
│   └── api.ts           # API utilities and helpers
├── types/
│   └── index.ts         # TypeScript type definitions
└── hooks/               # Custom React hooks
```

## Key Components

### AISessionBrief
- Generates automated market analysis using AI
- Identifies main market drivers and bias
- Provides key support/resistance levels
- Updates based on session (London/NY)

### MacroDesk
- Real-time news feed with AI sentiment analysis
- Category filtering (Macro, Fed, Economic, etc.)
- Impact scoring and asset relevance filtering
- Automatic refresh every 30 seconds

### EdgeFactor
- Radial gauge visualization for overall confidence
- Three-factor breakdown: Macro (33%), Technical (33%), Sentiment (33%)
- Signal strength indicator
- Real-time score updates

## Environment Variables

```env
# Financial Data APIs
FINNHUB_API_KEY=your_finnhub_api_key
POLYGON_API_KEY=your_polygon_api_key
ALPHA_VANTAGE_API_KEY=your_alpha_vantage_api_key
TWELVEDATA_API_KEY=your_twelvedata_api_key
COIN_GECKO_API_KEY=your_coin_gecko_api_key

# Economic Calendar & Macro Reports
FRED_API_KEY=your_fred_api_key
TRADING_ECONOMICS_API_KEY=your_trading_economics_api_key
RAPIDAPI_KEY=your_rapidapi_api_key
JBLANKED_API_KEY=your_jblanked_api_key

# News APIs
NEWS_API_KEY=your_news_api_key
RSS_FEED_URL=https://feeds.finance.yahoo.com/rss/2.0/headline

# AI/ML APIs
OPENAI_API_KEY=your_openai_api_key
ANTHROPIC_API_KEY=your_anthropic_api_key
NEXT_PUBLIC_GEMINI_API_KEY=your_gemini_api_key

# Application Settings
NODE_ENV=development
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_WS_URL=ws://localhost:3001

# Convex Deployment
CONVEX_DEPLOYMENT=your_convex_deployment
NEXT_PUBLIC_CONVEX_URL=your_convex_url
NEXT_PUBLIC_CONVEX_SITE_URL=your_convex_site_url
```

## API Setup Instructions

### Publishing the Journal Auto-Sync Spec

Run `./scripts/github-publish-spec-wizard.sh` to authenticate GitHub CLI and publish the checked-in feature spec as a `ready-for-agent` issue.

### Broker Connections and Authentication

The Journal supports up to 10 Exness Broker Accounts per user. Choose one connection method for each account:

- **Exness Trading API** — read-only account/history access, synced automatically every five minutes. The API key ID and Ed25519 private key are entered in Settings; Ark uses the standard Exness HTTPS DNS gateway. The Exness platform account ID is currently required because API requests are account-scoped. The account must be an Exness server account rather than an MT5-only investor account. Provider history limits apply; the app does not place or modify trades.
- **MT5 Investor Access** — the investor password remains in the user's MT5 terminal and is never sent to Ark. A hosted Expert Advisor polls for manual update requests every 60 seconds and sends history using a revocable per-account token. The token is shown once and only its hash is stored.
- **CSV Import** — remains a separate manual import source.

When switching a Broker Account to a different source or login, select the intended account and confirm replacement. Imported broker records are cleared; Journal Annotations are retained. Numeric account IDs from different sources are never matched automatically. MT5 history can be imported in full or limited to the last 30 days; full history is selected by default. A manual MT5 update times out in the UI after 120 seconds and can be retried.

#### Convex Auth setup

The app uses Convex Auth email/password and passwordless email links. Configure these environment variables on the active Convex deployment (local development and production have separate values):

- `RESEND_API_KEY` — Resend API key used to deliver verification, magic-link, and recovery emails.
- `SENDER_EMAIL` — sender address on a domain verified with Resend.
- `SITE_URL` — recommended; the public app origin used for authentication links.
- `INITIAL_OWNER_EMAIL` — verified email address authorized to migrate existing `"user-1"` journal data and complete initial setup.
- `EXNESS_CREDENTIALS_ENCRYPTION_KEY` — required only for Exness API connections; a 32-byte key encoded as hex or base64.

Set the required values with `npx convex env set NAME "value"` for the selected deployment. Do not put secret values in source control or expose them through `NEXT_PUBLIC_` variables. Keep the Exness encryption key backed up securely: existing encrypted credentials cannot be decrypted without the original key.

For example, generate a fresh Exness encryption key with:

```bash
node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64"))'
```

The configured initial owner must sign up and verify `INITIAL_OWNER_EMAIL`, then complete the setup flow. Protected Journal and Broker Account functions remain unavailable until legacy migration is complete. Regular users should sign up after that setup has finished.

#### MT5 Investor setup

1. In Settings, configure an MT5 account and copy its one-time sync token into the EA's `SyncToken` input. Copy the displayed hosted endpoint into `SyncEndpoint`.
2. On the Mac, run MT5 under Wine. Sign in to the terminal with the investor password, open **File → Open Data Folder**, place [`ArkJournalSync.mq5`](./public/mt5/ArkJournalSync.mq5) in `MQL5/Experts`, then compile it with MetaEditor.
3. Allow the hosted endpoint's domain under **Tools → Options → Expert Advisors → Allow WebRequest for listed URL**. Attach the EA to a chart and keep MT5 running.
4. Request **Update now** in Settings. The EA polls at 60-second intervals and uploads account history in batches.

The EA must be compiled with MetaEditor on the user's MT5 installation; this project does not include MetaEditor. Disconnecting an account revokes its token; rotating the token also invalidates the previously issued value.

#### Exness Trading API setup

1. In Exness Key Management, create a Trading API key for the intended Exness platform account. Use Trading: Read-only (Partnership: Read-only may also be present); do not use a Partnership-only or Transfers key. Copy the API key ID, Ed25519 private key, and account ID.
2. Set `EXNESS_CREDENTIALS_ENCRYPTION_KEY` in the active Convex deployment.
3. In Settings, choose **Exness Trading API**, enter those values, and connect. Successful background syncs run every five minutes; use **Sync now** for a manual refresh.

Credentials are encrypted before storage. The DNS gateway and discovered Access Point must use HTTPS Exness domains.

### Required APIs for Full Functionality

1. **Finnhub** (Prices, Forex, Crypto)
   - Register at: https://finnhub.io
   - Free tier: 60 calls/min
   - Provides: Forex, metals, and crypto quotes. Without this key, the dashboard uses available Yahoo Finance quotes and marks the price data as partial.

2. **FRED** (Economic Data)
   - Register at: https://fred.stlouisfed.org/docs/api/api_key.html
   - Completely free
   - Required for: Economic reports (CPI, GDP, Employment, etc.)

3. **NewsAPI** (News Feed)
   - Register at: https://newsapi.org
   - Free tier: 100 requests/day (dev only)
   - Required for: Macro news feed with deduplication

4. **OpenAI** (AI Session Brief)
   - Register at: https://platform.openai.com
   - Required for: AI-generated market briefs with real context
   - Optional: Falls back to mock data if not provided

### Optional APIs

- **Polygon.io** (Stocks, Options) - Free tier available
- **Alpha Vantage** (Alternative data source)
- **Trading Economics** (Additional economic data)
- **CoinGecko** (Crypto data)

## Development

### Adding New Features

1. Create components in appropriate directories
2. Add TypeScript types in `src/types/index.ts`
3. Update API routes in `src/app/api/`
4. Test with mock data first, then integrate real APIs

### Styling Guidelines

- Use Tailwind CSS classes
- Follow zinc color palette theme
- Maintain high information density
- Use JetBrains Mono for all numerical data
- Ensure responsive design

## Production Deployment

### Build
```bash
npm run build
```

### Environment Setup
- Set all required environment variables
- Configure WebSocket endpoints
- Set up monitoring and logging
- Configure rate limiting for APIs
