// Prices are stored as integers in the currency's minor unit (cents, or yen for JPY).

const currencies = new Set(Intl.supportedValuesOf("currency"));

export function isCurrency(code: string) {
  return currencies.has(code);
}

function fractionDigits(currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

// "12.50" / "12,5" → 1250. Null for anything that isn't a plain non-negative amount.
export function parsePrice(text: string, currency: string): number | null {
  const digits = fractionDigits(currency);
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  if (fraction.length > digits) return null;
  const minor = Number(whole + fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function formatPrice(minor: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(minor / 10 ** fractionDigits(currency));
}

// 1250 → "12.50": the inverse of parsePrice, for prefilling edit forms.
export function toPriceInput(minor: number, currency: string) {
  const digits = fractionDigits(currency);
  return (minor / 10 ** digits).toFixed(digits);
}
