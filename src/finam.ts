export interface FinamEnv {
  FINAM_API_SECRET: string;
  FINAM_SOURCE_APP_ID: string;
}

type FinamTokenResponse = { token?: string };
type FinamTokenDetails = {
  account_ids?: string[];
  readonly?: boolean;
  expires_at?: unknown;
};

type FinamAccount = {
  account_id?: string;
  type?: string;
  status?: string;
  positions?: unknown[];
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

export async function inspectFinamConnection(env: FinamEnv) {
  if (!env.FINAM_API_SECRET || !env.FINAM_SOURCE_APP_ID) {
    throw new Error("Finam credentials are not configured");
  }

  const auth = await finamJson<FinamTokenResponse>("/v1/sessions", {
    method: "POST",
    body: JSON.stringify({
      secret: env.FINAM_API_SECRET,
      source_app_id: env.FINAM_SOURCE_APP_ID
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

    return {
      accountId,
      type: account.type ?? "unknown",
      status: account.status ?? "unknown",
      positionsCount: Array.isArray(account.positions) ? account.positions.length : null
    };
  }));

  return {
    authenticated: true,
    readonly: details.readonly ?? null,
    expiresAt: details.expires_at ?? null,
    accounts
  };
}
