import json
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from app.domain.errors import ErroValidacao
from app.domain.models import (
    parse_uuid_canonico,
    validar_booleano,
    validar_inteiro_positivo,
)
from app.domain.service import ServicoPedidos
from app.infrastructure.auth import Identidade, exigir_perfis


async def _ler_json_objeto(
    request: Request,
    campos_permitidos: frozenset[str],
    campos_obrigatorios: frozenset[str] = frozenset(),
    permitir_vazio: bool = False,
) -> dict[str, object]:
    content_type = request.headers.get("content-type", "")
    tipo_base = content_type.split(";", 1)[0].strip().lower()
    if tipo_base != "application/json":
        raise ErroValidacao("Content-Type deve ser application/json.")

    corpo_bytes = await request.body()
    if not corpo_bytes:
        raise ErroValidacao("Corpo JSON obrigatório.")
    try:
        dados = json.loads(corpo_bytes)
    except (ValueError, UnicodeDecodeError):
        raise ErroValidacao("JSON malformado.") from None

    if not isinstance(dados, dict):
        raise ErroValidacao("Corpo deve ser um objeto JSON.")

    desconhecidos = set(dados.keys()) - campos_permitidos
    if desconhecidos:
        raise ErroValidacao("Campos desconhecidos não são permitidos.")

    ausentes = campos_obrigatorios - set(dados.keys())
    if ausentes:
        raise ErroValidacao("Campos obrigatórios ausentes.")

    if not permitir_vazio and not dados:
        raise ErroValidacao("Requisição sem campos para atualizar.")

    return dados


async def exigir_sem_corpo(request: Request) -> None:
    if await request.body():
        raise ErroValidacao("Esta operação não recebe corpo.")


def _parse_path_uuid(valor: str, campo: str) -> UUID:
    return parse_uuid_canonico(valor, campo)


def _servico(request: Request) -> ServicoPedidos:
    return request.app.state.servico


