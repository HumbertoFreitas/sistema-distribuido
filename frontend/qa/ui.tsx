import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/Input";
import { SearchInput } from "@/shared/components/ui/SearchInput";
import { Badge } from "@/shared/components/ui/Badge";
import { AlertBanner } from "@/shared/components/ui/AlertBanner";
import { AvatarIniciais } from "@/shared/components/ui/AvatarIniciais";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { IconActionButton } from "@/shared/components/ui/IconActionButton";
import { Modal } from "@/shared/components/ui/Modal";
import { Drawer } from "@/shared/components/ui/Drawer";
import { PopoverAcoes } from "@/shared/components/ui/PopoverAcoes";
import { ComboboxPesquisavel } from "@/shared/components/ui/ComboboxPesquisavel";
import { PageHeader } from "@/shared/components/PageHeader";
import { BotaoVisibilidadeSenha } from "@/features/auth/components/BotaoVisibilidadeSenha";
import "@/shared/styles/index.css";

// Fixture de componentes isolados: não representa dados ou integrações do restaurante.
export function VerificacaoUI() {
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [produto, setProduto] = useState("");
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [acao, setAcao] = useState("");
  const [escuro, setEscuro] = useState(false);
  const [itens, setItens] = useState(true);

  return <main className="mx-auto max-w-3xl space-y-8 px-5 py-8">
    <PageHeader title="Componentes do restaurante" subtitle="Verificação isolada da biblioteca de interface.">
      <Button variant="outline" onClick={() => { setEscuro(!escuro); document.documentElement.classList.toggle("dark", !escuro); }}>Alternar tema</Button>
    </PageHeader>
    <section aria-label="Estados" className="space-y-4">
      <AlertBanner titulo="Pedido atualizado" icone={<Check className="size-4" />} variante="success">O estado foi consultado novamente.</AlertBanner>
      <div className="flex flex-wrap items-center gap-3"><Badge variante="warning">Aguardando</Badge><Badge variante="info">Em preparo</Badge><Badge variante="success">Pronto</Badge><Badge variante="destructive">Erro</Badge><Badge>Rascunho</Badge><AvatarIniciais nome="Maria Silva" /><span>Maria Silva</span></div>
    </section>
    <section aria-label="Campos" className="space-y-5">
      <Input label="Usuário" autoComplete="username" helperText="Use sua conta do restaurante." />
      <Input label="Senha" type={senhaVisivel ? "text" : "password"} autoComplete="current-password"
        acaoDireita={<BotaoVisibilidadeSenha visivel={senhaVisivel} onAlternar={() => setSenhaVisivel(!senhaVisivel)} />} />
      <Input label="Nome do produto" error="Informe o nome do produto." />
      <Input label="Campo desabilitado" disabled value="Indisponível" />
      <SearchInput ariaLabel="Buscar produtos" valor={busca} onChange={setBusca} />
      <SegmentedControl ariaLabel="Estado dos lotes" valor={filtro} onChange={setFiltro} opcoes={[{ valor: "todos", rotulo: "Todos" }, { valor: "prontos", rotulo: "Prontos" }]} />
      <ComboboxPesquisavel rotulo="Produto" valorSelecionado={produto} onSelecionar={setProduto}
        opcoes={itens ? [{ valor: "cafe", rotulo: "Café", subtitulo: "Bebida quente" }, { valor: "salada", rotulo: "Salada", badge: "Disponível" }, { valor: "suco", rotulo: "Suco", desabilitada: true }] : []} />
      <Button variant="ghost" onClick={() => { setProduto(""); setItens(!itens); }}>Alternar lista vazia</Button>
      <p>Selecionado: <output>{produto || "nenhum"}</output></p>
    </section>
    <section aria-label="Ações" className="flex flex-wrap items-center gap-3">
      <Button onClick={() => setModal(true)}>Abrir modal</Button><Button variant="outline" onClick={() => setDrawer(true)}>Abrir painel</Button>
      <Button disabled>Salvando</Button><Button variant="destructive">Remover item</Button>
      <IconActionButton label="Editar item" onClick={() => setAcao("Edição selecionada")}><Pencil aria-hidden="true" /></IconActionButton>
      <PopoverAcoes rotulo="Ações do item" gatilho={<Button variant="outline">Mais ações</Button>}>
        {fechar => <Button variant="ghost" onClick={() => { setAcao("Detalhes selecionados"); fechar(); }}>Ver detalhes</Button>}
      </PopoverAcoes>
      <output>{acao}</output>
    </section>
    <Modal isOpen={modal} onClose={() => setModal(false)} titulo="Revisar item" subtitulo="Confira o item antes de continuar." fecharBloqueado={bloqueado}>
      <div className="space-y-4"><Input label="Observação" /><Button onClick={() => setBloqueado(!bloqueado)}>{bloqueado ? "Concluir ação" : "Bloquear fechamento"}</Button></div>
    </Modal>
    <Drawer isOpen={drawer} onClose={() => setDrawer(false)} titulo="Detalhes da comanda">
      <div className="space-y-4"><p>Nome extenso de um produto para conferir a quebra de texto em telas pequenas e com ampliação.</p><Input label="Quantidade" type="number" min={1} defaultValue={1} /></div>
    </Drawer>
  </main>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><VerificacaoUI /></StrictMode>);
