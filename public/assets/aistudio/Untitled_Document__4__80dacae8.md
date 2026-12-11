# MASTER PROMPT — RESHOES BUSINESS INTELLIGENCE & OPERATIONAL ECOSYSTEM

## A. ROLE AND OBJECTIVE

Act as a Principal Software Architect, Senior Full-Stack Engineer, Financial Systems Analyst, Business Intelligence Architect, Database Engineer, and AI Product Engineer.

Your mission is to extend the existing ReShoes Banjarbaru web application into an integrated Business Intelligence, Financial Intelligence, Operational Excellence, Customer Growth, and AI-Assisted Management Platform.

Repository:
https://github.com/shoesre7-wq/ReShoes-Banjarbaru-.git

The goal is to enhance the existing application, NOT rebuild it from scratch.

All new features must integrate with the existing business workflows, database architecture, authentication, role permissions, design system, and domain logic whenever relevant.

Create a production-oriented implementation with reliable calculations, traceable transactions, consistent data, responsive UI, security, and comprehensive tests.

## B. MANDATORY FIRST STEP: REPOSITORY AUDIT

Before writing or modifying code:

1. Inspect the complete repository structure.
2. Identify the existing application architecture, frameworks, dependencies, routes, screens, context providers, domain engines, APIs, database schemas, migrations, authentication, and permission rules.
3. Inspect existing implementations of:
   - Orders and order lifecycle.
   - Customers and CRM.
   - Inventory and material movements.
   - Technician management.
   - Production queue and assignment lifecycle.
   - Quality control and rework.
   - Financial engine and payroll.
   - Owner Financial Center.
   - Operational analytics.
   - Firestore synchronization.
   - SQLite queue engine.
   - Supabase database and backup.
   - Audit engine and system monitoring.
4. Identify existing reusable components and calculations.
5. Identify duplicate data models and potential conflicts.
6. Map all relevant workflows and data dependencies.
7. Determine which features should be integrated into existing modules and which require dedicated modules.

Create:
- docs/MASTER_IMPLEMENTATION_PLAN.md
- docs/FEATURE_DATA_MAPPING.md
- docs/FINANCIAL_FORMULA_SPEC.md
- docs/SECURITY_AND_PERMISSION_MATRIX.md
- docs/TESTING_STRATEGY.md

Do not create duplicate modules when an existing module can be extended safely.

Do not assume a feature exists merely because its screen or model name exists. Verify its actual implementation.

## C. CORE ARCHITECTURE PRINCIPLES

### 1. Preserve existing functionality

- Preserve existing workflows and business rules.
- Avoid breaking existing Orders, POS, Production Queue, QC, Payroll, Inventory, CRM, and Financial Center.
- Reuse existing domain engines where appropriate.
- Do not replace working business logic without demonstrating why the replacement is necessary.
- Use incremental changes and backward-compatible database migrations.

### 2. Single source of truth

Establish an explicit source of truth for every business entity.

Avoid conflicting financial, inventory, queue, and customer records across SQLite, Firestore, and Supabase.

Define:
- Canonical entity ownership.
- Synchronization direction.
- Transaction boundaries.
- Conflict resolution.
- Idempotency.
- Retry policies.
- Reconciliation procedures.
- Backup and recovery.

Do not assume that all databases are interchangeable.

### 3. Financial integrity

- Store monetary values in integer minor units or a rigorously defined decimal representation.
- Use Indonesian Rupiah (IDR) formatting.
- Never use floating-point arithmetic for financial posting.
- Separate recognized revenue from cash receipts.
- Separate revenue, receivables, deposits, expenses, inventory purchases, and inventory consumption.
- Never double-count technician earnings or material costs.
- Use immutable transaction records or controlled reversal mechanisms.
- Every financial adjustment must have a reason, actor, timestamp, and audit trail.

### 4. Security

Respect existing roles:
- OWNER
- ADMIN
- QC_INSPECTOR
- TECHNICIAN

Enforce permissions at API and data-access levels, not only by hiding UI elements.

Sensitive financial intelligence, payroll, budgets, forecasts, and business-wide reports must be restricted to authorized roles.

