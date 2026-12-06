# Read-only public signal feed polling

The Worker reads the fixed public JSON feed from:

`https://raw.githubusercontent.com/vkazarin763-cloud/moex-portfolio-system/main/data/public_signal_feed.json`

The scheduled trigger polls every five minutes. It accepts schema version 1 only,
requires a recent feed snapshot (20 minutes maximum), and independently checks
signal ID, qualified symbol, instrument type, LONG/SHORT direction, positive
prices and the 72-hour signal age limit.

The existing `external_signal_deliveries` D1 table is used for idempotent
Telegram delivery. This requires migration `0003_external_signal_deliveries.sql`
to have been applied before deployment. The poller does not add a secret and
does not accept an arbitrary feed URL.

Telegram messages are informational previews only. No execution draft is created,
no Finam order API is called, and `REAL_TRADING_ENABLED=false` remains unchanged.
A message may be retried if Telegram accepts it but the subsequent D1 update fails;
delivery is at-least-once across that narrow failure window.

Do not deploy or apply the D1 migration as part of this change without separate
approval.
