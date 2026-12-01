# British Auction in RFQ System

A production-ready, full-stack Request for Quotation (RFQ) logistics bidding platform featuring **British Auction** dynamic time extensions and forced close rules. Built for enterprise freight procurement.

---

## 📋 Deliverables Summary

| Deliverable | Location | Description |
| :--- | :--- | :--- |
| **1. Simple HLD & Architecture Diagram** | [`docs/HLD.md`](docs/HLD.md) | High-Level Design, Mermaid architecture diagram, lifecycle state machine, and concurrency design |
| **2. Database Schema Design** | [`docs/SCHEMA.md`](docs/SCHEMA.md) | Relational ER diagram, column data types, foreign keys, table check constraints, and performance indexes |
| **3. Backend Code** | [`backend/`](backend/) | Node.js + Express + TypeScript + SQLite (ACID transactions) + Socket.IO + Unit tests |
| **4. Frontend Code** | [`frontend/`](frontend/) | React 19 + TypeScript + Vite + Tailwind CSS + Real-time countdown timers & Leaderboard |

---

## 🏛️ High-Level Architecture (HLD)

```mermaid
graph TD
    subgraph Client Layer
        BuyerUI["Buyer / Procurement Portal<br/>(Create RFQs, Monitor Leaderboard, Config)"]
        SupplierUI["Supplier Bidding Console<br/>(Live Quote Submission, Live Rank, Timers)"]
    end

    subgraph API Gateway / Transport Layer
        HTTP["Express REST API Server<br/>(Endpoints for CRUD & Quotes)"]
        WS["Real-Time Gateway<br/>(Socket.io WebSocket Server)"]
    end

    subgraph Core Business Services Layer
        RFQService["RFQ Management Service<br/>(Lifecycle & Date Validations)"]
        AuctionEngine["British Auction Engine<br/>(Trigger Evaluation, Rank Engine, Time Clamp)"]
        QuoteService["Quote & Leaderboard Service<br/>(Price Breakdown, L1/L2/L3 Ranking)"]
        AuditService["Activity & Audit Logger<br/>(Time Extensions & Reason Logs)"]
    end

    subgraph Storage Layer
        DB[(SQLite Database with WAL Mode<br/>ACID Transactions & Check Constraints)]
    end

    BuyerUI -->|REST / JSON| HTTP
    SupplierUI -->|REST / JSON| HTTP
    SupplierUI <-->|Bid Stream & Live Timers| WS
    BuyerUI <-->|Live Updates & Event Stream| WS

    HTTP --> RFQService
    HTTP --> QuoteService

    QuoteService --> AuctionEngine
    AuctionEngine --> AuditService
    AuctionEngine --> WS
    QuoteService --> WS

    RFQService --> DB
    QuoteService --> DB
    AuctionEngine --> DB
    AuditService --> DB
```

---

## ⚙️ British Auction Rules & Mechanics

In a logistics reverse auction, buyers want suppliers to compete downward on price. Without dynamic extensions, suppliers engage in **"sniping"** (submitting a bid at the final second so competitors have no time to respond).

The British Auction pattern solves this with three core parameters:

1. **Trigger Window ($X$ Minutes)**: The monitoring period prior to the scheduled close time.
2. **Extension Duration ($Y$ Minutes)**: The extra duration appended to the deadline if a qualifying trigger occurs inside the window.
3. **Extension Triggers ($6.3$)**:
   - **Mode A: Bid Received in Last $X$ Minutes (`BID_RECEIVED`)**: Any valid quote received inside the window triggers a $+Y$ minute extension.
   - **Mode B: Any Supplier Rank Change in Last $X$ Minutes (`ANY_RANK_CHANGE`)**: If a bid shifts any supplier's rank on the leaderboard, the auction extends by $+Y$ minutes.
   - **Mode C: Lowest Bidder (L1) Rank Change in Last $X$ Minutes (`L1_RANK_CHANGE`)**: The auction extends **only** when a new lowest price ($L1$) emerges inside the window.