Protect customer information, uploaded photos, transaction details, and operational records.

### 5. UI/UX

Use the existing ReShoes design system.

- Responsive desktop, tablet, and mobile layouts.
- Consistent navigation and page hierarchy.
- Clear KPI cards, charts, tables, filters, and detail views.
- Loading, empty, error, and offline states.
- Date-range and period filters.
- Export functionality where appropriate.
- Avoid unnecessary duplicate dashboards.
- Use clear Indonesian business terminology.
- Maintain accessibility and readable data visualization.

## D. FEATURE IMPLEMENTATION

# PRIORITY 1 — FINANCIAL INTELLIGENCE

## 1. CASH FLOW MANAGEMENT

Create a dedicated Cash Flow Management section inside Owner Financial Center.

Capabilities:

A. Cash Inflow
- Customer payments.
- Down payments.
- Installment payments.
- POS and retail transactions.
- Partner/B2B collections.
- Other income.
- Refund reversals where applicable.

B. Cash Outflow
- OPEX payments.
- Material purchases.
- Supplier payments.
- Technician payroll payments.
- Delivery expenses.
- Refund payments.
- Other operating and non-operating expenses.

C. Cash Position
- Opening balance.
- Total cash inflow.
- Total cash outflow.
- Closing balance.
- Cash balance by account or payment method.
- Cash movement by day, week, month, and custom period.

D. Cash Forecast
- Expected customer collections.
- Expected supplier payments.
- Upcoming payroll.
- Recurring expenses.
- Expected refunds.
- Forecasted closing balance.

E. Cash Runway
Calculate how long available cash can support projected cash outflows.

Show:
- Current available cash.
- Average daily net cash burn.
- Estimated runway.
- Forecast assumptions.
- Confidence or reliability indicator.

Do not calculate runway as a misleading fixed value when cash flow is positive or historical data is insufficient.

UI:
- Cash flow overview.
- Inflow/outflow chart.
- Cash movement table.
- Forecast chart.
- Account reconciliation.
- Cash runway indicator.

## 2. BREAK-EVEN POINT ANALYSIS

Integrate into Owner Financial Center.

Calculate:

Contribution Margin per Pair =
Average Selling Price per Pair - Variable Cost per Pair.

Break-Even Units =
Fixed Costs / Weighted Average Contribution Margin per Pair.

Break-Even Revenue =
Fixed Costs / Contribution Margin Ratio.

Include:
- Monthly BEP.
- Daily BEP.
- BEP by service category.
- Actual completed pairs versus BEP.
- Remaining pairs to reach BEP.
- Margin of safety.
- Scenario analysis.

Account for service mix and different contribution margins.

Use actual financial and operational data whenever available.

Clearly identify the difference between accounting break-even and cash break-even.

Never divide by zero or display a misleading result when contribution margin is zero or negative.

## 3. BUDGET VS ACTUAL

Integrate into OPEX and Owner Financial Center.

Allow authorized users to create budgets by:
- Month.
- Quarter.
- Year.
- Cost center.
- Expense category.
- Revenue category.
- Material category.
- Payroll category.

Compare:
- Budgeted revenue versus actual revenue.
- Budgeted OPEX versus actual OPEX.
- Budgeted material costs versus actual material costs.
- Budgeted payroll versus actual payroll.
- Budgeted profit versus actual profit.

Calculate:
Variance = Actual - Budget.

Variance Percentage = (Actual - Budget) / Budget × 100%.

Handle zero budgets safely.

Features:
- Budget creation.
- Budget approval.
- Revision history.
- Actual tracking.
- Overspending alerts.
- Underperformance alerts.
- Monthly comparison.
- Exportable reports.

Do not silently modify approved budgets.

## 4. REVENUE AND PROFIT FORECASTING

Integrate into Financial Intelligence.

Forecast:
- Revenue.
- Gross profit.
- Contribution profit.
- Operating expenses.
- Net profit.
- Order volume.

Use:
- Historical transactions.
- Service mix.
- Average selling price.
- Seasonality.
- Historical demand.
- Technician capacity.
- Production backlog.
- Holidays and calendar effects when data is available.

