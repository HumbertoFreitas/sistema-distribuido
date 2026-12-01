from app.domain.models import parse_canonical_uuid
from app.domain.errors import DomainError
from fastapi import APIRouter, Depends, Request, Response
from app.infrastructure.auth import require_roles
from .schemas import ProdutoCreate, ProdutoPatch, ProdutoResponse

router = APIRouter(prefix='/api/produtos')
manager = require_roles('gerente')


def canonical_id(id: str):
    try:
        return parse_canonical_uuid(id)
    except ValueError:
        raise DomainError(400, 'VALIDATION_ERROR', 'UUID inválido') from None


@router.get('', response_model=list[ProdutoResponse])
def list_produtos(request: Request, identity=Depends(require_roles('garcom', 'gerente'))):
    return request.app.state.service.list(identity.role)


@router.post('', status_code=201, response_model=ProdutoResponse, dependencies=[Depends(manager)])
def create_produto(body: ProdutoCreate, request: Request):
    return request.app.state.service.create(body.model_dump())


@router.patch('/{id}', response_model=ProdutoResponse, dependencies=[Depends(manager)])
def patch_produto(body: ProdutoPatch, request: Request, id=Depends(canonical_id)):
    return request.app.state.service.update(id, body.model_dump(exclude_unset=True))


@router.delete('/{id}', status_code=204, dependencies=[Depends(manager)])
def delete_produto(request: Request, id=Depends(canonical_id)):
    request.app.state.service.deactivate(id)
    return Response(status_code=204)