def criar_roteador() -> APIRouter:
    router = APIRouter()

    @router.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @router.get("/ready")
    def ready(request: Request):
        if request.app.state.repositorio.verificar_pronto():
            return {"status": "ok"}
        return JSONResponse(status_code=503, content={"status": "not_ready"})

    @router.get("/api/mesas")
    def listar_mesas(
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom", "gerente")),
    ) -> list[dict[str, object]]:
        mesas = _servico(request).listar_mesas(identidade)
        return [mesa.to_dict() for mesa in mesas]

    @router.post("/api/mesas", status_code=201)
    async def criar_mesa(
        request: Request,
        _identidade: Identidade = Depends(exigir_perfis("gerente")),
    ) -> dict[str, object]:
        dados = await _ler_json_objeto(
            request,
            campos_permitidos=frozenset({"numero"}),
            campos_obrigatorios=frozenset({"numero"}),
        )
        numero = validar_inteiro_positivo(dados["numero"], "numero")
        mesa = _servico(request).criar_mesa(numero)
        return mesa.to_dict()

    @router.patch("/api/mesas/{id}")
    async def atualizar_mesa(
        id: str,
        request: Request,
        _identidade: Identidade = Depends(exigir_perfis("gerente")),
    ) -> dict[str, object]:
        mesa_id = _parse_path_uuid(id, "id")
        dados = await _ler_json_objeto(
            request,
            campos_permitidos=frozenset({"numero", "ativa"}),
            permitir_vazio=False,
        )
        numero = (
            validar_inteiro_positivo(dados["numero"], "numero")
            if "numero" in dados
            else None
        )
        ativa = validar_booleano(dados["ativa"], "ativa") if "ativa" in dados else None
        mesa = _servico(request).atualizar_mesa(mesa_id, numero=numero, ativa=ativa)
        return mesa.to_dict()

    @router.delete("/api/mesas/{id}", status_code=204, dependencies=[Depends(exigir_sem_corpo)])
    def desativar_mesa(
        id: str,
        request: Request,
        _identidade: Identidade = Depends(exigir_perfis("gerente")),
    ) -> Response:
        mesa_id = _parse_path_uuid(id, "id")
        _servico(request).desativar_mesa(mesa_id)
        return Response(status_code=204)

    @router.post("/api/pedidos", status_code=201)
    async def abrir_pedido(
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom")),
    ) -> dict[str, object]:
        dados = await _ler_json_objeto(
            request,
            campos_permitidos=frozenset({"mesaId"}),
            campos_obrigatorios=frozenset({"mesaId"}),
        )
        mesa_id = parse_uuid_canonico(dados["mesaId"], "mesaId")
        pedido = _servico(request).abrir_pedido(mesa_id, identidade)
        return pedido.to_dict()

    @router.get("/api/pedidos")
    def listar_pedidos(
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom", "gerente")),
    ) -> list[dict[str, object]]:
        pedidos = _servico(request).listar_pedidos(identidade)
        return [pedido.to_dict() for pedido in pedidos]

    @router.get("/api/pedidos/{id}")
    def obter_pedido(
        id: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom", "gerente")),
    ) -> dict[str, object]:
        pedido_id = _parse_path_uuid(id, "id")
        pedido = _servico(request).obter_pedido(pedido_id, identidade)
        return pedido.to_dict()

    @router.post("/api/pedidos/{id}/itens", status_code=201)
    async def adicionar_item(
        id: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom")),
    ) -> dict[str, object]:
        pedido_id = _parse_path_uuid(id, "id")
        dados = await _ler_json_objeto(
            request,
            campos_permitidos=frozenset({"produtoId", "quantidade"}),
            campos_obrigatorios=frozenset({"produtoId", "quantidade"}),
        )
        produto_id = parse_uuid_canonico(dados["produtoId"], "produtoId")
        quantidade = validar_inteiro_positivo(dados["quantidade"], "quantidade")
        item = _servico(request).adicionar_item(pedido_id, identidade, produto_id, quantidade)
        return item.to_dict()

    @router.delete(
        "/api/pedidos/{id}/itens/{itemId}",
        status_code=204,
        dependencies=[Depends(exigir_sem_corpo)],
    )
    def retirar_item(
        id: str,
        itemId: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom")),
    ) -> Response:
        pedido_id = _parse_path_uuid(id, "id")
        item_id = _parse_path_uuid(itemId, "itemId")
        _servico(request).retirar_item(pedido_id, item_id, identidade)
        return Response(status_code=204)

    @router.post("/api/pedidos/{id}/lotes")
    async def confirmar_lote(
        id: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom")),
    ) -> JSONResponse:
        pedido_id = _parse_path_uuid(id, "id")
        dados = await _ler_json_objeto(
            request,
            campos_permitidos=frozenset({"loteId"}),
            campos_obrigatorios=frozenset({"loteId"}),
        )
        lote_id = parse_uuid_canonico(dados["loteId"], "loteId")
        lote, criado_agora = _servico(request).confirmar_lote(pedido_id, lote_id, identidade)
        return JSONResponse(status_code=201 if criado_agora else 200, content=lote.to_dict())

    @router.post(
        "/api/pedidos/{id}/lotes/{loteId}/entregar",
        dependencies=[Depends(exigir_sem_corpo)],
    )
    def entregar_lote(
        id: str,
        loteId: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom")),
    ) -> dict[str, object]:
        pedido_id = _parse_path_uuid(id, "id")
        lote_id = _parse_path_uuid(loteId, "loteId")
        lote = _servico(request).entregar_lote(pedido_id, lote_id, identidade)
        return lote.to_dict()

    @router.post(
        "/api/pedidos/{id}/encerrar",
        dependencies=[Depends(exigir_sem_corpo)],
    )
    def encerrar_pedido(
        id: str,
        request: Request,
        identidade: Identidade = Depends(exigir_perfis("garcom", "gerente")),
    ) -> dict[str, object]:
        pedido_id = _parse_path_uuid(id, "id")
        pedido = _servico(request).encerrar_pedido(pedido_id, identidade)
        return pedido.to_dict()

    return router