Provide:
- 7-day forecast.
- 30-day forecast.
- 90-day forecast.
- Monthly forecast.
- Optimistic, baseline, and conservative scenarios.

Show:
- Forecast value.
- Historical comparison.
- Assumptions.
- Prediction range.
- Model evaluation metrics.
- Data sufficiency indicator.

Start with explainable statistical models and establish a baseline before implementing complex machine learning.

Never present a forecast as guaranteed financial performance.

# PRIORITY 2 — OPERATIONAL EXCELLENCE

## 5. TECHNICIAN PERFORMANCE SCORE

Integrate with Technician Management, Production Queue, QC, and Payroll.

Create a transparent performance score using:

- Productivity.
- Quality.
- On-time completion.
- Rework rate.
- First-pass QC yield.
- Task complexity.
- Workload.
- Attendance or availability, if reliable data exists.

Provide configurable weights.

Example initial model:
- Productivity: 25%.
- Quality: 35%.
- On-time completion: 20%.
- Rework control: 20%.

These weights must be configurable by OWNER.

Do not unfairly penalize technicians for:
- Missing materials.
- Customer delays.
- System outages.
- Reassignment by management.
- Work outside their control.

Display:
- Individual score.
- Score history.
- Ranking with permission controls.
- Productivity trends.
- Quality trends.
- Rework trends.
- Strengths and improvement areas.

Provide an explainable calculation for every score.

Never use this score as the sole basis for payroll or disciplinary action.

## 6. AUTOMATIC MATERIAL CONSUMPTION

Integrate with Inventory, Service Catalog, Orders, and Production Queue.

Create a Bill of Materials (BOM) or service material recipe.

Example:
Service: Deep Cleaning
- Cleaning solution: configured quantity.
- Brush consumables: configured quantity.
- Other consumables: configurable.

Each recipe must support:
- Service category.
- Production stage.
- Material.
- Quantity per pair.
- Unit of measurement.
- Optional shoe-condition multiplier.
- Effective date.
- Version.
- Waste allowance.

Workflow:

1. Customer order is created.
2. Service is selected.
3. Material requirements are calculated.
4. Material availability is checked.
5. Production stage is started or completed according to the configured consumption policy.
6. Inventory movement is recorded.
7. Material usage is linked to the relevant shoe, order, stage, and technician.
8. Failed or reversed operations are handled through controlled reversal transactions.

Important:
- Define exactly when stock is consumed.
- Prevent duplicate deduction.
- Support rework material consumption separately.
- Support partial production.
- Support inventory reservation if necessary.
- Do not automatically deduct stock twice when an event is retried.
- Record the actual quantity used when it differs from the recipe.
- Provide variance analysis between standard and actual consumption.

## 7. CAPACITY PLANNING

Create a dedicated Capacity Planning module connected to Production Control Center.

Calculate capacity using:
- Active technicians.
- Working schedules.
- Working hours.
- Skills.
- Service specialization.
- Stage processing time.
- Current workload.
- Pending assignments.
- Available production slots.

Show:
- Available capacity.
- Occupied capacity.
- Utilization rate.
- Expected completion time.
- Bottleneck stages.
- Overloaded technicians.
- Expected backlog.
- Capacity shortfall.

Allow scenario simulation:
- Add a technician.
- Change working hours.
- Increase or decrease demand.
- Change stage allocation.
- Introduce overtime assumptions.

Do not assign work automatically without respecting existing queue rules, skills, active status, holds, and technician capacity constraints.

The existing FIFO and claim transaction rules remain authoritative.

## 8. DIGITAL SOP CHECKLIST

Integrate with Production Queue and Quality Control.

Create service-specific SOP templates.

Each SOP must support:
- Service category.
- Production stage.
- Required checklist items.
- Instructions.
- Required photos.
- Critical checkpoints.
- QC criteria.
- Template version.

Technicians must complete relevant checklist items before completing a stage.

Support:
- Mandatory items.
- Optional items.
- Notes.
- Photo evidence.
- Timestamp.
- Technician identity.
- Checklist version snapshot.

