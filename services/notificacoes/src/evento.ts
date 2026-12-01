export const uuidPattern = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const uuid = { type: "string", pattern: uuidPattern };
const positivo = { type: "integer", minimum: 1, maximum: 2147483647 };
const dataUtc = { type: "string", format: "date-time", pattern: "(Z|\\+00:00)$" };

export type EventoPronto = {
  eventId: string; tipo: "pedido.pronto"; ocorridoEm: string;
  pedidoId: string; loteId: string; mesaNumero: number; garcomId: string;
  versao: number; status: "pronto"; criadoEm: string;
  itens: { id: string; nomeProduto: string; quantidade: number; removido: boolean }[];
};

export const schemaPronto = {
  type: "object", additionalProperties: false,
  required: ["eventId", "tipo", "ocorridoEm", "pedidoId", "loteId", "mesaNumero", "garcomId", "versao", "status", "criadoEm", "itens"],
  properties: {
    eventId: uuid, tipo: { const: "pedido.pronto" }, ocorridoEm: dataUtc,
    pedidoId: uuid, loteId: uuid, mesaNumero: positivo, garcomId: uuid,
    versao: positivo, status: { const: "pronto" }, criadoEm: dataUtc,
    itens: {
      type: "array", minItems: 1,
      items: {
        type: "object", additionalProperties: false,
        required: ["id", "nomeProduto", "quantidade", "removido"],
        properties: { id: uuid, nomeProduto: { type: "string", pattern: "\\S" }, quantidade: positivo, removido: { type: "boolean" } },
      },
    },
  },
};

export function lerEvento(body: Buffer, validar: (data: unknown) => boolean): EventoPronto | null {
  try {
    const payload: unknown = JSON.parse(body.toString("utf8"));
    if (!validar(payload)) return null;
    const evento = payload as EventoPronto;
    if (new Set(evento.itens.map(i => i.id)).size !== evento.itens.length ||
        !evento.itens.some(i => !i.removido)) return null;
    return evento;
  } catch {
    return null;
  }
}
