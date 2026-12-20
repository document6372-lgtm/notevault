# Setup Guide

## Prerequisites

- **Node.js** 20+ (tested on v25.8.1)
- **npm** 10+ (tested on 11.11.0)
- **Git**

## Installation

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
3. Configure `VITE_GOOGLE_CLIENT_ID` in `.env` (see [GOOGLE_CLOUD_SETUP.md](./GOOGLE_CLOUD_SETUP.md)).
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Run tests:
   ```bash
   npm test
   ```
6. Build for production:
   ```bash
   npm run build
   ```
