import { APIRequestContext } from "@playwright/test";
import { Role, TokenStore } from "@/src/services/token-store";
import { ApiSDK } from "@/src/services/api-sdk";

export const PROMO_CODE = "TEST1USD1";
export const PROMO_AMOUNT = 1;
export const PROMO_CURRENCY = "USD";

// POST /api/2.0/portal/payment/promocode is not in the SDK yet, so it is called directly.
export async function redeemPromoCode(
  request: APIRequestContext,
  tokenStore: TokenStore,
  role: Role | "anonymous",
  body?: unknown,
) {
  const headers: Record<string, string> = {
    Origin: tokenStore.portalBaseUrl,
    "Content-Type": "application/json",
  };
  if (role !== "anonymous") {
    headers.Authorization = `Bearer ${tokenStore.getToken(role)}`;
  }

  const response = await request.post(
    `${tokenStore.portalBaseUrl}/api/2.0/portal/payment/promocode`,
    body === undefined ? { headers } : { headers, data: body },
  );
  const text = await response.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status(), data };
}

// `sources` is returned by the server but not described in the SDK OperationDto yet.
type OperationSource = { subAccount: number; isBonus: boolean; amount: number };

// A redeemed promo code is a GoodwillCredit paid into the bonus sub-account,
// which GET customer/balance does not report.
export async function getBonusCredits(apiSdk: ApiSDK) {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 1);
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + 1);

  const { data } = await apiSdk.forRole("owner").payment.getCustomerOperations({
    offset: 0,
    limit: 100,
    credit: true,
    debit: false,
    startDate: startDate.toISOString().slice(0, 19),
    endDate: endDate.toISOString().slice(0, 19),
  });

  return (data.response?.collection ?? [])
    .filter((op) => String(op.type) === "GoodwillCredit")
    .map((op) => ({
      credit: op.credit,
      currency: op.currency,
      sources: ((op as unknown as { sources?: OperationSource[] }).sources ??
        []) as OperationSource[],
    }));
}

export async function getWalletBalance(apiSdk: ApiSDK) {
  const { data } = await apiSdk
    .forRole("owner")
    .payment.getCustomerBalance({ refresh: true });
  return data.response?.subAccounts?.[0]?.amount ?? 0;
}
