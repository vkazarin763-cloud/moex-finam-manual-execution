export interface FinamEnv {
  FINAM_API_SECRET: string;
}

type FinamTokenResponse = { token?: string };
type FinamTokenDetails = {
  account_ids?: string[];
  readonly?: boolean;
  expires_at?: unknown;
};

type Decimal = { value?: string };
type Money = { currency_code?: string; units?: string; nanos?: number };
type FinamPosition = {
  symbol?: string;
  quantity?: Decimal;
  average_price?: Decimal;
  current_price?: Decimal;
  daily_pnl?: Decimal;
  unrealized_pnl?: Decimal;
};
type FinamAccount = {
  account_id?: string;
  type?: string;
  status?: string;
  equity?: Decimal;
  unrealized_profit?: Decimal;
  positions?: FinamPosition[];
  cash?: Money[];
};

const FINAM_API = "https://api.finam.ru";

async function finamJson<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${FINAM_API}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...((init.headers ?? {}) as Record<string, string>)
    },
    signal: AbortSignal.timeout(12_000)
  });

  if (!response.ok) {
    // Do not expose response bodies: they may contain account or auth details.
    throw new Error(`Finam API request failed (HTTP ${response.status})`);
  }

  return await response.json() as T;
}

function decimalValue(value: Decimal | undefined): string | null {
  return typeof value?.value === "string" ? value.value : null;
}

export async function inspectFinamConnection(env: FinamEnv) {
  if (!env.FINAM_API_SECRET) {
    throw new Error("Finam credentials are not configured");
  }

  const auth = await finamJson<FinamTokenResponse>("/v1/sessions", {
    method: "POST",
    body: JSON.stringify({
      secret: env.FINAM_API_SECRET
    })
  });

  if (!auth.token) throw new Error("Finam did not return a session token");

  const details = await finamJson<FinamTokenDetails>("/v1/sessions/details", {
    method: "POST",
    body: JSON.stringify({ token: auth.token })
  });

  const accountIds = Array.isArray(details.account_ids)
    ? details.account_ids.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];

  const accounts = await Promise.all(accountIds.map(async (accountId) => {
    const account = await finamJson<FinamAccount>(
      `/v1/accounts/${encodeURIComponent(accountId)}`,
      { method: "GET", headers: { authorization: `Bearer ${auth.token}` } }
    );

    const positions = Array.isArray(account.positions) ? account.positions : [];
    const cash = Array.isArray(account.cash) ? account.cash : [];

    return {
      accountId,
      type: account.type ?? "unknown",
      status: account.status ?? "unknown",
      equity: decimalValue(account.equity),
      unrealizedProfit: decimalValue(account.unrealized_profit),
      cash: cash.map((item) => ({
        currencyCode: item.currency_code ?? null,
        units: item.units ?? null,
        nanos: item.nanos ?? null
      })),
      positionsCount: positions.length,
      positions: positions.map((position) => ({
        symbol: position.symbol ?? null,
        quantity: decimalValue(position.quantity),
        averagePrice: decimalValue(position.average_price),
        currentPrice: decimalValue(position.current_price),
        dailyPnl: decimalValue(position.daily_pnl),
        unrealizedPnl: decimalValue(position.unrealized_pnl)
      }))
    };
  }));

  return {
    authenticated: true,
    readonly: details.readonly ?? null,
    expiresAt: details.expires_at ?? null,
    accounts
  };
}
