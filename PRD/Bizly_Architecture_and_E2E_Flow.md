# Bizly: Architecture and End-to-End Flow

Companion to *Bizly Product Requirements Specification v3* · Draft for review · 10 December 2026

This is a **logical** architecture. It shows what each part is responsible for and how information moves, without choosing products or a technology stack.

## 1. Goals

1. A sale is never blocked by the network.
2. A transaction is never lost or counted twice.
3. One vendor can never see another vendor's data.
4. The platform serves more than 1 million users.
5. Roles stay as few as possible.

## 2. Minimal roles

| Role | Does | Cannot |
|---|---|---|
| **Platform Admin** | Creates and suspends vendors, manages plans, watches platform health, handles support | See vendor business data |
| **Owner** | Sets up the business, manages catalog, staff, devices, stock, approvals and reports | See other vendors |
| **Staff** | Sells, records payments and does permitted tasks | Change settings, staff or pricing rules |

- A one-person vendor is simply an Owner who also sells.
- Cashier, stock keeper and accountant are **permission switches on Staff**, not new roles: discount limit, revenue visibility, cancel and return, stock changes, catalog edits.
- Customers have no account. They receive a bill or view a public menu.

## 3. Scale assumptions

"1M+ users" is read here as **1 million registered users**. These are planning assumptions to confirm, not measured figures.

| Measure | Assumption |
|---|---|
| Vendors | 250,000, at 4 users each |
| Devices active per day | 300,000 |
| Sales per active device per day | 50 |
| Sales per day | 15 million |
| Average rate | About 175 per second |
| Busy hour (10% of the day) | About 420 per second |
| Design target (5 times busy hour) | **2,000 sales per second** |
| Record growth at 2 KB per sale | About 30 GB per day, 11 TB per year, before copies |

**The v3 specification must be updated.** NFR-SCAL-1 sizes for 1,000 vendors and 50 orders per second, far below this target.

**The hardest load is reconnection.** If 100,000 devices return after an outage with 100 sales each, 10 million sales arrive together. At 2,000 per second they clear in about 85 minutes. Selling continues meanwhile, but central reports run late. NFR-OFF-3 (upload within 5 minutes) cannot be promised during such an event unless capacity is raised to about 33,000 per second.

## 4. Architecture

```mermaid
flowchart TB
    subgraph DEV["Vendor device"]
        UI["Selling and management screens"]
        LOC[("Device records")]
        OUT["Waiting list"]
        SYN["Sync agent"]
        UI --> LOC --> OUT --> SYN
    end
    subgraph EDGE["Front door"]
        GATE["Traffic protection and rate limits"]
        ID["Sign-in, vendor and device check"]
        PUB["Cached public menus"]
    end
    subgraph CORE["Central services"]
        IN["Sync intake"]
        Q[["Durable queue"]]
        PROC["Record processor"]
        BIZ["Vendor, catalog and pricing"]
        REC["Stock ledger and exceptions"]
        AN["Analytics builder"]
        NOTE["Notifications"]
        JOBS["Import and deletion jobs"]
    end
    subgraph DATA["Records, split by vendor"]
        TX[("Transaction and stock records")]
        SUM[("Report summaries")]
        AUD[("Audit history")]
        FILE[("Images and import files")]
    end
    SYN <--> GATE --> ID
    ID --> IN --> Q --> PROC --> TX
    ID --> BIZ --> TX
    ID --> JOBS --> TX
    JOBS --> FILE
    PROC --> REC --> TX
    PROC --> AUD
    Q -.-> NOTE
    TX --> AN --> SUM
    SUM --> ID
    GATE --> PUB
```

### Parts and responsibilities

| Part | Responsibility | Requirement served |
|---|---|---|
| Device records | Source for every screen; saves sale and stock movement together | F-12, F-24 |
| Waiting list | Holds records in order until receipt is confirmed | RULE-28 |
| Sync agent | Sends batches, retries, downloads only what changed | FR-084, FR-085 |
| Front door | Blocks abuse, spreads load, confirms who and which vendor | F-05, F-25 |
| Sync intake | Checks format and permission, stores safely, confirms | FR-076 |
| Durable queue | Absorbs surges so intake never waits for processing | Scale |
| Record processor | Applies each reference once, in dependency order | FR-078 |
| Stock ledger | Adds movements, calculates stock, raises exceptions | F-26 |
| Analytics builder | Prepares totals ahead of time | F-18 |
| Jobs | Imports, 30-day removal, reminders | F-03, F-22 |

## 5. How it handles 1M+ users

| Pressure | Design response |
|---|---|
| Many vendors | Records are split by vendor, so each request touches only one vendor's slice |
| One failure affecting everyone | Group vendors into independent **cells** of about 25,000 vendors, each with its own services and records. A small directory says which cell a vendor is in |
| Very large vendor | Split further by location, or give it its own cell |
| Reconnection surge | Queue absorbs it; devices wait a random short delay, send small batches and slow down when asked |
| Repeated sends | Unique reference per record makes retries harmless |
| Heavy reports | Read from prepared summaries, never from live sales |
| Large catalogs | Devices download changes since last sync, not the whole catalog |
| Public menu traffic | Served from cached copies, apart from selling |
| Slow notifications or imports | Run in the background, with limits per vendor |
| Growth | Add processors within a cell, then add cells |

