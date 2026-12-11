# FINANCIAL & OPERATIONAL FORMULA SPECIFICATION — RESHOES BANJARBARU

All monetary amounts use **integer Indonesian Rupiah (`Math.round`)** to avoid floating-point drift. All ratios with zero or negative denominators return **`null`** (`Data Belum Cukup` / `Tidak Berlaku` in UI) rather than `NaN` or `Infinity`.

## 1. Cash Flow Management
- **Opening Cash (`openingCashRp`)**: Sum of opening balances across active `cash_accounts` plus cumulative net cash movements strictly prior to period `startMillis`.
- **Operating Cash Inflow (`cashInflowRp`)**: Sum of `PAYMENT` and `DP` transactions (`PaymentTransaction`) + `OTHER_INCOME` / cash inflows inside `[startMillis, endMillis]`, minus `REFUND` / `REVERSAL` (`PaymentTransaction`) within the window.
- **Operating Cash Outflow (`cashOutflowRp`)**: Sum of `PayrollPayment.amountPaidRp` + cash-paid `OperatingExpense` (`status in ['APPROVED','PAID']`) + stock purchase outflows (`InventoryMovement` `STOCK_IN_PURCHASE` qty * unitCostRp) + `CASH_EXPENSE` / cash outflows inside `[startMillis, endMillis]`.
- **Net Cash Flow (`netCashFlowRp`)**: `cashInflowRp - cashOutflowRp`.
- **Closing Cash Position (`closingCashRp`)**: `openingCashRp + netCashFlowRp` (reconciled against current `cash_accounts` balances).
- **Cash Runway (`cashRunwayDays`)**:
  - Computed ONLY when net monthly/daily cash burn is **strictly negative** (`avgDailyNetCashFlow < 0`) over >= 7 days of activity.
  - Formula: `Math.floor(closingCashRp / Math.abs(avgDailyNetCashFlow))`.
  - When `netCashFlow >= 0` or activity < 7 days, returns `null` with `status: 'POSITIVE_CASHFLOW'` or `'INSUFFICIENT_DATA'` (never invents a misleading fixed runway).

## 2. Break-Even Point (BEP) Analysis
- **Total Revenue (`R`)**: Accrual service revenue (`recognizedRevenueRp`) in selected window.
- **Total Variable Costs (`VC`)**: Direct material cost + direct technician stage labor (`earnedWagesRp`) + variable OPEX (`isVariable = true` or category in `PACKING_LOGISTICS`, `MARKETING_PROMO` when flagged variable).
- **Total Fixed Costs (`FC`)**: Non-variable approved/paid OPEX (Rent, Utilities, Admin Salaries, Software, Equipment, etc.).
- **Contribution Margin (`CM`)**: `R - VC`.
- **Contribution Margin Ratio (`cmRatio`)**: `R > 0 ? CM / R : null`.
- **Average Revenue per Pair (`ASP`)**: `pairs > 0 ? R / pairs : 0`.
- **Average Variable Cost per Pair (`AVC`)**: `pairs > 0 ? VC / pairs : 0`.
- **Unit CM (`unitCmRp`)**: `ASP - AVC`.
- **Accounting BEP Revenue (`bepRevenueRp`)**: `(cmRatio !== null && cmRatio > 0) ? Math.round(FC / cmRatio) : null`.
- **Accounting BEP Units (`bepUnits`)**: `(unitCmRp > 0) ? Math.ceil(FC / unitCmRp) : null`.
- **Daily BEP Units (`dailyBepUnits`)**: `bepUnits !== null && windowDays > 0 ? Math.ceil(bepUnits / windowDays) : null`.
- **Cash BEP Revenue (`cashBepRevenueRp`)**: Excludes non-cash depreciation/accrual provisions from fixed costs: `(cmRatio !== null && cmRatio > 0) ? Math.round(cashFixedCostsRp / cmRatio) : null`.
- **Margin of Safety (`marginOfSafetyRp`, `marginOfSafetyPct`)**: `R - bepRevenueRp` and `(R > 0 && bepRevenueRp !== null) ? ((R - bepRevenueRp) / R) * 100 : null`.
- **Remaining Pairs to BEP**: `bepUnits !== null ? Math.max(0, bepUnits - actualPairs) : null`.
- **Per-Category BEP Allocation**: Allocates fixed cost proportionally by service revenue share (`share = catRev / R`) when `catCmRatio > 0`.