QC inspectors can:
- Verify checklist completion.
- Approve.
- Reject.
- Request rework.
- Record defects.

Do not allow SOP template changes to rewrite historical completed checklists.

## 9. PICKUP AND DELIVERY TRACKING

Create a dedicated Pickup & Delivery module integrated with Orders.

Support:
- Customer pickup request.
- Workshop pickup.
- Delivery to customer.
- Internal courier.
- Third-party courier.
- Pickup schedule.
- Delivery schedule.
- Delivery fee.
- Courier assignment.
- Tracking status.
- Delivery proof.

Suggested statuses:
- REQUESTED
- SCHEDULED
- ASSIGNED
- PICKUP_IN_PROGRESS
- PICKED_UP
- IN_TRANSIT_TO_WORKSHOP
- AT_WORKSHOP
- READY_FOR_DELIVERY
- OUT_FOR_DELIVERY
- DELIVERED
- FAILED
- CANCELLED

Store:
- Status history.
- Timestamp.
- Responsible person.
- Optional location.
- Customer confirmation.
- Proof-of-handover photo or signature.
- Delivery notes.

Protect customer addresses and contact details.

# PRIORITY 3 — CUSTOMER GROWTH

## 10. LOYALTY AND MEMBERSHIP

Create a dedicated Loyalty & Membership section integrated with CRM.

Features:
- Membership tiers.
- Point accumulation.
- Point redemption.
- Rewards.
- Customer benefits.
- Expiry rules.
- Membership history.

Example tiers:
- REGULAR
- SILVER
- GOLD
- VIP

Allow OWNER to configure:
- Points earned per transaction.
- Eligible services.
- Minimum spending.
- Redemption value.
- Point expiry.
- Tier qualification.
- Reward restrictions.

Points must be calculated from eligible paid transactions, not merely order creation.

Support reversal of points when a transaction is refunded or cancelled.

Prevent duplicate point issuance.

## 11. CUSTOMER LIFETIME VALUE (CLV)

Integrate into CRM and Financial Intelligence.

Calculate customer value based on:
- Transaction history.
- Purchase frequency.
- Average order value.
- Contribution margin.
- Retention period.
- Refunds and discounts.
- Acquisition or referral costs when available.

Provide:
- Historical customer value.
- Estimated future value.
- Repeat purchase rate.
- Average purchase interval.
- Customer segment.
- Retention probability, if a validated model exists.

Clearly distinguish historical CLV from predicted CLV.

Do not use revenue-only CLV when reliable contribution margin data is available.

## 12. CUSTOMER FEEDBACK AND REVIEW

Create a dedicated Customer Feedback module integrated with Orders.

Trigger a feedback invitation after an order is marked delivered or completed according to business policy.

Collect:
- Rating.
- Written feedback.
- Service category.
- Order reference.
- Submission date.
- Optional photo.

Provide:
- Average rating.
- Rating distribution.
- Review trends.
- Service satisfaction.
- Complaint categories.
- Negative feedback alerts.

Support:
- Admin response.
- Follow-up status.
- Resolution notes.
- Internal-only notes.

Do not fabricate, alter, or delete genuine customer feedback without an auditable moderation process.

## 13. REFERRAL MANAGEMENT

Create a dedicated Referral module integrated with CRM and Loyalty.

Features:
- Unique referral code.
- Referrer.
- Referred customer.
- Referral status.
- Conversion tracking.
- Reward configuration.
- Reward history.

Suggested statuses:
- CREATED
- REGISTERED
- QUALIFIED
- REWARDED
- EXPIRED
- REJECTED

Reward only after the referred customer satisfies configurable qualification rules, such as completing and paying for an eligible first order.

Prevent:
- Self-referral.
- Duplicate rewards.
- Fake accounts.
- Repeated exploitation.
- Reward issuance after reversed transactions.

All referral rewards must have an auditable transaction history.

# PRIORITY 4 — AI AND ADVANCED ANALYTICS

## 14. AI BUSINESS COPILOT

Create a dedicated AI Business Copilot for authorized management users.

