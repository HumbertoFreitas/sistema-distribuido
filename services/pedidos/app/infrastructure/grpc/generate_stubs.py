"""Execute com `python -m app.infrastructure.grpc.generate_stubs` na raiz do serviço."""
import os
from pathlib import Path


def _resolve_proto_path(output: Path, proto_path: str | None = None) -> Path:
    explicit = proto_path or os.getenv("CARDAPIO_PROTO_PATH")
    if explicit:
        candidate = Path(explicit).resolve()
        if candidate.is_file():
            return candidate
        raise FileNotFoundError(f"Proto não encontrado em: {candidate}")
    for parent in output.parents:
        candidate = parent / "docs" / "API" / "cardapio.proto"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("Não foi possível localizar docs/API/cardapio.proto")


def generate(proto_path: str | None = None) -> None:
    from grpc_tools import protoc

    output = Path(__file__).resolve().parent
    source = _resolve_proto_path(output, proto_path)
    result = protoc.main(
        [
            "grpc_tools.protoc",
            f"-I{source.parent}",
            f"--python_out={output}",
            f"--grpc_python_out={output}",
            str(source),
        ]
    )
    if result:
        raise RuntimeError(f"protoc terminou com código {result}")
    stub = output / "cardapio_pb2_grpc.py"
    stub.write_text(
        stub.read_text(encoding="utf-8").replace(
            "import cardapio_pb2 as cardapio__pb2",
            "from . import cardapio_pb2 as cardapio__pb2",
        ),
        encoding="utf-8",
    )


if __name__ == "__main__":
    generate()
