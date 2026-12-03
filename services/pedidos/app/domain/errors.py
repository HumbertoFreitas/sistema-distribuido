class ErroDominio(Exception):
    """Exceção base de domínio mapeada para o envelope HTTP comum."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        extra: dict[str, object] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra

    def to_payload(self) -> dict[str, object]:
        corpo: dict[str, object] = {"code": self.code, "message": self.message}
        if self.extra:
            corpo.update(self.extra)
        return {"error": corpo}


class ErroValidacao(ErroDominio):
    def __init__(self, message: str = "Dados inválidos.") -> None:
        super().__init__(400, "VALIDATION_ERROR", message)


class ErroNaoAutenticado(ErroDominio):
    def __init__(self, message: str = "Autenticação inválida ou ausente.") -> None:
        super().__init__(401, "UNAUTHORIZED", message)


class ErroAcessoNegado(ErroDominio):
    def __init__(self, message: str = "Acesso negado.") -> None:
        super().__init__(403, "ACCESS_DENIED", message)


class ErroNaoEncontrado(ErroDominio):
    def __init__(self, message: str = "Recurso não encontrado.") -> None:
        super().__init__(404, "NOT_FOUND", message)


class ErroMesaOcupada(ErroDominio):
    def __init__(self, message: str = "Mesa já possui comanda aberta.") -> None:
        super().__init__(409, "MESA_OCUPADA", message)


class ErroEstadoInvalido(ErroDominio):
    def __init__(self, message: str = "Estado atual não permite esta operação.") -> None:
        super().__init__(409, "INVALID_STATE", message)


class ErroProdutoIndisponivel(ErroDominio):
    def __init__(self, message: str = "Produto indisponível no cardápio.") -> None:
        super().__init__(409, "PRODUTO_INDISPONIVEL", message)


class ErroDependenciaIndisponivel(ErroDominio):
    def __init__(
        self,
        message: str = "Serviço dependente temporariamente indisponível.",
        extra: dict[str, object] | None = None,
    ) -> None:
        super().__init__(503, "DEPENDENCY_UNAVAILABLE", message, extra=extra)
