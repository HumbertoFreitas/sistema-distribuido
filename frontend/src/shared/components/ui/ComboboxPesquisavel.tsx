import { useId, type Ref } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";

export interface OpcaoCombobox {
  valor: string;
  rotulo: string;
  subtitulo?: string;
  badge?: string;
  desabilitada?: boolean;
  textoBusca?: string;
}

export interface ComboboxPesquisavelProps {
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  rotulo: string;
  opcoes: OpcaoCombobox[];
  valorSelecionado: string;
  onSelecionar: (valor: string, opcao?: OpcaoCombobox) => void;
  desabilitado?: boolean;
  placeholder?: string;
  mensagemVazia?: string;
  erro?: string;
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

export function ComboboxPesquisavel({ id, inputRef, rotulo, opcoes, valorSelecionado, onSelecionar,
  desabilitado = false, placeholder = "Pesquisar...", mensagemVazia = "Nenhuma opção encontrada.", erro }: ComboboxPesquisavelProps) {
  const gerado = useId();
  const inputId = id ?? gerado;
  const erroId = `${inputId}-erro`;
  return <div className="space-y-1.5">
    <label htmlFor={inputId} className="block text-sm font-semibold">{rotulo}</label>
    <Combobox.Root<OpcaoCombobox> items={opcoes} disabled={desabilitado}
      value={opcoes.find(opcao => opcao.valor === valorSelecionado) ?? null}
      onValueChange={opcao => onSelecionar(opcao?.valor ?? "", opcao ?? undefined)}
      itemToStringLabel={opcao => opcao.rotulo} itemToStringValue={opcao => opcao.valor}
      isItemEqualToValue={(a, b) => a.valor === b.valor}
      filter={(opcao, query) => normalizar([opcao.rotulo, opcao.subtitulo, opcao.textoBusca].filter(Boolean).join(" ")).includes(normalizar(query))}>
      <div className="relative">
        <Combobox.Input id={inputId} ref={inputRef} placeholder={placeholder}
          aria-invalid={!!erro} aria-describedby={erro ? erroId : undefined}
          className="min-h-11 w-full rounded-lg border border-input bg-card py-2 ps-3 pe-12 text-base placeholder:text-muted-foreground disabled:opacity-50" />
        <Combobox.Trigger aria-label={`Abrir opções de ${rotulo}`} className="absolute inset-y-0 end-0 flex min-w-11 items-center justify-center rounded-lg cursor-pointer disabled:opacity-50">
          <ChevronDown className="size-4" aria-hidden="true" />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="z-60">
          <Combobox.Popup className="max-h-(--available-height) w-(--anchor-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-lg">
            <Combobox.Empty className="p-3 text-sm text-muted-foreground">{mensagemVazia}</Combobox.Empty>
            <Combobox.List>{(opcao: OpcaoCombobox) => <Combobox.Item key={opcao.valor} value={opcao} disabled={opcao.desabilitada}
              className="ui-touch-target flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm data-highlighted:bg-accent data-disabled:cursor-not-allowed data-disabled:opacity-50">
              <div className="min-w-0"><div className="wrap-anywhere">{opcao.rotulo}</div>
                {opcao.subtitulo && <p className="text-xs text-muted-foreground wrap-anywhere">{opcao.subtitulo}</p>}</div>
              <span className="flex shrink-0 items-center gap-2">{opcao.badge && <span className="text-xs text-muted-foreground">{opcao.badge}</span>}
                <Combobox.ItemIndicator><Check aria-hidden="true" className="size-4" /></Combobox.ItemIndicator></span>
            </Combobox.Item>}</Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
    {erro && <p id={erroId} className="text-sm text-destructive">{erro}</p>}
  </div>;
}
