# Bizly: High-Level Security Design

Companion to the v3 specification and the architecture document · Draft for review · 10 December 2026

All controls here are **proposed** and need client approval. The design names no products and needs a specialist security review before build.

## 1. Principles

1. Treat every device as untrusted; check everything again centrally.
2. Take vendor identity from the signed-in session, never from what a device claims.
3. Give each role only what it needs.
4. Never lose a genuine sale because of a security check: hold or flag it for review.
5. Record who did what, and keep that history unchangeable.

## 2. What we protect

| Information | Sensitivity | Main concern |
|---|---|---|
| Sign-in secrets and protection keys | Critical | Account or platform takeover |
| Sales, payments records, stock, revenue | High | Tampering, fraud, exposure |
| Customer name and phone | High (personal) | Privacy |
| Staff accounts and permissions | High | Privilege misuse |
| Catalog and prices | Medium | Unauthorized change |
| Published menu | Public | Defacement or false prices |

The platform never processes payments and never records full card details.

## 3. Trust boundaries

```mermaid
flowchart LR
    subgraph U["Untrusted"]
        DEV["Vendor devices"]
        CUS["Public menu visitors"]
        BAD["Attackers"]
    end
    subgraph F["Controlled front door"]
        PRO["Traffic protection and limits"]
        AUTH["Sign-in, role, vendor and device checks"]
        PUB["Read-only public menu"]
    end
    subgraph C["Trusted central zone"]
        SVC["Business services"]
        ISO["Vendor isolation check"]
        DATA[("Protected records")]
        AUD[("Unchangeable audit history")]
        KEYS["Protected keys and secrets"]
    end
    subgraph A["Restricted admin zone"]
        ADM["Platform Admin tools"]
    end
    DEV --> PRO --> AUTH --> SVC --> ISO --> DATA
    CUS --> PRO --> PUB
    BAD -.-> PRO
    SVC --> AUD
    SVC --> KEYS
    ADM --> AUTH
```

## 4. Identity and access

| Role | Sign-in | Limits |
|---|---|---|
| Platform Admin | Password plus second step, always | Named accounts only; no vendor business data |
| Owner | Password plus second step on new devices and sensitive actions | Own vendor only |
| Staff | Invitation and password, then personal code on approved device | Granted permissions only |
| Customer | None | Published menu only |

- Prefer long passwords and block known leaked ones. This is a recommended change to the v3 rule based on character mix.
- Lock or slow repeated wrong attempts, online and offline.
- Account recovery uses a single-use, time-limited link. Changes to the Owner's email trigger a notice to the old address.
- Offline permissions expire after the vendor's maximum offline period.
- Each person has their own code. Shared codes are not allowed.

## 5. Device security

- Only Owner-approved devices work offline.
- Records on the device are protected and hold the minimum needed.
- Screen locks automatically; users switch quickly on shared phones.
- A suspended device is cut off and cleared when it next connects, **after** its waiting records are taken into review.
- Staff cannot delete waiting records.

**Limits to accept:** a short offline code cannot fully protect a stolen phone, and a suspension cannot reach a phone that never reconnects. The delivery team must confirm early how strongly the chosen mobile experience can protect stored records.

## 6. Sync integrity

```mermaid
flowchart TD
    A["Batch from device"] --> B{"Device and user known?"}
    B -- No --> X["Refuse and alert"]
    B -- "Suspended since the sale" --> H["Hold for Owner review"]
    B -- Yes --> C{"Format and values valid?"}
    C -- No --> H
    C -- Yes --> D{"Reference seen before?"}
    D -- "Same content" --> I["Ignore repeat"]
    D -- "Different content" --> H
    D -- No --> E{"Totals, discount and permission consistent?"}
    E -- No --> F["Accept as recorded and flag"]
    E -- Yes --> G["Accept"]
```

Each device numbers its records in sequence. A missing number, an impossible time or an altered total is flagged.

## 7. Vendor isolation and data protection

- Every record carries its vendor identity, and every read and write is checked against it. This covers reports, imports, files, notifications and exports.
- Another vendor's record is reported as "not found".
- Release is blocked if automated isolation tests fail.
- Information is protected in transfer, in storage, on devices and in recovery copies.
- Keys and secrets are stored separately, access is restricted and they are replaced regularly.
- Personal details are kept out of operational logs.

## 8. Threats and controls

| Threat | Controls | What remains |
|---|---|---|
| Stolen or guessed password | Second step, attempt limits, alerts | Owner tricked into revealing it |
| Lost or stolen phone | Code lock, suspension, offline expiry | Data readable if the phone itself is weak |
| One vendor reaches another's data | Central isolation check, testing | Undiscovered defects |
| **Staff hide cash sales** by clearing the app or phone before sync | Device record numbering, blind cash count, long-unsynced alert, bill to customer | Sales never sent leave little evidence |
| Altered records from a device | Central re-checks, sequence checks, flags | A believable false entry |
| Excess discounts, false returns | Limits, reasons, approval, reports by staff | Collusion |
| Platform insider | No business data access, second step, full audit, two-person approval for deletion | Infrastructure operators need separate controls |
| Harmful import file | Type and size limits, content checks, formulas neutralised in exports | New file-based attacks |
| QR link guessing or replacement | Hard-to-guess links, revocable, read-only | A fake printed sticker placed over a real code |
| Flooding or abuse | Traffic limits per user, device and vendor | Very large attacks delay central features; selling continues |

## 9. Audit, monitoring and response

**Record:** sign-ins and failures, permission and price changes, device approval and suspension, discounts over normal levels, cancellations, returns, stock adjustments, exports, imports, account deletion and admin actions.

**Alert on:** repeated failed sign-ins, isolation failures, unusual exports, bursts of refunds or adjustments, gaps in device numbering, devices unsynced too long, and unusual admin activity.

**Incident response:** detect → assess → contain (suspend account, device or vendor) → preserve evidence → fix → restore → notify affected vendors and authorities within legal deadlines → review the cause.

## 10. Recovery and privacy

- Keep recovery copies separate from live records, so one compromised account cannot destroy both. Test restoring them regularly.
- Collect the minimum personal data; customer details stay optional.
- Support access, correction, export and deletion requests.
- After the 30-day retention period, remove vendor data from live records; recovery copies expire within 35 days.
- Confirm data-protection, tax-record and data-location law for each launch country. Legal retention duties may conflict with full deletion.

## 11. Priorities

| When | Controls |
|---|---|
| Before pilot | Isolation, sign-in and roles, device approval, protected transfer and storage, duplicate checks, audit |
| Before launch | Second step, monitoring and alerts, incident plan, recovery test, independent attack testing |
| After launch | Fraud pattern detection, periodic access reviews, outside assurance if customers require it |

## 12. Decisions needed

1. Is a second sign-in step mandatory for Owners? Recommended: yes.
2. What is the longest a device may stay offline? Proposed: 7 days.
3. May staff use their own phones?
4. Which countries and data laws apply at launch?
5. How long must audit history be kept? The v3 assumption is 24 months.
6. Who handles security incidents, and during which hours?