## 3. Budget vs Actual
- **Variance (`varianceRp`)**:
  - For Expense budgets: `budgetRp - actualRp` (favorable when >= 0; overspend when < 0).
  - For Revenue / Profit budgets: `actualRp - budgetRp` (favorable when >= 0; shortfall when < 0).
- **Variance % (`variancePct`)**: `budgetRp > 0 ? (varianceRp / budgetRp) * 100 : null` (never divides by zero).
- **Approval Lock Rule**: Once `status === 'APPROVED'` or `'LOCKED'`, direct field mutation is rejected (`409 BUDGET_LOCKED`). Modifications create an immutable `BudgetRevision` log entry (`previousAmountRp`, `newAmountRp`, `reason`, `revisedBy`).

## 4. Revenue, Profit & Demand Forecasting
- **Method**: Weighted multi-factor baseline combining trailing 30/60/90-day daily average, recent 7-day momentum (`0.55 * recent + 0.45 * trailing`), day-of-week seasonality index (`dowFactor`), active uncompleted backlog recognition value, and effective workshop capacity ceiling (`dailyPairCapacity`).
- **Scenarios**:
  - `CONSERVATIVE`: `0.85 * baseline`
  - `BASELINE`: weighted trend + seasonality clamped by feasible capacity
  - `OPTIMISTIC`: `1.15 * baseline` (still capped at max realistic overtime capacity)
- **Data Sufficiency**: Requires minimum 14 days / 5 orders for `MODERATE`, >= 30 days / 15 orders for `HIGH`; otherwise marks `LOW` with explicit confidence interval notice.

## 5. Technician Performance Score (Explainable)
- **Normalized Components (`0..100`)**:
  - **Productivity Score**: Ratio of completed stages per active day vs workshop peer median (`capped 0..100`).
  - **Quality Score**: `firstPassQcPct` (QC pass on first attempt without technician-caused rework).
  - **On-Time Score**: Percentage of completed stages finished before deadline (`slaOnTimePct`).
  - **Rework Control Score**: `100 - Math.min(100, techFaultReworkRatePct * 2.5)`.
- **Exclusions for Fairness**: Stages put `ON_HOLD` (wait customer/material), `PRIOR_DAMAGE` / `MATERIAL_QUALITY` / `CUSTOMER_REQUEST` rework defect categories, or reassigned stages are excluded from penalty scoring.
- **Weighted Score**:
  `Math.round(prod * wProd + qual * wQual + onTime * wOnTime + reworkCtrl * wRework)` where sum of weights (`default 0.25 + 0.35 + 0.20 + 0.20`) normalizes to `1.0`.

## 6. Customer Lifetime Value (CLV) & Loyalty & Referral
- **Historical CLV (`historicalClvRp`)**: Sum of realized contribution margin (`orderTotalBillRp - directShoeMaterialAndLaborCostRp`) on **paid/non-refunded** orders per customer. (No double-counting with unpaid/refunded orders.)
- **Predicted 12-Month CLV (`predictedClvRp`)**: `avgContributionMarginPerOrderRp * annualizedFrequency * retentionProbability`, where `retentionProbability` decays smoothly with days since last transaction.
- **Loyalty Points**: Awarded strictly from **net settled payment amount** (`Math.floor(eligiblePaidRp / pointsPerRp)`), with explicit ledger reversal (`REVERSAL_DEDUCT`) if a payment transaction is refunded or reversed.
- **Referral Qualification**: Transitions `CREATED -> REGISTERED -> QUALIFIED` only when referred customer has a **paid non-refunded first order >= minQualifyingOrderRp**, never matching referrer's own customer ID or phone (`SELF_REFERRAL_FORBIDDEN`).

## 7. Order POS Service Edit Formula
- When `shoe.serviceLines` is edited on an existing POS order:
  - `shoe.posPriceRp = sum(line.posPriceRp)`
  - `shoe.directMaterialCostRp = sum(line.directMaterialCostRp)`
  - `shoe.otherDirectCostRp = sum(line.otherDirectCostRp ?? 0)`
  - `order.posSubtotalRp = sum(orderShoes.posPriceRp)`
  - `order.totalBillRp = Math.max(0, order.posSubtotalRp + order.expressFeeRp + order.deliveryFeeRp - order.discountRp)`
  - Guard: Reject (`400 BILL_BELOW_PAID`) if `order.amountPaidRp > order.totalBillRp && order.totalBillRp > 0`.
  - Stage synchronization preserves all `APPROVED` stages in front and regenerates/aligns remaining non-approved stages cleanly within FIFO rules.