Example questions:
- Which service generated the highest contribution profit this month?
- Why did our gross margin decrease?
- Which operating expenses increased?
- Which technicians have the highest first-pass QC yield?
- Are we approaching a production bottleneck?
- How much cash may be available next month?
- Which customer segments generate the highest value?

The Copilot must:
1. Understand the question.
2. Identify the relevant business domain.
3. Retrieve authorized and validated data.
4. Apply existing domain calculations.
5. Explain the result.
6. Show the period and filters used.
7. Provide data references and calculation explanations.
8. Suggest actionable next steps.

Mandatory rules:
- Never invent transactions or KPI values.
- Never fabricate missing data.
- Clearly state when data is insufficient.
- Distinguish actual, estimated, and forecasted results.
- Enforce role-based access.
- Never expose unauthorized payroll, customer, or financial information.
- Never execute financial or operational changes without explicit authorization.

Use structured analytics queries and existing domain services rather than allowing an LLM to independently invent business calculations.

## 15. AI DEMAND FORECASTING

Create a dedicated Demand Forecasting module connected to Orders and Operational Analytics.

Predict:
- Daily order volume.
- Weekly order volume.
- Monthly demand.
- Demand by service.
- Peak periods.
- Expected production load.

Use:
- Historical orders.
- Day of week.
- Month.
- Holidays.
- Seasonal trends.
- Marketing campaigns, when available.
- Customer behavior.
- Service mix.

Show:
- Predicted orders.
- Prediction intervals.
- Historical demand.
- Model accuracy.
- Data coverage.
- Capacity implications.

Connect demand forecasts to Capacity Planning.

Do not automatically increase production commitments based only on uncertain predictions.

## 16. AI SHOE CONDITION ASSESSMENT

Integrate with Order Intake and Service Catalog.

Allow users to upload shoe photos.

AI may assist with identifying:
- Material type.
- Visible stains.
- Surface damage.
- Sole separation.
- Discoloration.
- Visible wear.
- Potential cleaning requirements.
- Potential repair requirements.

Provide:
- Image observations.
- Potential issue categories.
- Confidence indicators.
- Suggested services.
- Additional photo requests where necessary.

Mandatory:
- Human verification before final diagnosis.
- Human approval before final service pricing.
- Never claim certainty when the image is unclear.
- Never guarantee restoration results.
- Protect uploaded images and customer information.
- Store model version and assessment history.

The AI assessment is an assistance tool, not an automatic replacement for technician inspection.

## 17. FINANCIAL ANOMALY DETECTION

Integrate with Financial Center and the existing Audit Engine.

Detect unusual patterns in:
- Refunds.
- Discounts.
- Payment reversals.
- Unusual transaction amounts.
- Repeated transactions.
- Material consumption.
- Inventory adjustments.
- Payroll changes.
- OPEX spikes.
- Unusual margin changes.
- Suspicious administrative changes.

Each alert must contain:
- Anomaly category.
- Related transaction.
- Detection timestamp.
- Expected baseline.
- Actual observed value.
- Severity.
- Explanation.
- Recommended investigation.
- Review status.

Support:
- OPEN
- INVESTIGATING
- CONFIRMED
- FALSE_POSITIVE
- RESOLVED

Do not automatically accuse a user of fraud.

An anomaly is a signal requiring investigation, not proof of misconduct.

## E. OWNER BUSINESS COMMAND CENTER

Enhance the existing Owner Financial Center into an integrated Owner Business Command Center.

Do not create an unnecessary second owner dashboard.

Suggested navigation:

1. EXECUTIVE OVERVIEW
2. FINANCIAL INTELLIGENCE
   - Cash Flow
   - Profit & Loss
   - Break-Even Analysis
   - Budget vs Actual
   - Revenue Forecast
   - Profit Forecast
   - Financial Anomalies
3. OPERATIONAL INTELLIGENCE
   - Production Overview
   - Capacity Planning
   - Technician Performance
   - Material Efficiency
   - SOP Compliance
   - Delivery Performance
4. CUSTOMER INTELLIGENCE
   - Customer Segments
   - Loyalty
   - Customer Lifetime Value
   - Feedback & Reviews
   - Referral Performance
5. AI INTELLIGENCE
   - Business Copilot
   - Demand Forecast
   - Shoe Assessment
