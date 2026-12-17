# Blanket Run — System Architecture

> **Real-Time Winter Donation & Shelter Relief Coordinator**
> 100% local open-source AWS serverless stack using Docker, AWS SAM CLI (`nodejs24.x` ESM), HTTP API Gateway, and Amazon DynamoDB Local — **no AWS account or credentials required**.

---

## 1. High-Level Overview

Blanket Run coordinates winter relief inventory (blankets, thermals, winter jackets, sleeping mats) in real time across three zero-auth operational roles:

1. **Overview & Runner** — Volunteer runners view critical shelter shortages, claim stock from a collection hub for a specific shelter, update delivery status (`CLAIMED` → `PICKED_UP` → `DELIVERED`), release uncompleted claims (`RELEASED`), or redirect in-transit supplies if a shelter reaches capacity.
2. **Collection Point** — Hub volunteers track on-hand stock, log incoming public donations, and monitor outbound pickups.
3. **Shelter Coordinator** — Shelter managers update needed quantities, escalate urgency (`CRITICAL` / `NEEDED_TODAY` / `FULFILLED`), monitor inbound runner claims, and flag active claims for redirect (`needsRedirect`) when needs change.

---

## 2. Local Runtime Topology

```text
+-------------------------------------------------------------------+
| Host Machine (Windows / macOS / Linux)                            |
|                                                                   |
|  +---------------------------+      HTTP (localhost:3001)         |
|  | Frontend (React + Vite)   | ----------------------------+      |
|  | http://localhost:5173     |                             |      |
|  +---------------------------+                             v      |
|                                            +--------------------+ |
|  +---------------------------+             | AWS SAM CLI        | |
|  | Seed Script               |             | sam local          | |
|  | init-local-db.mjs         |             | start-api          | |
|  +-------------+-------------+             | :3001              | |
|                |                           +---------+----------+ |
|                | HTTP (localhost:8000)               |            |
+----------------|-------------------------------------|------------+
                 |                                     |
                 v                                     v
+----------------|-------------------------------------|------------+
| Docker Network: blanket-run-net                      |            |
|                                                      |            |
|  +---------------------------------------------------+---------+  |
|  | Container: dynamodb-local                                   |  |
|  | Image: amazon/dynamodb-local:latest                         |  |
|  | Cmd: -jar DynamoDBLocal.jar -sharedDb -inMemory             |  |
|  | Host Port: 8000  |  Internal DNS: http://dynamodb-local:8000|  |
|  +-------------------------------------------------------------+  |
+-------------------------------------------------------------------+
```

### Networking Notes
- **Host → DynamoDB Local**: `backend/scripts/init-local-db.mjs` runs on the host and connects to `http://localhost:8000`.
- **SAM Lambda Containers → DynamoDB Local**: `sam local start-api --docker-network blanket-run-net --port 3001` attaches ephemeral `nodejs24.x` Lambda containers to the explicit `blanket-run-net` Docker bridge network. Inside those containers, `localhost` refers to the Lambda container itself, so Lambdas resolve DynamoDB Local via Docker DNS at `http://dynamodb-local:8000`.
- **Environment Switching**: Every AWS SDK v3 client checks `process.env.DYNAMODB_ENDPOINT` or `process.env.AWS_SAM_LOCAL === "true"`. When running locally, it configures `endpoint: "http://dynamodb-local:8000"` (or `DYNAMODB_ENDPOINT`), `region: "ap-south-1"`, and dummy credentials (`accessKeyId: "local"`, `secretAccessKey: "local"`). When deployed to AWS, those overrides are absent and standard IAM execution role credentials apply.

---

## 3. Monorepo Structure

