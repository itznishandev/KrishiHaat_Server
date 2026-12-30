# KrishiHaat — Farm-to-Home Harvest Pre-Order Platform (Server)

Modular **Express.js + Mongoose + BetterAuth + SSLCommerz + Google Gemini AI** backend REST API for **KrishiHaat**, connecting verified Bangladeshi farmer cooperatives directly with urban households for upcoming seasonal harvests.

- **Server Repository**: [https://github.com/itznishandev/KrishiHaat_Server](https://github.com/itznishandev/KrishiHaat_Server)
- **Client Repository**: [https://github.com/itznishandev/KrishiHaat_Client](https://github.com/itznishandev/KrishiHaat_Client)
- **Live Site URL**: [https://krishihaatclient.vercel.app](https://krishihaatclient.vercel.app)
- **Live Server API URL**: [https://krishi-haat-server-seven.vercel.app](https://krishi-haat-server-seven.vercel.app)

---

## Test Credentials (Seeded Accounts)

| Role | Email | Password | Details |
| --- | --- | --- | --- |
| **Admin** | `admin@krishihaat.com` | `AdminPass123` | Full Crop CRUD, Operator Verification, Analytics |
| **Verified Operator** | `operator@krishihaat.com` | `OperatorPass123` | Barind Orchard Collective (Rajshahi, Verified) |
| **Verified Operator 2** | `operator2@krishihaat.com` | `OperatorPass123` | Sundarbans Mouali & Agro Co-op (Satkhira, Verified) |
| **Unverified Operator** | `pending.operator@krishihaat.com` | `OperatorPass123` | Haor Fresh Fishery Cooperative (Awaiting Admin Verification) |
| **User (Buyer)** | `buyer@krishihaat.com` | `BuyerPass123` | Pre-orders, SSLCommerz Payments, Invoices, Reviews |

---

## Modular Architecture (Module 57 Pattern)

```text
src/
├── app.js                         # Express app, CORS, conditional body parser, route mounts
├── config/
│   ├── env.js                     # Environment configuration & dynamic origin helpers
│   ├── db.js                      # Cached Mongoose & MongoClient connections
│   └── betterAuth.js              # BetterAuth MongoDB adapter + additionalFields
├── constants/
│   └── districts.js               # All 64 Bangladesh districts & 6 crop categories
├── middlewares/
│   ├── auth.middleware.js         # verifyToken, verifyUser, verifyOperator, verifyVerifiedOperator, verifyAdmin
│   └── error.middleware.js        # Centralized error formatting & 404 handler
├── modules/
│   ├── auth/                      # Registration, login, BetterAuth OAuth sync, /me
│   ├── user/                      # Mongoose User model ('user' collection), profile, admin users, aggregation stats
│   ├── crop/                      # Mongoose Crop model ('crops' collection) & Admin CRUD with active-batch guard
│   ├── batch/                     # Mongoose Batch model ('batches' collection), search/filter/sort/pagination, status cascade
│   ├── order/                     # Mongoose Order model ('orders' collection), server-side pricing, buyer reviews
│   ├── payment/                   # Mongoose Payment model ('payments' collection), SSLCommerz & atomic Challenge 4 guard
│   └── ai/                        # Server-only Google Gemini AI Harvest Assistant, Storage/Recipe Tips & Operator Pricing Advisor
└── seed/
    └── seedKrishiHaat.js          # Idempotent & CLI seed script (7 users, 10 crops, 15 batches, 9 orders/payments)
```

---

## Key Features & Challenge Implementations

1. **5-Collection Mongoose Data Model**:
   - `user` (shared seamlessly with BetterAuth `additionalFields`), `crops`, `batches`, `orders`, `payments`.
2. **Challenge 1 — Server-Side Search, Filter & Sort (`GET /api/batches`)**:
   - Escaped case-insensitive MongoDB `$regex` across `title` and `cropName`, exact filtering by `category` and `district`, and server sorting (`price-asc`, `price-desc`, `harvest-asc`, `newest`).
3. **Challenge 2 — JWT & Role-Based Middlewares**:
   - `verifyToken` decodes `Authorization: Bearer <token>` and hydrates the live user from MongoDB (`req.user`), returning `401` on invalid/missing tokens.
   - `verifyUser`, `verifyOperator`, `verifyVerifiedOperator`, and `verifyAdmin` enforce strict RBAC (`403 Forbidden`) and filter all queries by `req.user.email`.
4. **Challenge 3 — Server-Side Pagination (`GET /api/batches`)**:
   - Paginates 9 open batches per page (`skip((page - 1) * limit).limit(limit)`) alongside `countDocuments(query)`, returning `{ batches, total, page, totalPages }`.
5. **Challenge 4 — Atomic No-Overselling (`POST /api/payment/success`)**:
   - Validates transactions server-to-server with SSLCommerz Validation API (`val_id`), records the `VALID` transaction, and executes a single atomic conditional update:
     ```js
     Batch.findOneAndUpdate(
       { _id: order.batchId, status: "open", availableKg: { $gte: order.quantityKg } },
       { $inc: { availableKg: -order.quantityKg } },
       { new: true }
     );
     ```
   - If capacity ran out concurrently (`null`), marks the order `cancelled` + `refund_pending` while preserving the `VALID` payment record for refund audit.
6. **Google Gemini AI (`src/modules/ai`)**:
   - Keeps `GEMINI_API_KEY` strictly on the Express server.
   - Injects real live MongoDB open batches and active crops into Gemini (`gemini-2.5-flash`) for:
     - **Harvest Assistant Chatbot** (`POST /api/ai/chat` & `POST /api/ai/buyer-assist`)
     - **Crop Storage & Recipe Tips** (`POST /api/ai/tips`)
     - **Operator Batch Description & Fair Price Advisor** (`POST /api/ai/operator-assist`)

---

## NPM Packages Used

- `express`, `mongoose`, `mongodb`, `better-auth`, `jsonwebtoken`, `bcryptjs`, `@google/genai`, `cors`, `cookie-parser`, `dotenv`

---

## Local Setup

```bash
git clone https://github.com/itznishandev/KrishiHaat_Server.git
cd KrishiHaat_Server
npm install
cp .env.example .env
npm run seed
npm run dev
```