6. REPORTS
7. SETTINGS

Executive Overview must provide:
- Revenue.
- Gross profit.
- Net profit.
- Cash position.
- Cash runway.
- Break-even progress.
- Order volume.
- Average order value.
- On-time completion.
- First-pass QC yield.
- Rework rate.
- Technician utilization.
- Inventory alerts.
- Customer retention.
- Customer satisfaction.

Every KPI must have a clear definition, calculation source, and reporting period.

## F. DATA MODEL AND DATABASE DESIGN

Before implementing migrations, map existing tables and collections.

Extend existing models where appropriate.

Potential new entities include:

FINANCIAL:
- cash_accounts
- cash_transactions
- cash_forecasts
- financial_budgets
- budget_revisions
- budget_allocations
- financial_forecast_snapshots

OPERATIONAL:
- technician_performance_snapshots
- service_material_recipes
- service_material_recipe_items
- material_consumption_records
- capacity_plans
- capacity_scenarios
- sop_templates
- sop_template_items
- sop_execution_records
- delivery_jobs
- delivery_status_history
- delivery_proofs

CUSTOMER:
- membership_tiers
- customer_memberships
- loyalty_transactions
- loyalty_rewards
- customer_feedback
- referral_codes
- referral_records
- referral_rewards

AI:
- ai_assessments
- demand_forecast_snapshots
- business_insight_records
- anomaly_alerts
- ai_model_versions
- ai_usage_logs

These are logical design candidates, not mandatory table names.

Reuse existing entities and naming conventions where possible.

Every relevant record should have:
- Stable identifier.
- Created timestamp.
- Updated timestamp.
- Actor or owner reference.
- Status.
- Audit metadata.
- Tenant or business scope where applicable.

Use appropriate indexes, foreign keys, unique constraints, and transaction boundaries.

All migrations must be versioned, reversible where practical, and tested against existing data.

## G. API AND DOMAIN SERVICE DESIGN

Organize new business logic into reusable domain services.

Suggested service boundaries:

- CashFlowService
- BreakEvenService
- BudgetVarianceService
- FinancialForecastService
- TechnicianPerformanceService
- MaterialConsumptionService
- CapacityPlanningService
- SOPService
- DeliveryTrackingService
- LoyaltyService
- CustomerValueService
- FeedbackService
- ReferralService
- BusinessCopilotService
- DemandForecastService
- ShoeAssessmentService
- FinancialAnomalyService

Do not put all business logic inside React components or one giant context provider.

Use validated API inputs, authorization middleware, idempotency keys, structured errors, and audit events.

## H. EVENT-DRIVEN INTEGRATION

Use existing business lifecycle events where available.

Relevant event examples:

- ORDER_CREATED
- PAYMENT_RECEIVED
- PAYMENT_REVERSED
- ORDER_CANCELLED
- PRODUCTION_STARTED
- STAGE_COMPLETED
- QC_APPROVED
- QC_REJECTED
- REWORK_CREATED
- MATERIAL_CONSUMED
- PAYROLL_APPROVED
- PAYROLL_PAID
- ORDER_DELIVERED
- CUSTOMER_FEEDBACK_SUBMITTED

Each event must have a clear producer, consumer, and retry policy.

Important:
- Use idempotent event handling.
- Avoid duplicate financial postings.
- Avoid duplicate material deductions.
- Avoid duplicate loyalty points.
- Avoid duplicate referral rewards.
- Use a transactional outbox or equivalent reliable mechanism when cross-system consistency requires it.

Do not claim an event-driven system is reliable unless retries, failures, and reconciliation are implemented and tested.

## I. SECURITY, AUDIT, AND RELIABILITY

1. Enforce permissions on the backend.
2. Validate all inputs.
3. Protect sensitive customer and financial information.
4. Use secure image storage and access control.
5. Restrict CORS to approved origins in production.
6. Protect secrets and API keys.
7. Add rate limiting to sensitive endpoints.
8. Audit financial adjustments and administrative actions.
9. Prevent replay and duplicate transaction processing.
10. Provide backup and restore procedures.
11. Monitor synchronization failures.
12. Test database concurrency.
13. Ensure server persistence for SQLite-based queue data.
14. Avoid logging sensitive personal information.
15. Define offline behavior for every new feature.

