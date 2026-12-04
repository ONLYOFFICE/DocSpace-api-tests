import { Role } from "@/src/services/token-store";
import { ApiSDK } from "@/src/services/api-sdk";

export const PROMO_CODE = "TEST1USD1";
export const PROMO_AMOUNT = 1;
export const PROMO_CURRENCY = "USD";

// Omitting `promoCode` sends the request without a body.
export async function redeemPromoCode(
  apiSdk: ApiSDK,
  role: Role | "anonymous",
  promoCode?: string,
) {
  const api =
    role === "anonymous" ? apiSdk.forAnonymous() : apiSdk.forRole(role);
  return api.payment.applyPromoCode(
    promoCode === undefined ? {} : { applyPromoCodeRequestDto: { promoCode } },
  );
}

// Bonus money is kept apart from the wallet: GET customer/balance never includes it.
export async function getBonusLots(apiSdk: ApiSDK) {
  const { data } = await apiSdk.forRole("owner").payment.getCustomerGoodwill();
  return data.response?.lots ?? [];
}

export async function getWalletBalance(apiSdk: ApiSDK) {
  const { data } = await apiSdk
    .forRole("owner")
    .payment.getCustomerBalance({ refresh: true });
  return data.response?.subAccounts?.[0]?.amount ?? 0;
}
