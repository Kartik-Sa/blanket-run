# Blanket Run — Real-Time Winter Donation & Shelter Relief Coordinator

100% local open-source AWS serverless stack using **Docker**, **AWS SAM CLI (`nodejs24.x` ESM)**, **HTTP API Gateway**, **Amazon DynamoDB Local**, and **React + Vite + TypeScript + Tailwind CSS**. No AWS account required.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for architecture details and API contracts.

## Quickstart

### 1. Start Amazon DynamoDB Local
```bash
docker compose up -d
```

### 2. Install Backend Dependencies & Seed Local Tables
```bash
cd backend
npm install
node scripts/init-local-db.mjs
```

### 3. Build & Run Local AWS SAM API
```bash
cd backend
sam build
sam local start-api --docker-network blanket-run-net --port 3001 --warm-containers EAGER
```

### 4. Start Frontend Dashboard
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 5. Test Double-Claim Race Condition (CLI)
With SAM API running on `http://localhost:3001`:
```bash
cd backend
node scripts/test-race-condition.mjs
```
Or click **Simulate Double-Claim** in the top bar of the UI.
