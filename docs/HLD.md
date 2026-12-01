# High-Level Design (HLD): British Auction in RFQ System

## 1. System Overview
The **British Auction in RFQ System** is an enterprise-grade reverse-bidding procurement platform designed for freight and supply chain logistics. In traditional RFQs, suppliers tend to engage in "bid sniping" (waiting until the final seconds to undercut competitors, denying others a fair chance to react). 

The British Auction pattern solves this by:
1. **Dynamic Extensions**: Monitoring bidding activity inside a **Trigger Window ($X$ minutes)** before scheduled close time.
2. **Fair Time Compensation**: Automatically extending the close time by **Extension Duration ($Y$ minutes)** whenever qualifying competitive activity occurs.
3. **Hard Ceiling (Forced Close)**: Capping extensions at an unbreachable **Forced Bid Close Time** to guarantee business predictability and prevent runaway auctions.

---

## 2. Architecture Diagram

```mermaid
graph TD
    subgraph Client Layer
        BuyerUI["Buyer Dashboard<br/>(Create RFQ, Monitor Leaderboard, Config)"]
        SupplierUI["Supplier Bidding Console<br/>(Live Quote Submission, Live Rank, Timers)"]
    end

    subgraph API Gateway / Transport Layer
        HTTP["REST API Server<br/>(Express / HTTP)"]
        WS["Real-Time Gateway<br/>(Socket.io / WebSocket Server)"]
    end

    subgraph Core Business Services Layer
        RFQService["RFQ Management Service<br/>(Lifecycle & Validations)"]
        AuctionEngine["British Auction Engine<br/>(Trigger Evaluation, Rank Engine, Time Clamp)"]
        QuoteService["Quote & Leaderboard Service<br/>(Price Calculation, L1/L2/L3 Ranking)"]
        AuditService["Activity & Audit Logger<br/>(Extension Reasons & Event Logs)"]
    end

    subgraph Data & Storage Layer
        DB[(Relational DB / SQLite / PostgreSQL<br/>ACID Transactions & Constraints)]
    end

    BuyerUI -->|REST / HTTPS| HTTP
    SupplierUI -->|REST / HTTPS| HTTP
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

## 3. Auction Lifecycle & State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create RFQ
    DRAFT --> UPCOMING : Scheduled (Start > Now)
    DRAFT --> ACTIVE : Start Time Reached
    UPCOMING --> ACTIVE : Clock Reaches Start Time
    
    state ACTIVE {
        [*] --> NORMAL_WINDOW : Outside Trigger Window
        NORMAL_WINDOW --> TRIGGER_WINDOW : Time remaining <= X mins
        TRIGGER_WINDOW --> EXTENDED : Qualifying Event (Mode A/B/C)
        EXTENDED --> TRIGGER_WINDOW : New Close = Min(Current + Y, ForcedClose)
    }

    ACTIVE --> CLOSED : Current Time >= Current Bid Close (No late trigger)
    ACTIVE --> FORCE_CLOSED : Current Time >= Forced Bid Close Time
    EXTENDED --> FORCE_CLOSED : Close Time Clamped to Forced Close & Expired
    CLOSED --> [*]
    FORCE_CLOSED --> [*]
```

---

## 4. British Auction Engine: Core Evaluation Algorithm

When a supplier submits a bid $B$ with total price $P = (\text{freight} + \text{origin} + \text{destination})$ at timestamp $T_{\text{sub}}$:

### Step 1: Pre-Submission Validation
1. Verify RFQ exists and status is `ACTIVE`.
2. Ensure $T_{\text{sub}} \ge \text{Bid Start Time}$.
3. Ensure $T_{\text{sub}} < \text{Current Bid Close Time}$.
4. Ensure $T_{\text{sub}} < \text{Forced Bid Close Time}$.

### Step 2: Ranking Recalculation
- Fetch all existing bids for the RFQ.
- Note the pre-bid state:
  - Previous $L1$ supplier and price.
  - Previous ranking list: $[(S_1, P_1), (S_2, P_2), \dots]$.
- Insert new bid into temporary ranking.
- Compute new ranking list.
- Determine if:
  - $\Delta_{\text{bid}} = \text{true}$ (a new valid bid was received).
  - $\Delta_{\text{rank}} = \text{true}$ (any supplier changed rank position).
  - $\Delta_{L1} = \text{true}$ (the supplier holding position $L1$ changed or a new lower lowest price was established).

### Step 3: Trigger Window Check
Check if timestamp $T_{\text{sub}}$ falls within the trigger window:
$$\text{Window Start} = \text{Current Bid Close Time} - (X \times 60 \times 1000)$$
$$\text{Inside Window} \iff T_{\text{sub}} \ge \text{Window Start} \land T_{\text{sub}} \le \text{Current Bid Close Time}$$

### Step 4: Extension Qualification Check
If $\text{Inside Window}$ is true, evaluate the configured Trigger Type:
- **Mode A (`BID_RECEIVED`)**: Trigger if $\Delta_{\text{bid}} = \text{true}$.
- **Mode B (`ANY_RANK_CHANGE`)**: Trigger if $\Delta_{\text{rank}} = \text{true}$.
- **Mode C (`L1_RANK_CHANGE`)**: Trigger if $\Delta_{L1} = \text{true}$.

### Step 5: Time Extension & Hard Cap Clamping
If qualified for extension:
1. Candidate new close:
   $$T_{\text{candidate}} = \text{Current Bid Close Time} + (Y \times 60 \times 1000)$$
2. Apply Forced Close Rule:
   $$T_{\text{new}} = \min(T_{\text{candidate}}, \text{Forced Bid Close Time})$$
3. If $T_{\text{new}} > \text{Current Bid Close Time}$:
   - Update `current_bid_close_time = T_{\text{new}}`.
   - Log activity record:
     - `eventType: "TIME_EXTENSION"`
     - `oldCloseTime: Current Bid Close Time`
     - `newCloseTime: T_{\text{new}}`
     - `reason: Detailed human-readable explanation` (e.g., *"Supplier SwiftCargo submitted bid $1,150 resulting in L1 Rank Change during last 10-minute window. Auction extended by 5 minutes."*)
   - Broadcast `AUCTION_EXTENDED` and updated `LEADERBOARD` via WebSocket.

---

## 5. Non-Functional Requirements & Key Design Decisions

1. **Deterministic Concurrency & Transactional Consistency**:
   - All quote submissions and extension evaluations run within an ACID database transaction.
   - Row-level lock or serialized processing per RFQ ensures two simultaneous bids both correctly evaluate rank changes without race conditions or overwriting extensions.

2. **Real-Time Synchronisation**:
   - WebSockets (Socket.io) broadcast instant room-based updates (`rfq:{rfqId}`).
   - Clients maintain synced countdown timers using server timestamps to prevent clock drift.

3. **Auditability & Transparency**:
   - Every action (RFQ creation, quote submission, trigger firing, extension calculation, clamping, close event) is recorded immutably in `activity_logs`.