```text
blanket-run/
├── docker-compose.yml              # DynamoDB Local + explicit blanket-run-net network
├── docs/
│   └── ARCHITECTURE.md             # System architecture and contracts (this file)
├── backend/
│   ├── template.yaml               # AWS SAM template (HttpApi, 4 Lambdas, 3 DDB tables)
│   ├── package.json                # ESM ("type": "module") + AWS SDK v3 deps
│   ├── .samignore                  # Excludes scripts/docs from SAM build artifacts
│   ├── scripts/
│   │   └── init-local-db.mjs       # Idempotent table creation + Indian winter demo seed
│   └── src/
│       ├── lib/
│       │   ├── dynamo.mjs          # DynamoDBClient + DynamoDBDocumentClient factory
│       │   └── http.mjs            # JSON responses, error helpers, request body parser
│       └── handlers/
│           ├── overview.mjs        # GET /overview (aggregated board snapshot)
│           ├── collectionPoints.mjs# GET/POST /collection-points, PATCH /collection-points/{pointId}
│           ├── shelters.mjs        # GET/POST /shelters, PATCH /shelters/{shelterId}
│           └── claims.mjs          # GET/POST /claims, PATCH /claims/{claimId}
└── frontend/
    ├── .env.example                # VITE_API_URL=http://localhost:3001
    ├── index.html
    ├── package.json                # React, Vite, TypeScript, Tailwind CSS
    └── src/
        ├── api/client.ts           # Typed HTTP API client targeting VITE_API_URL
        ├── types/domain.ts         # Shared TypeScript interfaces & status enums
        ├── components/             # Top role switcher, KPI bar, cards, modals
        └── views/                  # OverviewRunnerView, CollectionPointView, ShelterCoordinatorView
```

---

## 4. Data Model (Amazon DynamoDB)

All 3 tables use `BillingMode: PAY_PER_REQUEST` with single-attribute partition keys for simple, predictable local & cloud behavior.

### 4.1 `CollectionPoints`
- **Partition Key**: `pointId` (`S`)
- **Attributes**:
  - `pointId` (`string`): Unique slug/UUID (e.g., `"cp-sector-17-hub"`)
  - `name` (`string`): Display name (e.g., `"Sector 17 Hub"`)
  - `area` (`string`): Locality/zone (e.g., `"Sector 17 Plaza, Chandigarh"`)
  - `itemType` (`string`): Primary relief item (e.g., `"Heavy Wool Blankets"`, `"Thermal Kits"`, `"Winter Jackets"`)
  - `availableQty` (`number`): Unclaimed units currently on hand (`>= 0`)
  - `updatedAt` (`string`): ISO-8601 timestamp

### 4.2 `Shelters`
- **Partition Key**: `shelterId` (`S`)
- **Attributes**:
  - `shelterId` (`string`): Unique slug/UUID (e.g., `"sh-civil-hospital"`)
  - `name` (`string`): Shelter name (e.g., `"Civil Hospital Night Shelter"`)
  - `area` (`string`): Locality/landmark
  - `itemType` (`string`): Needed relief item type
  - `neededQty` (`number`): Total target quantity needed (`>= 0`)
  - `fulfilledQty` (`number`): Units delivered so far (`>= 0`)
  - `urgency` (`"CRITICAL" | "NEEDED_TODAY" | "FULFILLED"`): Priority tier
  - `updatedAt` (`string`): ISO-8601 timestamp

### 4.3 `Claims`
- **Partition Key**: `claimId` (`S`)
- **Attributes**:
  - `claimId` (`string`): Unique ID (e.g., `"clm-<timestamp>-<rand>"`)
  - `pointId` (`string`): Source `CollectionPoints.pointId`
  - `pointName` (`string`): Denormalized hub name for fast rendering
  - `itemType` (`string`): Item type carried
  - `shelterId` (`string`): Destination `Shelters.shelterId`
  - `shelterName` (`string`): Denormalized shelter name
  - `volunteerName` (`string`): Runner display name
  - `qty` (`number`): Claimed quantity (`> 0`)
  - `status` (`"CLAIMED" | "PICKED_UP" | "DELIVERED" | "RELEASED"`): Delivery lifecycle state
  - `needsRedirect` (`boolean`): True when shelter capacity/needs changed mid-run
  - `redirectReason` (`string`): Human-readable explanation for redirect
  - `createdAt` (`string`): ISO-8601 timestamp
  - `updatedAt` (`string`): ISO-8601 timestamp

---

## 5. API Contract (`AWS::Serverless::HttpApi`)

CORS is configured at the `AWS::Serverless::HttpApi` level:
- `AllowOrigins: ['*']`
- `AllowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS']`
- `AllowHeaders: ['Content-Type']`