**Recommendation:** do not start with dozens of separate services. Build one application with clear internal modules, and run intake, processing, analytics and background jobs separately so each can grow alone. Build in the vendor split and cell directory from the first day, because adding them later is costly. One cell is enough at launch.

## 6. End-to-end flows

### E2E-1 Overall journey

```mermaid
flowchart LR
    A["Admin creates vendor"] --> B["Owner activates"]
    B --> C["Owner sets up catalog, prices and stock"]
    C --> D["Owner adds staff and approves devices"]
    D --> E["Staff or Owner sells"]
    E --> F["Records sync"]
    F --> G["Owner reviews stock, cash and reports"]
    G --> E
```

### E2E-2 Sign-in and device setup

1. A new device signs in while connected.
2. The front door finds the vendor's cell and checks account, role and plan.
3. The Owner approves the device.
4. The device downloads catalog, prices, taxes, permitted settings and stock.
5. It shows **Ready for offline use** and unlocks later with a personal code.

If the download stops, the device is not marked Ready and resumes later.

### E2E-3 Sale and sync

```mermaid
sequenceDiagram
    participant S as Staff
    participant D as Device
    participant I as Sync intake
    participant Q as Durable queue
    participant P as Processor
    S->>D: Confirm order
    D->>D: Save sale and stock movement together
    D-->>S: Bill ready
    alt Base reachable
        D->>I: Send records with unique references
        I->>Q: Store safely
        I-->>D: Received
    else Offline
        D->>D: Keep in waiting list and retry later
    end
    Q->>P: Deliver in order for that vendor
    P->>P: Skip repeats and apply new records
    P-->>D: Result and other devices' changes on next sync
```

**Received** means the record is safely held centrally. **Applied** means it is counted in stock and reports. The device keeps a copy until it learns the record was applied or flagged.

### E2E-4 Cancel and return

1. Staff select the order and give a reason.
2. The device checks permission, remaining quantity and the offline refund rule.
3. A new record is added; the original sale is never edited.
4. Staff choose restock or waste.
5. The manual refund is recorded and the record syncs.
6. An over-refund found centrally raises an exception for the Owner.

### E2E-5 Stock and reconciliation

```mermaid
flowchart TD
    A["Movements from all devices"] --> B{"Reference seen before?"}
    B -- "Yes, same content" --> C["Ignore repeat"]
    B -- "Yes, different content" --> H["Hold for review"]
    B -- No --> D["Add to ledger"]
    D --> E["Recalculate stock"]
    E --> F{"Below zero or conflict?"}
    F -- Yes --> G["Owner reviews and records a correction"]
    F -- No --> I["Update summaries"]
    G --> I
```

Two offline devices can still sell the same last unit. Both sales are kept and the shortage is flagged.

### E2E-6 Day close and reports

Count cash → record amount and difference → sync → analytics builder updates summaries → Owner sees totals with the time of the data and any devices still waiting. Staff without revenue visibility count without seeing the expected figure.

### E2E-7 Suspension and deletion

Admin suspends or deletes with a reason → sign-in blocked → connected devices stop at once, offline devices when they reconnect → their waiting records are held for review → restore within 30 days, or permanent removal from records, summaries and files. Copies kept for recovery expire within 35 days.

## 7. When things fail

| Failure | Behaviour |
|---|---|
| No network | Sell as usual; records wait |
| Sync intake down | Treated as offline |
| Processing slow | Records queue; reports show their data time |
| One cell down | Only its vendors lose central features; they keep selling |
| Bad record | Set aside with a reason; others continue |
| Old app version after weeks offline | Intake still accepts earlier record formats |
| Phone lost | Suspend it; records never sent may be lost |
| Region lost | Restore from a copy in another region; devices resend anything not marked applied and still held |

## 8. Security and privacy

- Vendor identity comes from the signed-in session, never from what a device claims.
- Every record carries its vendor, user, device and time.
- Information is protected on devices, in transfer and in storage.
- Devices hold only what their users may see.
- Admin tools expose account and health information only.
- Limits per vendor and device stop one from slowing the others.

## 9. Delivery plan

| Stage | Deliver | Exit test |
|---|---|---|
| 1. Core | Device records, sale, sync, stock ledger | No loss or duplicates under repeated disconnection |
| 2. Pilot | Roles, returns, day close, exceptions | Real vendors trade a full week |
| 3. Launch | Reports, import, QR, plans | Load test at 2,000 sales per second |
| 4. Scale | Second cell, vendor moves between cells | Reconnection surge test and recovery drill |

## 10. Decisions needed

| Decision | Why it matters |
|---|---|
| Is 1M registered, daily active, or selling at the same moment? | Changes capacity and cost greatly |
| Which countries first? | Data location and tax rules |
| How fast must a large reconnection surge clear? | Standing capacity |
| How long is sales history kept? | Storage cost |
| Budget and launch date? | Whether cells are built fully at launch |
