from concurrent.futures import ThreadPoolExecutor
import logging
from app.domain.models import parse_canonical_uuid
from app.domain.errors import DependencyUnavailableError
import grpc
from . import cardapio_pb2, cardapio_pb2_grpc

logger = logging.getLogger(__name__)


class CardapioServicer(cardapio_pb2_grpc.CardapioServicer):
    def __init__(self, repository):
        self.repository = repository

    def ValidarProduto(self, request, context):
        try:
            produto_id = parse_canonical_uuid(request.produto_id)
        except ValueError:
            logger.warning('gRPC ValidarProduto rejeitado: INVALID_ARGUMENT')
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, 'UUID inválido')
        try:
            produto = self.repository.get(produto_id)
            response = None if produto is None else cardapio_pb2.ValidarProdutoResponse(
                produto_id=str(produto.id), nome=produto.nome, preco_centavos=produto.preco_centavos,
                disponivel=produto.ativo and produto.disponivel,
            )
        except DependencyUnavailableError:
            logger.error('gRPC ValidarProduto indisponível para produto_id=%s', produto_id)
            context.abort(grpc.StatusCode.UNAVAILABLE, 'Serviço temporariamente indisponível.')
        except grpc.RpcError:
            raise
        except Exception:
            logger.exception('gRPC ValidarProduto falhou inesperadamente para produto_id=%s', produto_id)
            context.abort(grpc.StatusCode.INTERNAL, 'Erro interno do servidor.')
        if produto is None:
            logger.info('gRPC ValidarProduto produto_id=%s status=NOT_FOUND', produto_id)
            context.abort(grpc.StatusCode.NOT_FOUND, 'Produto não encontrado')
        logger.info('gRPC ValidarProduto produto_id=%s disponivel=%s', produto_id, response.disponivel)
        return response


class RunningServer:
    """Track lifecycle and the underlying gRPC server's live state."""
    def __init__(self, server):
        self._server = server
        self._started = False
        self._stopped = False

    def start(self):
        self._server.start()
        self._started = True

    def is_running(self):
        state = self._server._state
        with state.lock:
            return (self._started and not self._stopped
                    and state.stage.value == 'started'
                    and not state.termination_event.is_set())

    def stop(self, grace):
        self._stopped = True
        return self._server.stop(grace)



def start_server(repository, host, port):
    executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix='cardapio-grpc')
    server = grpc.server(executor)
    try:
        cardapio_pb2_grpc.add_CardapioServicer_to_server(CardapioServicer(repository), server)
        bound_port = server.add_insecure_port(f'{host}:{port}')
        if not bound_port:
            raise RuntimeError('Não foi possível abrir porta gRPC')
        running = RunningServer(server)
        running.start()
        logger.info('Servidor gRPC do cardápio iniciado em %s:%s', host, bound_port)
        return running, executor, bound_port
    except BaseException:
        server.stop(0).wait()
        executor.shutdown(wait=True)
        raise
