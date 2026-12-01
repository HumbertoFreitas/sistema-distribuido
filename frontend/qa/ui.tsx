import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Check, Eye, EyeOff, Pencil, Search, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Field, FieldLabel, FieldDescription, FieldError } from "@/shared/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupButton } from "@/shared/components/ui/input-group";
import { Badge } from "@/shared/components/ui/badge";
import { Alert, AlertTitle, AlertDescription } from "@/shared/components/ui/alert";
import { Avatar, AvatarFallback } from "@/shared/components/ui/avatar";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from "@/shared/components/ui/dialog";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle } from "@/shared/components/ui/sheet";
import { Popover, PopoverTrigger, PopoverContent } from "@/shared/components/ui/popover";
import { Combobox, ComboboxInput, ComboboxContent, ComboboxEmpty, ComboboxList, ComboboxItem } from "@/shared/components/ui/combobox";
import "@/shared/styles/index.css";

const produtos = [
  { valor: "cafe", rotulo: "Café", subtitulo: "Bebida quente", desabilitada: false },
  { valor: "salada", rotulo: "Salada", subtitulo: "Disponível", desabilitada: false },
  { valor: "suco", rotulo: "Suco", subtitulo: "", desabilitada: true },
];

// Exemplos diretos das primitivas: sem dados ou integrações do restaurante.
export function VerificacaoUI() {
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [busca, setBusca] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const [filtro, setFiltro] = useState(["todos"]);
  const [produto, setProduto] = useState<(typeof produtos)[number] | null>(null);
  const [bloqueado, setBloqueado] = useState(false);
  const [popover, setPopover] = useState(false);
  const [acao, setAcao] = useState("");
  const [escuro, setEscuro] = useState(false);
  const [itens, setItens] = useState(true);
  const limparBusca = () => { setBusca(""); buscaRef.current?.focus(); };

  return <main className="mx-auto max-w-3xl space-y-8 px-5 py-8">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Componentes do restaurante</h1>
        <p className="text-sm text-muted-foreground">Verificação isolada da biblioteca de interface.</p>
      </div>
      <Button variant="outline" onClick={() => { setEscuro(!escuro); document.documentElement.classList.toggle("dark", !escuro); }}>Alternar tema</Button>
    </header>
    <section aria-label="Estados" className="space-y-4">
      <Alert role="status" className="border-success/30 bg-success-subtle text-success">
        <Check aria-hidden="true" />
        <AlertTitle>Pedido atualizado</AlertTitle>
        <AlertDescription className="text-current">O estado foi consultado novamente.</AlertDescription>
      </Alert>
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="secondary" className="bg-warning-subtle text-warning">Aguardando</Badge>
        <Badge variant="secondary" className="bg-info-subtle text-info">Em preparo</Badge>
        <Badge variant="secondary" className="bg-success-subtle text-success">Pronto</Badge>
        <Badge variant="destructive">Erro</Badge>
        <Badge variant="secondary">Rascunho</Badge>
        <Avatar aria-hidden="true"><AvatarFallback>MS</AvatarFallback></Avatar><span>Maria Silva</span>
      </div>
    </section>
    <section aria-label="Campos" className="space-y-5">
      <Field>
        <FieldLabel htmlFor="usuario">Usuário</FieldLabel>
        <FieldDescription id="usuario-ajuda">Use sua conta do restaurante.</FieldDescription>
        <Input id="usuario" autoComplete="username" aria-describedby="usuario-ajuda" className="min-h-11" />
      </Field>
      <Field>
        <FieldLabel htmlFor="senha">Senha</FieldLabel>
        <InputGroup className="min-h-11">
          <InputGroupInput id="senha" type={senhaVisivel ? "text" : "password"} autoComplete="current-password" />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-sm" aria-label={senhaVisivel ? "Ocultar senha" : "Mostrar senha"} onClick={() => setSenhaVisivel(!senhaVisivel)}>
              {senhaVisivel ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </Field>
      <Field data-invalid>
        <FieldLabel htmlFor="nome-produto">Nome do produto</FieldLabel>
        <Input id="nome-produto" aria-invalid aria-describedby="produto-erro" className="min-h-11" />
        <FieldError id="produto-erro">Informe o nome do produto.</FieldError>
      </Field>
      <Field data-disabled>
        <FieldLabel htmlFor="desabilitado">Campo desabilitado</FieldLabel>
        <Input id="desabilitado" disabled value="Indisponível" className="min-h-11" />
      </Field>
      <search aria-label="Buscar produtos">
        <InputGroup className="min-h-11">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput ref={buscaRef} type="search" aria-label="Buscar produtos" placeholder="Buscar..." value={busca}
            onChange={event => setBusca(event.target.value)} autoComplete="off" className="[&::-webkit-search-cancel-button]:hidden"
            onKeyDown={event => { if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.preventDefault(); limparBusca(); } }} />
          {busca && <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-sm" aria-label="Limpar busca" onClick={limparBusca}><X aria-hidden="true" /></InputGroupButton>
          </InputGroupAddon>}
        </InputGroup>
      </search>
      <ToggleGroup aria-label="Estado dos lotes" value={filtro} onValueChange={valores => { if (valores.length) setFiltro(valores); }} variant="outline" size="sm" spacing={0}>
        <ToggleGroupItem value="todos">Todos</ToggleGroupItem><ToggleGroupItem value="prontos">Prontos</ToggleGroupItem>
      </ToggleGroup>
      <Field>
        <FieldLabel htmlFor="produto">Produto</FieldLabel>
        <Combobox items={itens ? produtos : []} value={produto} onValueChange={setProduto}
          itemToStringLabel={item => item.rotulo} itemToStringValue={item => item.valor}>
          <ComboboxInput id="produto" placeholder="Pesquisar..." triggerLabel="Abrir opções de Produto" className="min-h-11 w-full" />
          <ComboboxContent>
            <ComboboxEmpty>Nenhuma opção encontrada.</ComboboxEmpty>
            <ComboboxList>{(item: (typeof produtos)[number]) => <ComboboxItem key={item.valor} value={item} disabled={item.desabilitada} className="min-h-10">
              <div className="min-w-0"><div>{item.rotulo}</div>{item.subtitulo && <p className="text-xs text-muted-foreground">{item.subtitulo}</p>}</div>
            </ComboboxItem>}</ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>
      <Button variant="ghost" onClick={() => { setProduto(null); setItens(!itens); }}>Alternar lista vazia</Button>
      <p>Selecionado: <output>{produto?.valor || "nenhum"}</output></p>
    </section>
    <section aria-label="Ações" className="flex flex-wrap items-center gap-3">
      <Dialog disablePointerDismissal={bloqueado} onOpenChange={(open, details) => { if (!open && bloqueado) details.cancel(); }}>
        <DialogTrigger render={<Button />}>Abrir modal</DialogTrigger>
        <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Revisar item</DialogTitle>
            <DialogDescription>{bloqueado ? "Aguarde a conclusão da ação para fechar." : "Confira o item antes de continuar."}</DialogDescription>
          </DialogHeader>
          <DialogClose render={<Button aria-label="Fechar" variant="ghost" size="icon" disabled={bloqueado} className="absolute top-2 right-2" />}><X aria-hidden="true" /></DialogClose>
          <Field><FieldLabel htmlFor="observacao">Observação</FieldLabel><Input id="observacao" className="min-h-11" /></Field>
          <Button onClick={() => setBloqueado(!bloqueado)}>{bloqueado ? "Concluir ação" : "Bloquear fechamento"}</Button>
        </DialogContent>
      </Dialog>
      <Sheet>
        <SheetTrigger render={<Button variant="outline" />}>Abrir painel</SheetTrigger>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader><SheetTitle>Detalhes da comanda</SheetTitle></SheetHeader>
          <div className="space-y-4 px-4 pb-4">
            <p>Nome extenso de um produto para conferir a quebra de texto em telas pequenas e com ampliação.</p>
            <Field><FieldLabel htmlFor="quantidade">Quantidade</FieldLabel><Input id="quantidade" type="number" min={1} defaultValue={1} className="min-h-11" /></Field>
          </div>
        </SheetContent>
      </Sheet>
      <Button disabled>Salvando</Button><Button variant="destructive">Remover item</Button>
      <Button aria-label="Editar item" variant="ghost" size="icon" onClick={() => setAcao("Edição selecionada")}><Pencil aria-hidden="true" /></Button>
      <Popover open={popover} onOpenChange={setPopover}>
        <PopoverTrigger render={<Button variant="outline" />}>Mais ações</PopoverTrigger>
        <PopoverContent aria-label="Ações do item" align="end" className="max-w-[calc(100vw-2rem)]">
          <Button variant="ghost" onClick={() => { setAcao("Detalhes selecionados"); setPopover(false); }}>Ver detalhes</Button>
        </PopoverContent>
      </Popover>
      <output>{acao}</output>
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><VerificacaoUI /></StrictMode>);
