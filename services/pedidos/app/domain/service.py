from typing import Protocol
from uuid import UUID

from app.domain.errors import ErroDependenciaIndisponivel
from app.domain.models import ItemPedido, Lote, Mesa, Pedido
from app.infrastructure.auth import Identidade, exigir_titular_ou_gerente
from app.infrastructure.cozinha_client import ClienteCozinha
from app.infrastructure.grpc.client import ValidadorCardapio


class PublicadorEventos(Protocol):
    """Porta de publicação imediata de eventos pendentes de um lote."""

    def publicar_lote(self, lote_id: UUID) -> bool:
        ...


class PublicadorNulo:
    """Publicador de fallback quando o worker AMQP não foi acoplado."""

    def publicar_lote(self, lote_id: UUID) -> bool:
        return False


class ServicoPedidos:
    """Orquestração dos casos de uso do domínio de Mesas e Pedidos."""

    def __init__(
        self,
        repositorio,
        cardapio: ValidadorCardapio,
        cozinha: ClienteCozinha,
        publicador: PublicadorEventos | None = None,
    ) -> None:
        self._repo = repositorio
        self._cardapio = cardapio
        self._cozinha = cozinha
        self._publicador = publicador or PublicadorNulo()

    def listar_mesas(self, identidade: Identidade) -> list[Mesa]:
        return self._repo.listar_mesas(identidade)

    def criar_mesa(self, numero: int) -> Mesa:
        return self._repo.criar_mesa(numero)

    def atualizar_mesa(
        self,
        mesa_id: UUID,
        numero: int | None = None,
        ativa: bool | None = None,
    ) -> Mesa:
        return self._repo.atualizar_mesa(mesa_id, numero=numero, ativa=ativa)

    def desativar_mesa(self, mesa_id: UUID) -> None:
        self._repo.desativar_mesa(mesa_id)

    def abrir_pedido(self, mesa_id: UUID, identidade: Identidade) -> Pedido:
        return self._repo.abrir_pedido(mesa_id, identidade.sub)

    def listar_pedidos(self, identidade: Identidade) -> list[Pedido]:
        return self._repo.listar_pedidos(identidade)

    def obter_pedido(self, pedido_id: UUID, identidade: Identidade) -> Pedido:
        pedido = self._repo.obter_pedido(pedido_id)
        exigir_titular_ou_gerente(identidade, pedido.garcom_id)
        return pedido

    def adicionar_item(
        self,
        pedido_id: UUID,
        identidade: Identidade,
        produto_id: UUID,
        quantidade: int,
    ) -> ItemPedido:
        self._repo.verificar_pedido_aberto_para_adicao(pedido_id, identidade)
        produto = self._cardapio.validar_produto(produto_id)
        return self._repo.adicionar_item(pedido_id, identidade, produto, quantidade)

    def retirar_item(
        self,
        pedido_id: UUID,
        item_id: UUID,
        identidade: Identidade,
    ) -> None:
        situacao, lote_id = self._repo.preparar_retirada_item(pedido_id, item_id, identidade)
        if situacao != "lote_confirmado":
            return
        assert lote_id is not None
        snapshot = self._cozinha.retirar_item(lote_id, item_id)
        self._repo.aplicar_snapshot_cozinha(lote_id, snapshot)

    def confirmar_lote(
        self,
        pedido_id: UUID,
        lote_id: UUID,
        identidade: Identidade,
    ) -> tuple[Lote, bool]:
        lote, criado_agora = self._repo.confirmar_lote(pedido_id, lote_id, identidade)
        if lote.envio_pendente:
            publicado = self._publicador.publicar_lote(lote_id)
            if not publicado:
                raise ErroDependenciaIndisponivel(
                    "Operação gravada; publicação para a cozinha pendente. Tente novamente com o mesmo loteId.",
                    extra={"loteId": str(lote_id), "envioPendente": True},
                )
            atualizado = self._repo.obter_lote(lote_id)
            if atualizado is not None:
                lote = atualizado
            else:
                lote = Lote(
                    id=lote.id,
                    pedido_id=lote.pedido_id,
                    status=lote.status,
                    versao_cozinha=lote.versao_cozinha,
                    criado_em=lote.criado_em,
                    envio_pendente=False,
                )
        return lote, criado_agora

    def entregar_lote(
        self,
        pedido_id: UUID,
        lote_id: UUID,
        identidade: Identidade,
    ) -> Lote:
        return self._repo.registrar_entrega_lote(pedido_id, lote_id, identidade)

    def encerrar_pedido(self, pedido_id: UUID, identidade: Identidade) -> Pedido:
        return self._repo.encerrar_pedido(pedido_id, identidade)
