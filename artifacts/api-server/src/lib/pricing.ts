export type Currency = "EUR" | "CHF";

export interface PricingVariantInput {
  variantId: number;
  quantity: number;
  priceEurCents: number;
  priceChfCents: number;
}

export interface PromoRuleInput {
  id: number;
  code: string;
  discountType: string; // 'percentage' | 'fixed_eur_chf'
  value: number;
  valueChf: number | null;
  minSpendEurCents: number;
  minSpendChfCents: number;
  maxUsesTotal: number | null;
  maxUsesPerCustomer: number | null;
  usedCount: number;
  reservedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  active: boolean;
}

export interface ShippingRuleInput {
  countryCode: string;
  flatRateEurCents: number;
  flatRateChfCents: number;
  freeShippingThresholdEurCents: number | null;
  freeShippingThresholdChfCents: number | null;
  vatRatePercent: number;
  active: boolean;
}

export function getVariantUnitPriceCents(
  variant: { priceEurCents: number; priceChfCents: number },
  currency: Currency,
): number {
  return currency === "CHF" ? variant.priceChfCents : variant.priceEurCents;
}

export function calculateSubtotalCents(
  items: PricingVariantInput[],
  currency: Currency,
): number {
  let subtotal = 0;
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("Invalid item quantity");
    }
    const unit = getVariantUnitPriceCents(item, currency);
    subtotal += unit * item.quantity;
  }
  return subtotal;
}

export function validateAndCalculatePromoDiscount(params: {
  promo: PromoRuleInput;
  subtotalCents: number;
  currency: Currency;
  customerPriorUses: number;
  now?: Date;
}): { valid: true; discountCents: number } | { valid: false; reason: string } {
  const { promo, subtotalCents, currency, customerPriorUses } = params;
  const now = params.now ?? new Date();

  if (!promo.active) {
    return { valid: false, reason: "This promo code is no longer active." };
  }
  if (promo.startsAt && now < promo.startsAt) {
    return { valid: false, reason: "This promo code is not active yet." };
  }
  if (promo.endsAt && now > promo.endsAt) {
    return { valid: false, reason: "This promo code has expired." };
  }

  const minSpend =
    currency === "CHF" ? promo.minSpendChfCents : promo.minSpendEurCents;
  if (subtotalCents < minSpend) {
    const formatted = (minSpend / 100).toFixed(2);
    return {
      valid: false,
      reason: `Minimum order of ${currency} ${formatted} required for this code.`,
    };
  }

  if (
    promo.maxUsesTotal !== null &&
    promo.usedCount + promo.reservedCount >= promo.maxUsesTotal
  ) {
    return {
      valid: false,
      reason: "This promo code has reached its total usage limit.",
    };
  }

  if (
    promo.maxUsesPerCustomer !== null &&
    customerPriorUses >= promo.maxUsesPerCustomer
  ) {
    return {
      valid: false,
      reason: "You have already used this promo code the maximum number of times.",
    };
  }

  let discountCents = 0;
  if (promo.discountType === "percentage") {
    const pct = Math.min(100, Math.max(0, promo.value));
    discountCents = Math.round((subtotalCents * pct) / 100);
  } else {
    const fixed =
      currency === "CHF" ? (promo.valueChf ?? promo.value) : promo.value;
    discountCents = Math.max(0, fixed);
  }

  discountCents = Math.min(discountCents, subtotalCents);
  return { valid: true, discountCents };
}

export function calculateShippingCents(params: {
  rate: ShippingRuleInput | null;
  discountedSubtotalCents: number;
  currency: Currency;
}): number {
  const { rate, discountedSubtotalCents, currency } = params;
  if (!rate || !rate.active) return 0;
  if (discountedSubtotalCents <= 0) return 0;

  const threshold =
    currency === "CHF"
      ? rate.freeShippingThresholdChfCents
      : rate.freeShippingThresholdEurCents;
  if (threshold !== null && discountedSubtotalCents >= threshold) {
    return 0;
  }

  return currency === "CHF" ? rate.flatRateChfCents : rate.flatRateEurCents;
}

/**
 * Prices are VAT-inclusive. Extracts the included VAT portion from the gross total.
 */
export function calculateIncludedVatCents(
  grossTotalCents: number,
  vatRatePercent: number,
): number {
  if (grossTotalCents <= 0 || vatRatePercent <= 0) return 0;
  return Math.round((grossTotalCents * vatRatePercent) / (100 + vatRatePercent));
}
