# Database Schema Design: British Auction RFQ System

## 1. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    RFQS ||--o| BRITISH_AUCTION_CONFIGS : "configured with (1:1)"
    RFQS ||--o{ QUOTES : "receives (1:N)"
    RFQS ||--o{ ACTIVITY_LOGS : "records (1:N)"
    QUOTES ||--o{ ACTIVITY_LOGS : "triggers (0:N)"

    RFQS {
        string id PK "UUID"
        string reference_id UK "Unique RFQ Reference (e.g. RFQ-2026-001)"
        string name "Descriptive RFQ Title"
        timestamp pickup_service_date "Scheduled logistics pickup date"
        timestamp bid_start_time "When bidding opens"
        timestamp initial_bid_close_time "Originally scheduled close time"
        timestamp current_bid_close_time "Current close time (updated upon extension)"
        timestamp forced_bid_close_time "Absolute hard ceiling close time"
        boolean is_british_auction "Toggle flag"
        string status "ACTIVE | CLOSED | FORCE_CLOSED | UPCOMING"
        timestamp created_at "Record creation time"
        timestamp updated_at "Record update time"
    }

    BRITISH_AUCTION_CONFIGS {
        string id PK "UUID"
        string rfq_id FK, UK "References RFQS(id)"
        integer trigger_window_minutes "X: Window before close to monitor (mins)"
        integer extension_duration_minutes "Y: Duration added per extension (mins)"
        string trigger_type "BID_RECEIVED | ANY_RANK_CHANGE | L1_RANK_CHANGE"
        timestamp created_at "Created at"
        timestamp updated_at "Updated at"
    }

    QUOTES {
        string id PK "UUID"
        string rfq_id FK "References RFQS(id)"
        string carrier_name "Carrier / Supplier name"
        decimal freight_charges "Base freight charge"
        decimal origin_charges "Origin handling charges"
        decimal destination_charges "Destination handling charges"
        decimal total_amount "Computed (freight + origin + destination)"
        integer transit_time_days "Estimated transit duration in days"
        date validity_of_quote "Date until which quote is guaranteed valid"
        string rank_at_submission "Rank at time of bid (e.g. L1, L2, L3)"
        timestamp submitted_at "Submission timestamp"
    }

    ACTIVITY_LOGS {
        string id PK "UUID"
        string rfq_id FK "References RFQS(id)"
        string quote_id FK, NULL "Optional quote associated with event"
        string event_type "BID_SUBMISSION | TIME_EXTENSION | FORCED_CLOSE | STATUS_CHANGE"
        timestamp old_close_time "Previous close time before extension"
        timestamp new_close_time "New close time after extension"
        text reason "Explanation of the event or trigger reason"
        json metadata "Contextual payload (price changes, ranks, delta)"
        timestamp created_at "Event timestamp"
    }
```

---

## 2. Table Specifications & Constraints

### 2.1 Table: `rfqs`
Stores the master Request for Quotation details and dynamic closing timelines.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR(36) / UUID | PRIMARY KEY | Unique identifier |
| `reference_id` | VARCHAR(64) | NOT NULL, UNIQUE | Human-readable identifier (e.g., `RFQ-2026-X89`) |
| `name` | VARCHAR(255) | NOT NULL | RFQ title / description |
| `pickup_service_date`| DATETIME | NOT NULL | Scheduled service / shipment date |
| `bid_start_time` | DATETIME | NOT NULL | Bidding window start |
| `initial_bid_close_time` | DATETIME | NOT NULL | Initial deadline before any extensions |
| `current_bid_close_time` | DATETIME | NOT NULL | Dynamic deadline; extends when triggers fire |
| `forced_bid_close_time` | DATETIME | NOT NULL | Hard close deadline; **must be > `initial_bid_close_time`** |
| `is_british_auction` | BOOLEAN | NOT NULL DEFAULT TRUE | Indicates if British Auction extensions apply |
| `status` | VARCHAR(32) | NOT NULL | `UPCOMING`, `ACTIVE`, `CLOSED`, `FORCE_CLOSED` |
| `created_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Created timestamp |
| `updated_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Last updated timestamp |

**Table Constraints & Checks:**
- `CHECK (forced_bid_close_time > initial_bid_close_time)`
- `CHECK (current_bid_close_time <= forced_bid_close_time)`
- `CHECK (bid_start_time < initial_bid_close_time)`

---

### 2.2 Table: `british_auction_configs`
Stores configuration specific to British Auction extension mechanics.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR(36) / UUID | PRIMARY KEY | Unique config ID |
| `rfq_id` | VARCHAR(36) | NOT NULL, UNIQUE, FOREIGN KEY (`rfqs.id`) | 1-to-1 link to parent RFQ |
| `trigger_window_minutes` | INTEGER | NOT NULL | $X$: minutes before close to evaluate triggers ($X > 0$) |
| `extension_duration_minutes` | INTEGER | NOT NULL | $Y$: minutes added upon trigger ($Y > 0$) |
| `trigger_type` | VARCHAR(32) | NOT NULL | Allowed: `BID_RECEIVED`, `ANY_RANK_CHANGE`, `L1_RANK_CHANGE` |
| `created_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Created timestamp |
| `updated_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Last updated timestamp |

**Table Constraints & Checks:**
- `CHECK (trigger_window_minutes > 0)`
- `CHECK (extension_duration_minutes > 0)`
- `CHECK (trigger_type IN ('BID_RECEIVED', 'ANY_RANK_CHANGE', 'L1_RANK_CHANGE'))`

---

### 2.3 Table: `quotes`
Stores quotes submitted by competing logistics carriers/suppliers.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR(36) / UUID | PRIMARY KEY | Unique quote identifier |
| `rfq_id` | VARCHAR(36) | NOT NULL, FOREIGN KEY (`rfqs.id`) | Foreign key reference to RFQ |
| `carrier_name` | VARCHAR(255) | NOT NULL | Name of competing supplier / carrier |
| `freight_charges` | DECIMAL(12, 2) | NOT NULL, CHECK (>= 0) | Ocean/Air/Road freight charges |
| `origin_charges` | DECIMAL(12, 2) | NOT NULL, CHECK (>= 0) | Origin terminal/customs handling |
| `destination_charges` | DECIMAL(12, 2) | NOT NULL, CHECK (>= 0) | Destination clearance/handling |
| `total_amount` | DECIMAL(12, 2) | NOT NULL | Sum: `freight + origin + destination` |
| `transit_time_days`| INTEGER | NOT NULL, CHECK (> 0) | Transit time in days |
| `validity_of_quote`| DATE | NOT NULL | Date until which rates remain guaranteed |
| `rank_at_submission` | VARCHAR(16) | NULL | Assigned rank at submission (e.g. `L1`, `L2`) |
| `submitted_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Precise submission timestamp |

**Indexes:**
- `idx_quotes_rfq_total` ON (`rfq_id`, `total_amount` ASC) -> Fast retrieval of lowest bidders.

---

### 2.4 Table: `activity_logs`
Immutable audit trail tracking all quotes, time extensions, clampings, and reasonings.

| Column Name | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | VARCHAR(36) / UUID | PRIMARY KEY | Unique event identifier |
| `rfq_id` | VARCHAR(36) | NOT NULL, FOREIGN KEY (`rfqs.id`) | Foreign key reference to RFQ |
| `quote_id` | VARCHAR(36) | NULL, FOREIGN KEY (`quotes.id`) | Associated quote if event was bid-triggered |
| `event_type` | VARCHAR(32) | NOT NULL | `BID_SUBMITTED`, `TIME_EXTENDED`, `FORCED_CLOSED`, `AUCTION_CLOSED` |
| `old_close_time` | DATETIME | NULL | Timestamp prior to extension |
| `new_close_time` | DATETIME | NULL | Timestamp post extension |
| `reason` | TEXT | NOT NULL | Plain-text explanation of trigger reason |
| `metadata` | JSON / TEXT | NULL | JSON payload with full snapshot of change |
| `created_at` | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP | Audit event timestamp |

**Indexes:**
- `idx_logs_rfq_created` ON (`rfq_id`, `created_at` DESC) -> Fast timeline rendering on UI.
