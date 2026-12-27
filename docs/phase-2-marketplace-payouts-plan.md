# LearnioX — Phase 2 Implementation Plan: Multi-Tenant Marketplace Monetization & Autonomous Split Payouts

> **Document Type:** Architectural & Engineering Implementation Plan  
> **Target Subsystem:** Core Backend (`apps/server-service`) & Creator Studio (`apps/client-service`)  
> **Status:** Specification Only — creator payout onboarding, transfer splits, and payout ledgers are not implemented.
> **Author:** Principal Software Architect & Product Innovation Specialist  

---

## 1. Executive Summary & Strategic Objectives

In the current LearnioX production implementation, single-party course purchases and membership subscriptions are fully operational using Stripe, Razorpay, and Mock providers, hardened with atomic Redis distributed locks and webhook idempotency.

However, all funds currently flow into the **LearnioX Platform Master Account**. Creator connected-account onboarding and payout settlement are not implemented, so creators cannot withdraw sales proceeds through LearnioX.

**Phase 2 Objectives:**
1. **Automated Platform Commission Splitting**: Retain a configurable platform fee (default: **10%**) in LearnioX's master account while automatically routing the remaining **90% net earnings** to the institution creator's connected account at checkout time.
2. **Dual Gateway Multi-Tenant Routing**:
   - **Global Creators**: Onboarded via **Stripe Connect Express**, utilizing `transfer_data` and `application_fee_amount`. Stripe handles international Know-Your-Customer (KYC), W-9/1099 tax compliance, and multi-currency conversions.
   - **Indian Creators**: Onboarded via **Razorpay Route**, utilizing `transfers` linked accounts to ensure compliance with Reserve Bank of India (RBI) payment aggregator regulations without LearnioX holding third-party escrow funds.
3. **Creator Studio Transparency**: Provide a dedicated "Payouts & Bank Account" control panel inside the YouTube-style Academy Studio (`youtube-studio-view.tsx`).

---

## 2. High-Level Architecture & Transaction Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Learner
    participant Client as Next.js Client
    participant GW as API Gateway (:8080)
    participant Server as server-service (:8000)
    participant DB as PostgreSQL
    participant Processor as Stripe / Razorpay
    participant CreatorAcct as Creator Bank Account

    Learner->>Client: Initiates Course Checkout ($100)
    Client->>GW: POST /api/v1/courses/:id/checkout
    GW->>Server: Forward Checkout Request
    Server->>DB: Query Course & Institution Payout Settings
    alt Payouts Enabled on Institution
        Server->>Server: Compute Split: Platform Fee = $10 (10%), Net Payout = $90 (90%)
        Server->>Processor: Create Payment Intent / Order with Transfer Destination
    else Payouts Inactive / Unconfigured
        Server->>Processor: Standard Single-Party Charge ($100 to Platform Account)
        Server->>DB: Record Internal Credit Ledger for Manual Settlement
    end
    Processor-->>Client: Return Client Secret / Razorpay Order ID
    Learner->>Processor: Submit Payment Credentials
    Processor-->>Server: Asynchronous Webhook (charge.succeeded / order.paid)
    Server->>DB: Mark Payment SUCCESS & Activate Enrollment
    Processor->>CreatorAcct: Automatic Bank Transfer ($90 Net)