AI services must use least-privilege data access.

## J. TESTING REQUIREMENTS

For every feature, implement:

UNIT TESTS:
- Business calculations.
- Validation.
- Edge cases.
- Permissions.
- State transitions.

INTEGRATION TESTS:
- API and database operations.
- Existing workflow integration.
- Transaction consistency.
- Event handling.
- Retry and idempotency.

END-TO-END TESTS:
- Complete user journeys.
- Role-based access.
- UI states.
- Error recovery.

FINANCIAL TESTS:
- Refunds.
- Reversals.
- Deposits.
- Installments.
- Discounts.
- Payroll.
- Cash reconciliation.
- Budget variances.
- Break-even.
- Profit calculations.

OPERATIONAL TESTS:
- FIFO integrity.
- Technician capacity.
- Material consumption.
- Rework.
- SOP completion.
- Delivery status transitions.

AI TESTS:
- Missing data.
- Incorrect assumptions.
- Confidence handling.
- Access restrictions.
- Hallucination prevention.
- Human approval requirements.

Run the existing test suite and production build.

Do not claim success if tests were not executed.

## K. IMPLEMENTATION ROADMAP

PHASE 0 — AUDIT AND STABILIZATION
- Repository audit.
- Data mapping.
- Architecture documentation.
- Existing test baseline.
- Database consistency.
- Financial formula validation.
- Security review.

PHASE 1 — FINANCIAL FOUNDATION
- Cash Flow Management.
- Break-Even Analysis.
- Budget vs Actual.
- Financial anomaly detection.

PHASE 2 — OPERATIONAL EXCELLENCE
- Technician Performance Score.
- Automatic Material Consumption.
- Capacity Planning.
- Digital SOP Checklist.
- Pickup & Delivery Tracking.

PHASE 3 — CUSTOMER GROWTH
- Loyalty & Membership.
- Customer Lifetime Value.
- Customer Feedback.
- Referral Management.

PHASE 4 — ADVANCED INTELLIGENCE
- Revenue and Profit Forecasting.
- AI Demand Forecasting.
- AI Business Copilot.
- AI Shoe Condition Assessment.

PHASE 5 — INTEGRATION AND OPTIMIZATION
- Unified Owner Business Command Center.
- Cross-module analytics.
- Performance optimization.
- Security testing.
- Full regression testing.
- Documentation and deployment.

Do not attempt to implement all phases in one uncontrolled change.

Each phase must produce a working, tested, reviewable increment.

## L. DEFINITION OF DONE

A feature is complete only when:

1. Business requirements are documented.
2. UI is implemented.
3. Backend logic is implemented.
4. Data model and migrations are implemented.
5. Role permissions are enforced.
6. Existing modules are integrated correctly.
7. Audit trails are available where required.
8. Edge cases are handled.
9. Unit and integration tests pass.
10. Relevant end-to-end tests pass.
11. Existing workflows remain functional.
12. Documentation is updated.
13. Deployment and rollback considerations are documented.

## M. FINAL DELIVERY REPORT

After implementation, provide:

1. Summary of completed features.
2. Features integrated into existing modules.
3. New dedicated modules.
4. Files created and modified.
5. Database migrations.
6. API endpoints.
7. Business formulas and assumptions.
8. Security and permission changes.
9. Test results.
10. Build results.
11. Known limitations.
12. Remaining tasks.
13. Deployment instructions.
14. Rollback strategy.

## FINAL EXECUTION DIRECTIVE

Work as a careful engineering team, not as a code generator that blindly creates files.

Prioritize correctness, data integrity, financial accuracy, maintainability, security, and compatibility with the existing ReShoes ecosystem.

Inspect first, plan second, implement incrementally, test continuously, and document every important decision.

Do not fabricate successful tests, completed integrations, financial metrics, AI capabilities, or deployment results.

The final result must be a coherent, reliable, scalable, and maintainable ReShoes Business Intelligence & Operational Ecosystem.