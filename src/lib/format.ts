export const money = (n: number, currency = "USD", digits = 0) => new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
export const num = (n: number) => (Math.abs(n) >= 100 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
export const days = (n: number | null) => (n === null ? "–" : n <= 0 ? "today" : n === 1 ? "tomorrow" : `${n} days`);
