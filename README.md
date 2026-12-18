# MOEX Finam Autonomous Execution

A standalone autonomous long/short portfolio execution service for the MOEX experiment. It is isolated from `moex-portfolio-system`.

## Operating model

- The system autonomously researches MOEX equities, evaluates fundamentals, disclosures, news and corporate events, manages the portfolio, and submits orders through the Finam API.
- No per-trade manual confirmation flow.
- Initial live universe: MOEX shares only. Futures are out of scope.
- Initial sizing: minimum available lot, subject to available cash, instrument tradability and exchange constraints.
- The system reports decisions, orders, fills, positions, P&L and errors to the configured Telegram destination.

## Infrastructure

- GitHub repository and GitHub Actions for scheduled orchestration, tests and deployment automation.
- GitHub Actions Secrets for Finam credentials and notification credentials. Never commit secrets or print them in logs.
- Finam API for account, market and order operations.
- Persistent state and append-only audit records for decisions, order intents, submissions, fills and position changes.
- Cloudflare is not part of the target architecture.

GitHub Actions is a scheduled runner, not a continuously running process. The implementation must account for run duration, schedule delays, concurrency, retries and missed runs. If reliable intraday supervision cannot be achieved with scheduled Actions, move the execution runtime to a continuously available host without changing the portfolio engine or exposing credentials.

## Autonomous execution safeguards

Autonomy does not mean unbounded execution. Before live order submission, the engine must enforce:
- an explicit master live-trading switch, defaulting to OFF until deployment and validation are complete;
- equity-only instrument allowlist and minimum-lot sizing in the first phase;
- available-cash and buying-power checks;
- stale-quote and market-session checks;
- duplicate-order/idempotency protection;
- price collars and order-type validation;
- limits on order size, concurrent positions and daily turnover;
- reconciliation against broker orders, fills, cash and positions;
- fail-closed behavior on missing data, API errors, inconsistent state or failed reconciliation;
- an emergency stop switch;
- immutable audit history and notifications.

These controls are automatic. They do not require the user to approve each trade.

## Rollout

1. Read-only Finam authentication and account/position reconciliation.
2. Market data, equity universe and fundamental/news ingestion.
3. Autonomous portfolio decisions in shadow mode, with no orders.
4. Order simulator and end-to-end failure/recovery tests.
5. Controlled live activation after the complete execution path is verified.

Do not enable live trading merely because credentials are present. The live switch stays OFF until the implementation, tests, account mapping and reconciliation are verified.

## Secrets

Configure credentials only in GitHub Actions Secrets. Never share them in chat or commit them to the repository. The exact secret names must be documented alongside the workflow and referenced only through masked environment variables.

## Official API reference

https://api.finam.ru/docs/grpc/
