# 🌿 Rayeva AI Systems

AI-powered modules for sustainable B2B commerce.

Built for the **Rayeva Full Stack / AI Intern Assignment** by implementing all 4 required modules with production-grade architecture.

---

## 🚀 Quick Start

```bash
# 1. Clone and install
git clone <your-repo-url>
cd rayeva-ai
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and add your ANTHROPIC_API_KEY

# 3. Seed sample data
npm run seed

# 4. Start the server
npm run dev

# 5. Run tests (in a separate terminal)
npm test
```

---

## 📦 Project Structure

```
rayeva-ai/
├── src/
│   ├── index.js              # Express server entry point
│   ├── db/
│   │   ├── database.js       # SQLite schema + connection
│   │   └── seed.js           # Sample data seeder
│   ├── modules/
│   │   ├── categoryTagger.js  # Module 1: AI Category & Tags
│   │   ├── proposalGenerator.js # Module 2: B2B Proposals
│   │   ├── impactReporter.js  # Module 3: Impact Reports
│   │   └── whatsappBot.js     # Module 4: WhatsApp Bot
│   ├── routes/
│   │   └── index.js          # All API routes + validation
│   └── utils/
│       ├── aiClient.js        # Anthropic SDK wrapper + logging
│       └── logger.js          # Winston logger
├── tests/
│   └── test-all.js           # Integration tests
├── logs/                     # Auto-created log files
├── .env.example
└── package.json
```

---

## 🤖 Modules

### Module 1: AI Auto-Category & Tag Generator
**POST** `/api/v1/products/tag`

```json
{
  "name": "Bamboo Toothbrush Set",
  "description": "Biodegradable bamboo toothbrushes, plastic-free packaging",
  "price": 12.99
}
```

Returns structured JSON with primary category (from predefined list), sub-category, 5-10 SEO tags, and sustainability filters (plastic-free, vegan, etc.). Saved to product DB.

**Batch:** `POST /api/v1/products/tag/batch` — process up to 10 products at once.

---

### Module 2: AI B2B Proposal Generator  
**POST** `/api/v1/proposals`

```json
{
  "clientName": "GreenTech Solutions",
  "industry": "Technology",
  "teamSize": 120,
  "budget": 5000,
  "requirements": ["office supplies", "kitchen essentials"]
}
```

Returns a full proposal including: product mix, budget allocation, cost breakdown, impact positioning narrative, and CSR summary. Business logic enforces budget cap.

**GET** `/api/v1/proposals/:id` — retrieve saved proposal.

---

### Module 3: AI Impact Reporting Generator
**POST** `/api/v1/orders/:orderId/impact`

Generates for any existing order:
- Plastic saved (grams + human comparison)
- Carbon avoided (kg CO2 equivalent)
- Local sourcing impact
- Human-readable impact statement
- SDG alignment

Business logic pre-calculates baselines from a product impact table, ensuring AI estimates are grounded.

**GET** `/api/v1/impact/summary` — aggregate impact dashboard.

---

### Module 4: AI WhatsApp Support Bot
**POST** `/api/v1/whatsapp/message`

```json
{
  "message": "What is the status of my order ORD-2024-001?",
  "phoneNumber": "+919876543210",
  "sessionId": "session-abc"
}
```

Features:
- Real order status from DB
- Return/refund policy from DB
- Automatic escalation detection (refund requests, anger signals)
- Full conversation logging
- Webhook endpoint for WhatsApp Cloud API integration

---

## 🏗️ Architecture

```
Request → Express Router → Joi Validation
                              ↓
                    Business Logic Layer
                    (category lists, budget caps, 
                     impact baselines, intent classification)
                              ↓
                    AI Module (Claude claude-opus-4-5)
                    (structured prompt → JSON response)
                              ↓
                    Response Validation
                    (enforce rules AI might break)
                              ↓
                    Database Storage (SQLite)
                    (product tags, proposals, 
                     impact reports, conversation logs)
                              ↓
                    Structured JSON Response
```

### Key Design Decisions

**Separation of AI and Business Logic:**  
The AI generates content; business rules are enforced in code. For example:
- Category tagger validates AI output against a predefined list
- Proposal generator enforces budget cap regardless of AI output
- Impact reporter floors AI estimates against pre-calculated baselines
- WhatsApp bot always escalates refund requests (not left to AI judgment)

**Prompt Design:**  
Each module uses a two-part prompt:
1. `SYSTEM` — persona, output format, constraints, and allowed value lists
2. `USER` — specific data + contextual DB info

This gives Claude enough context to be accurate while constraining hallucination.

**Logging:**  
Every AI call logs: prompt, response, tokens used, duration. Enables cost monitoring and prompt improvement.

---

## 🛠️ API Reference

| Method | Endpoint | Module |
|--------|----------|--------|
| POST | `/api/v1/products/tag` | Module 1 |
| POST | `/api/v1/products/tag/batch` | Module 1 |
| GET | `/api/v1/products` | Module 1 |
| POST | `/api/v1/proposals` | Module 2 |
| GET | `/api/v1/proposals/:id` | Module 2 |
| GET | `/api/v1/proposals` | Module 2 |
| POST | `/api/v1/orders/:id/impact` | Module 3 |
| GET | `/api/v1/orders/:id/impact` | Module 3 |
| GET | `/api/v1/impact/summary` | Module 3 |
| GET | `/api/v1/orders` | - |
| POST | `/api/v1/whatsapp/message` | Module 4 |
| GET/POST | `/api/v1/whatsapp/webhook` | Module 4 |
| GET | `/api/v1/whatsapp/logs` | Module 4 |
| GET | `/api/v1/health` | - |

---

## ⚙️ Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | ✅ | Your Anthropic API key |
| `PORT` | No | Server port (default: 3000) |
| `DB_PATH` | No | SQLite file path (default: ./rayeva.db) |
| `LOG_LEVEL` | No | Winston log level (default: info) |
| `WHATSAPP_VERIFY_TOKEN` | No | For WhatsApp Cloud API webhook |

---

## 🧪 Testing

```bash
# Start server first
npm run dev

# In another terminal
npm test
```

Tests cover all 4 modules including order queries, return policy, and escalation scenarios.

---

## 📈 Production Considerations

- **WhatsApp Integration:** Replace the `/api/v1/whatsapp/message` endpoint with the real WhatsApp Cloud API webhook. The webhook handler is already scaffolded.
- **Database:** Swap SQLite for PostgreSQL by replacing `better-sqlite3` with `pg` — the query structure is compatible.
- **Rate Limiting:** Add `express-rate-limit` middleware before deploying publicly.
- **Auth:** Add API key middleware to protect endpoints.
