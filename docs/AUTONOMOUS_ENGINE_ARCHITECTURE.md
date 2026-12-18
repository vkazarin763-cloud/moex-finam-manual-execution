# Autonomous MOEX Portfolio Engine: Execution Architecture

## Objective

Operate a separate long-horizon MOEX equity portfolio autonomously. The engine selects long and short candidates using point-in-time financial statements, company disclosures, recent news, corporate events, industry context and valuation. It manages positions and submits real Finam orders without per-trade user confirmation.

## Scope, phase 1

- MOEX shares only. No futures or options.
- Long and short strategies are allowed only where the Finam account, instrument and applicable market rules support the operation.
- Start at the minimum tradable lot.
- Dynamic number of positions, cash allocation and long/short exposure.
- Monthly scheduled rebalance plus event-driven reassessment.
- Daily monitoring of material news, corporate events, orders, fills and portfolio state.

## Components

1. **Scheduler/orchestrator**: GitHub Actions initially. Prevent overlapping runs; persist run IDs and checkpoints. Scheduled Actions are not a continuous daemon.
2. **Data ingestion**: MOEX ISS, issuer reports/disclosures, corporate events, news and current quotes. Store source, publication timestamp, retrieval timestamp and raw payload hash.
3. **Point-in-time fundamentals**: never make a decision using a report or event before its actual public publication time.
4. **Analyst agents**: financial quality, growth, valuation, industry, news/catalysts and deterioration/short thesis. Scores, confidence and data quality remain separate.
5. **Portfolio manager**: choose long/short/cash weights, position count, sizing and rebalance actions.
6. **Execution adapter**: Finam authentication, account mapping, instrument mapping, order validation, submission, cancellation where supported, fills and reconciliation.
7. **State and audit**: persistent records for inputs, assessments, portfolio snapshots, decisions, order intents, broker responses, fills and operator/system events.
8. **Notifier**: concise Telegram reports; notifications are informational and do not gate execution.

## Autonomous order lifecycle

1. Load and reconcile broker cash, positions, open orders and recent fills.
2. Verify market session, quote freshness, instrument status and trading permissions.
3. Build point-in-time analysis and portfolio target.
4. Generate deterministic order intents with unique idempotency keys.
5. Validate lot size, buying power, short availability/permissions, price collar, exposure and turnover limits.
6. Submit eligible orders automatically.
7. Poll or retrieve order status, record partial/full fills and reconcile broker state.
8. On uncertainty, stale data, API failure or mismatch, stop new submissions and alert. Never blindly retry an order whose broker acceptance is uncertain.
9. Publish a report of what changed and why.

## Automatic safeguards (not manual approvals)

- Master live-trading switch, OFF by default during build and validation.
- Equity-only allowlist and minimum-lot initial sizing.
- Cash/buying-power, instrument permissions and shortability checks.
- Maximum order notional, daily turnover, position and portfolio exposure constraints.
- Stale quote, spread and market-session filters.
- Price collars and supported order-type checks.
- Idempotency and broker-side reconciliation to prevent duplicate orders.
- Fail-closed handling for missing data, authentication errors and inconsistent broker state.
- Emergency stop switch and automatic suspension after repeated execution faults.
- Append-only audit log and Telegram notifications.

No per-order confirmation is required once live mode has been deliberately enabled and the system has passed the rollout gates.

## Infrastructure decision

Use GitHub Actions for the first implementation and controlled scheduled orchestration. Do not use Cloudflare Worker or D1. Actions has finite runtime and schedule latency; it cannot guarantee continuous supervision. Before relying on it for unattended live trading, verify actual run frequency, queue delay, execution duration, concurrency behavior and recovery after missed runs. If those properties are insufficient, deploy the same engine as a continuously running service on a managed host. Keep broker credentials in that runtime's secret manager, not in source control.

## Rollout gates

- Read-only Finam connection and account identity verified.
- Quote, instrument and broker-symbol mapping validated.
- Historical point-in-time data and costs checked.
- Shadow portfolio produces reproducible decisions.
- Execution simulator covers partial fills, rejects, timeouts, duplicate requests and restarts.
- End-to-end reconciliation and emergency stop tested.
- Live activation is a separate deployment configuration change; it is not triggered by merely adding credentials.

## Reporting

Daily: portfolio NAV/equity, cash, positions, exposure, orders, fills, realized/unrealized P&L, costs, data freshness, agent decisions and execution errors.

Monthly: return net of costs, benchmark comparison, drawdown, turnover, long/short contribution, sector concentration, thesis outcomes and model/version attribution.
