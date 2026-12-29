export function formatTokens(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatUsd(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

export function formatInr(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function pricingLabel(status: "priced" | "unpriced" | "partial"): string {
  switch (status) {
    case "priced": return "Priced";
    case "partial": return "Partially priced";
    default: return "Unpriced";
  }
}

export function costText(usd: number | null, inr: number | null): string {
  const usdText = formatUsd(usd);
  const inrText = formatInr(inr);
  if (usdText && inrText) return `${usdText} · ${inrText}`;
  return usdText ?? inrText ?? "Unpriced";
}

export function pricingStatusBadgeClass(status: "priced" | "unpriced" | "partial"): string {
  switch (status) {
    case "priced": return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "partial": return "bg-amber-500/10 text-amber-700 dark:text-amber-400";
    default: return "bg-muted text-muted-foreground";
  }
}