| Method & Path | Handler | Purpose |
| :--- | :--- | :--- |
| `GET /overview` | `overview.mjs` | Parallel scan of `CollectionPoints`, `Shelters`, `Claims` + computed summary metrics for live polling. |
| `GET /collection-points` | `collectionPoints.mjs` | List all collection points. |
| `POST /collection-points` | `collectionPoints.mjs` | Register a new collection point. |
| `PATCH /collection-points/{pointId}` | `collectionPoints.mjs` | Restock (`deltaQty`) or set `availableQty` / metadata. |
| `GET /shelters` | `shelters.mjs` | List all shelters. |
| `POST /shelters` | `shelters.mjs` | Register a new shelter. |
| `PATCH /shelters/{shelterId}` | `shelters.mjs` | Update `neededQty`, `urgency`, or `itemType`. Auto-flags active claims with `needsRedirect` if marked `FULFILLED`. |
| `GET /claims` | `claims.mjs` | List all claims sorted newest-first. |
| `POST /claims` | `claims.mjs` | Atomically reserve `qty` from `CollectionPoints` (`availableQty >= qty`) and insert a `CLAIMED` record via `TransactWriteCommand`. |
| `PATCH /claims/{claimId}` | `claims.mjs` | Advance or modify a claim (`PICKED_UP`, `DELIVERED`, `RELEASED`, `FLAG_REDIRECT`, or `REDIRECT`). |

---

## 6. Claim Lifecycle & Transactional Consistency

```text
                    +--------------------+
                    |  POST /claims      |
                    |  (TransactWrite:   |
                    |  hub.qty -= qty)   |
                    +---------+----------+
                              |
                              v
                       [   CLAIMED   ] -------------------+
                              |                           |
                              | PATCH (PICKED_UP)         | PATCH (RELEASED)
                              v                           | (TransactWrite:
                       [  PICKED_UP  ] -------------------+  hub.qty += qty)
                              |                           |
                              | PATCH (DELIVERED)         v
                              v                    [  RELEASED  ]
                       [  DELIVERED  ]
                       (TransactWrite:
                        shelter.fulfilledQty += qty;
                        auto-update urgency to FULFILLED
                        if fulfilledQty >= neededQty)
```

### Key Concurrency Guarantees
1. **Preventing Double-Claims**: `POST /claims` executes a DynamoDB `TransactWriteCommand` with `ConditionExpression: "availableQty >= :qty"` on `CollectionPoints`. Concurrent runners cannot claim more stock than exists.
2. **Safe Returns (`RELEASED`)**: Releasing a `CLAIMED` or `PICKED_UP` run uses `TransactWriteCommand` checking `status IN (CLAIMED, PICKED_UP)` and atomically restores `qty` to `CollectionPoints.availableQty`.
3. **Atomic Delivery Accounting (`DELIVERED`)**: Marking a run `DELIVERED` uses `TransactWriteCommand` checking `status = :pickedUp` (or `CLAIMED`) and atomically increments `Shelters.fulfilledQty`, updating `urgency` to `"FULFILLED"` once `fulfilledQty >= neededQty`.
4. **Mid-Run Redirects**: If a shelter transitions to `FULFILLED` (either via delivery or coordinator action) or a coordinator flags an active claim, `needsRedirect` is set to `true` with `redirectReason`. Runners can reassign (`REDIRECT`) the claim to an open shelter without losing custody of the physical blankets.

---

## 7. Seed Data (Indian Winter Demo Scenario)

`backend/scripts/init-local-db.mjs` creates any missing tables on `http://localhost:8000` and seeds initial records when tables are empty:

- **Collection Points**:
  - `Sector 17 Hub` — Heavy Wool Blankets (initial stock ready for dispatch)
  - `PGI Sector 12 Relief Desk` — Thermal Kits
  - `Industrial Area Phase-1 Depot` — Quilted Winter Jackets
- **Shelters**:
  - `Civil Hospital Night Shelter` — Heavy Wool Blankets (`CRITICAL`)
  - `ISBT Rain Basera` — Heavy Wool Blankets (`CRITICAL`)
  - `Railway Station Shelter` — Thermal Kits (`NEEDED_TODAY`)
  - `Sector 22 Community Hall` — Quilted Winter Jackets (`NEEDED_TODAY`)
- **Sample Claims**:
  - Initial sample claims demonstrating active in-transit (`PICKED_UP`) and completed (`DELIVERED`) deliveries so the Overview board is immediately informative on startup.

---

## 8. Local Runbook (Preview)

1. Start DynamoDB Local:
   ```bash
   docker compose up -d
   ```
2. Install backend dependencies & initialize local tables + seed data:
   ```bash
   cd backend && npm install && node scripts/init-local-db.mjs
   ```
3. Build & start SAM local API attached to `blanket-run-net`:
   ```bash
   cd backend && sam build && sam local start-api --docker-network blanket-run-net --port 3001
   ```
4. Start the React frontend:
   ```bash
   cd frontend && npm install && npm run dev
   ```
