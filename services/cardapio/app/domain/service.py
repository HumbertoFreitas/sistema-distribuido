from uuid import uuid4
from .errors import NotFound
from .models import Produto, validate_fields
from .repository import ProdutoRepository


class ProdutoService:
    def __init__(self, repository: ProdutoRepository):
        self.repository = repository

    def list(self, role):
        return self.repository.list(only_available=role == 'garcom')

    def get(self, produto_id):
        produto = self.repository.get(produto_id)
        if produto is None:
            raise NotFound()
        return produto

    def create(self, fields):
        return self.repository.create(Produto(id=uuid4(), **validate_fields(fields)))

    def update(self, produto_id, fields):
        return self.repository.update(produto_id, validate_fields(fields))

    def deactivate(self, produto_id):
        self.repository.deactivate(produto_id)