```

---

## 3. Database Schema Specifications & Alembic Migration

### 3.1 Model Changes in `server-service`
In [`apps/server-service/app/models/institution.py`](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/apps/server-service/app/models/institution.py), expand `InstitutionSettings`:

```python
# Field additions to InstitutionSettings
stripe_account_id = Column(String(255), nullable=True, index=True)
razorpay_account_id = Column(String(255), nullable=True, index=True)
payout_enabled = Column(Boolean, default=False, nullable=False)
platform_commission_pct = Column(Numeric(5, 2), default=Decimal("10.00"), nullable=False)
payout_currency = Column(String(10), default="INR", nullable=False)
payout_status = Column(String(50), default="NOT_CONFIGURED", nullable=False)  # NOT_CONFIGURED, PENDING, ACTIVE, RESTRICTED
```

### 3.2 Optional Platform Ledger Model (Audit & Reconciliation)
In [`apps/server-service/app/models/payment.py`](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/apps/server-service/app/models/payment.py), introduce `MarketplacePayoutLedger`:
```python
class MarketplacePayoutLedger(Base, TimestampMixin):
    __tablename__ = "marketplace_payout_ledgers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    institution_id = Column(UUID(as_uuid=True), ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True)
    payment_id = Column(UUID(as_uuid=True), ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    gross_amount = Column(Numeric(12, 2), nullable=False)
    platform_fee = Column(Numeric(12, 2), nullable=False)
    net_payout_amount = Column(Numeric(12, 2), nullable=False)
    currency = Column(String(10), nullable=False)
    provider = Column(String(20), nullable=False)  # STRIPE, RAZORPAY
    transfer_id = Column(String(255), nullable=True)  # Provider transfer ID
    status = Column(String(30), default="PENDING", nullable=False)  # PENDING, SETTLED, FAILED, HELD
```

### 3.3 Alembic Migration Plan
- Migration file: `apps/server-service/alembic/versions/0002_add_marketplace_payout_settings.py`
- Operations:
  1. `add_column("institution_settings", sa.Column("stripe_account_id", sa.String(255), nullable=True))`
  2. `add_column("institution_settings", sa.Column("razorpay_account_id", sa.String(255), nullable=True))`
  3. `add_column("institution_settings", sa.Column("payout_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False))`
  4. `add_column("institution_settings", sa.Column("platform_commission_pct", sa.Numeric(5, 2), server_default=sa.text("10.00"), nullable=False))`
  5. `create_table("marketplace_payout_ledgers", ...)`

---

## 4. Backend Implementation Plan (`server-service`)

### 4.1 Environment Configuration Additions
In [`apps/server-service/app/core/config.py`](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/apps/server-service/app/core/config.py) and `.env`:
```ini
# Marketplace Payout Settings
ENABLE_MARKETPLACE_SPLITS=True
DEFAULT_PLATFORM_COMMISSION_PCT=10.0
STRIPE_CONNECT_CLIENT_ID=ca_test_xxxxxxxxxxxx
RAZORPAY_ROUTE_ENABLED=True
```

### 4.2 Endpoint Contracts

#### Onboarding Endpoint: `POST /api/v1/institutions/{id}/payout-onboarding`
- **RBAC**: Requires institution owner (`institution.manage` or `owner_id`).
- **Body**:
  ```json
  { "provider": "stripe", "return_url": "https://learniox.com/institution/inst-1?tab=monetization" }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "onboarding_url": "https://connect.stripe.com/setup/s/acct_xxx/...",
      "account_id": "acct_1OuXxxx",
      "status": "PENDING"
    }
  }
  ```

#### Payout Status Endpoint: `GET /api/v1/institutions/{id}/payout-status`
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "payout_enabled": true,
      "provider": "STRIPE",
      "account_id": "acct_1OuXxxx",
      "commission_pct": 10.0,
      "payout_status": "ACTIVE",
      "currency": "USD"
    }
  }
  ```

### 4.3 Payment Service Integration (`payment_service.py`)
Modify `PaymentService.create_order` and `PaymentService.checkout_course`:
1. Retrieve course and its owning institution's settings.
2. Determine if splits apply:
   ```python
   inst_settings = institution.settings
   if settings.ENABLE_MARKETPLACE_SPLITS and inst_settings and inst_settings.payout_enabled:
       commission_pct = inst_settings.platform_commission_pct or Decimal("10.0")
       platform_fee = (Decimal(amount) * commission_pct / Decimal("100")).quantize(Decimal("0.01"))
       net_creator_amount = Decimal(amount) - platform_fee
   ```
3. Pass split payload into provider:
   - **Stripe**:
     ```python
     stripe_params["transfer_data"] = {"destination": inst_settings.stripe_account_id}
     stripe_params["application_fee_amount"] = int(platform_fee * 100)  # Cents
     ```
   - **Razorpay**:
     ```python
     razorpay_params["transfers"] = [
         {
             "account": inst_settings.razorpay_account_id,
             "amount": int(net_creator_amount * 100),  # Paisa
             "currency": "INR",
         }
     ]
     ```
4. Record corresponding entry in `MarketplacePayoutLedger` upon successful webhook receipt.

---

## 5. Frontend Client Implementation Plan (`client-service`)

### 5.1 Creator Studio Payout Panel
- **File**: [`apps/client-service/src/components/institution/studio/youtube-studio-view.tsx`](file:///c:/Users/ashut/Devlopments/Ovanthra/LearnioX/apps/client-service/src/components/institution/studio/youtube-studio-view.tsx)
- **Location**: Inside the "Monetization & Memberships" studio tab.
- **UI Components**:
  1. **Bank Connection Status Banner**:
     - *Connected*: Green checkmark badge, Account ID mask (`•••• 4242`), Payouts Active.
     - *Not Connected*: Warning badge, explanation of direct deposits, and "Connect Bank Account with Stripe Express" button.
  2. **Commission Breakdown Summary**:
     - "Platform Fee: 10% (LearnioX takes care of hosting, video streaming, AI operations, and edge CDN)".
     - "Creator Share: 90% net earnings deposited directly into your verified bank account".
  3. **Earnings & Payout Ledger Table**:
     - Columns: Date, Course Title, Student, Gross Price, Fee Deducted, Net Payout, Transfer Status (`SETTLED`).

---

## 6. Testing, Quality Assurance & Security Validation

### 6.1 Test Coverage Roadmap
1. **Unit Tests (`test_marketplace_splits.py`)**:
   - Split calculations for standard courses ($100 $\rightarrow$ $10 fee, $90 payout).
   - Zero-fee promotional courses (100% off coupon handling).
   - Multi-currency conversions (USD, EUR, INR).
   - Rounding edge cases (odd pricing like $19.99).
2. **Integration Tests**:
   - Stripe Connect webhook verification (`transfer.created`, `payout.paid`).
   - Razorpay Route webhook signature verification (`transfer.processed`).
   - Fallback behavior: If connected account is rejected by Stripe KYC, charge succeeds into platform account with internal credit ledger entry without blocking student enrollment.

### 6.2 Security & Compliance Invariants
- **No Direct Credential Storage**: Platform never collects or stores raw creator bank account numbers or routing numbers; all sensitive financial data remains hosted inside Stripe Express / Razorpay verified onboarding modals.
- **Webhook HMAC Authentication**: All split webhook events verified using `WEBHOOK_SECRET` before updating database status.
- **RBAC Authorization**: Payout configuration routes strictly restricted to the institution owner (`owner_id == current_user.id`).

---

## 7. Rollout & Rollback Strategy

| Stage | Action | Verification Criteria |
| :--- | :--- | :--- |
| **Stage 1: Schema Migration** | Run Alembic `0002` migration. | Columns present in `institution_settings`; zero downtime on existing queries. |
| **Stage 2: Provider Factory** | Add transfer parameters in `payment_service.py` behind `ENABLE_MARKETPLACE_SPLITS=False`. | Existing single-party tests pass 100%. |
| **Stage 3: Sandbox Verification** | Test with Stripe Connect Express test accounts in developer sandbox. | Transfers appear in Stripe Dashboard test balances. |
| **Stage 4: Studio UI Exposure** | Mount Payouts card in Creator Studio. | Instructors can complete OAuth onboarding in sandbox mode. |
| **Stage 5: Live Feature Toggle** | Set `ENABLE_MARKETPLACE_SPLITS=True` in production. | Live checkouts split correctly. |

**Emergency Rollback:**  
If Stripe or Razorpay transfer APIs experience rate limits, setting `ENABLE_MARKETPLACE_SPLITS=False` in `.env` instantly reverts the system to single-party platform charges without redeploying or altering database records.

---

*Phase 2 Implementation Specification Documented & Preserved | LearnioX Principal Architect Review*