### 🛡️ Validation Rules (Section 7)
- `Forced Bid Close Time` must **always be strictly greater** than `Bid Close Time`.
- **Ceiling Clamping**: Auction extensions must **never exceed `Forced Bid Close Time`**.
  $$\text{Target Close} = \min(\text{Current Close} + Y, \text{Forced Bid Close Time})$$

---

## 🗄️ Database Schema Design

```mermaid
erDiagram
    RFQS ||--o| BRITISH_AUCTION_CONFIGS : "1:1 config"
    RFQS ||--o{ QUOTES : "1:N bids"
    RFQS ||--o{ ACTIVITY_LOGS : "1:N events"
    QUOTES ||--o{ ACTIVITY_LOGS : "0:N triggers"

    RFQS {
        string id PK
        string reference_id UK
        string name
        timestamp pickup_service_date
        timestamp bid_start_time
        timestamp initial_bid_close_time
        timestamp current_bid_close_time
        timestamp forced_bid_close_time
        boolean is_british_auction
        string status
    }

    BRITISH_AUCTION_CONFIGS {
        string id PK
        string rfq_id FK
        integer trigger_window_minutes
        integer extension_duration_minutes
        string trigger_type
    }

    QUOTES {
        string id PK
        string rfq_id FK
        string carrier_name
        decimal freight_charges
        decimal origin_charges
        decimal destination_charges
        decimal total_amount
        integer transit_time_days
        date validity_of_quote
        string rank_at_submission
        timestamp submitted_at
    }

    ACTIVITY_LOGS {
        string id PK
        string rfq_id FK
        string quote_id FK
        string event_type
        timestamp old_close_time
        timestamp new_close_time
        text reason
        json metadata
        timestamp created_at
    }
```

Detailed schema documentation is available in [`docs/SCHEMA.md`](docs/SCHEMA.md).

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js (v18+ or v22+)
- npm (v9+)

### 1. Run Unit Tests (Validates Engine Logic & All 3 Modes)
```bash
npm run test
```
*Output: All 6 test suites pass covering Mode A, Mode B, Mode C, Out-of-Window rejection, Forced Close ceiling clamping, and Status transitions.*

### 2. Build Backend and Frontend
```bash
npm run build
```

### 3. Start the Server
```bash
npm start
```
The server will boot at **`http://localhost:4000`** with pre-seeded demo auctions ready for testing.
Open your browser and navigate to:
```
http://localhost:4000
```

---

## 🧪 Interactive Testing & Evaluation Walkthrough

The application includes built-in demo RFQs and an **Evaluator Testing Toolbar**:

1. **Open an Active Auction** (e.g. `RFQ-ROTTERDAM-2026`).
2. Observe the **Live Countdown Timer** and notice when the **Trigger Window Active** banner is on.
3. **Submit a Lower Quote**:
   - Carrier: `MSC Mediterranean`
   - Freight: `$1,100`, Origin: `$200`, Destination: `$150` (Total: `$1,450`)
   - Notice the instant toast notification: *"British Auction Extension Triggered!"*
   - Notice the countdown timer extends by $+5$ minutes!
   - Notice the **Leaderboard** immediately promotes `MSC Mediterranean` to **L1**!
   - Scroll down to the **Audit Trail & Activity Log** to inspect the recorded extension reason.
4. **Test Ceiling Clamping**:
   - Click the toolbar button **"Fast-forward (2m left)"** to bring the close time within 2 minutes of the hard forced close.
   - Submit another quote. Notice the extension is clamped strictly to the **Forced Bid Close Time ceiling** with an explicit clamping reason logged!
5. **Create a New RFQ**:
   - Click **"Create RFQ"** in the top navigation.
   - Test the validation: enter a forced close time earlier than bid close time and observe the inline validation error.
   - Configure Trigger Window $X$, Extension Duration $Y$, and choose Mode A, B, or C.
