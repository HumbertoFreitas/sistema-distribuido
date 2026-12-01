import type { FastifyInstance } from 'fastify';
const codes = { 400: 'VALIDATION_ERROR', 401: 'UNAUTHORIZED', 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 503: 'DEPENDENCY_UNAVAILABLE', 500: 'INTERNAL_ERROR' } as const;
export type ErrorStatus = keyof typeof codes;
const messages: Record<ErrorStatus, string> = { 400: 'Requisição inválida.', 401: 'Credencial ou token inválido.', 404: 'Recurso não encontrado.', 405: 'Método não permitido.', 503: 'Dependência indisponível.', 500: 'Erro interno.' };
export function envelope(status: ErrorStatus) { return { error: { code: codes[status], message: messages[status] } }; }
export class GatewayError extends Error {
  constructor(public statusCode: ErrorStatus) { super(messages[statusCode]); }
}
export function registerErrors(app: FastifyInstance) {
  app.setErrorHandler((error, request, reply) => {
    let status: ErrorStatus = 500;
    if (error instanceof GatewayError) status = error.statusCode;
    else if (error instanceof Error && ('validation' in error || ('statusCode' in error && [400, 413, 415].includes(Number(error.statusCode))))) status = 400;
    if (status === 500) request.log.error({ event: 'unexpected_gateway_error' }, 'Unexpected gateway error');
    reply.code(status).send(envelope(status));
  });
}
