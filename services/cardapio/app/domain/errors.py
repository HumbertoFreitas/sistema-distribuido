class DomainError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


class DependencyUnavailableError(DomainError):
    def __init__(self):
        super().__init__(503, 'DEPENDENCY_UNAVAILABLE', 'Serviço temporariamente indisponível.')


class NotFound(DomainError):
    def __init__(self):
        super().__init__(404, 'NOT_FOUND', 'Produto não encontrado')


class InvalidState(DomainError):
    def __init__(self):
        super().__init__(409, 'INVALID_STATE', 'Produto desativado')
