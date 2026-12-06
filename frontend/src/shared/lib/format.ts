const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatCentavos(centavos: number): string {
  return moeda.format(centavos / 100);
}
export function formatCentavosInput(centavos: number): string {
  const valor = Math.abs(centavos);
  return `${centavos < 0 ? "-" : ""}${Math.trunc(valor / 100)},${String(valor % 100).padStart(2, "0")}`;
}
export function parsePrecoCentavos(raw: string): number | null {
  const match = /^(?:R\$\s*)?(\d+)(?:[,.](\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const valor = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  if (valor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const resultado = Number(valor);
  return Number.isSafeInteger(resultado) && resultado >= 0 ? resultado : null;
}
export function formatHora(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "--:--" : date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
}
export function formatMesaNumero(numero: number): string { return `Mesa ${String(numero).padStart(2, "0")}`; }
export function formatShortId(uuid: string): string { return `#${uuid.slice(0, 8)}`; }
export function formatShortUuid(id: string): string {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) return formatShortId(id);
  const clean = id.replace(/-/g, "");
  return `#${clean.slice(0, 4)}…${clean.slice(-4)}`;
}
