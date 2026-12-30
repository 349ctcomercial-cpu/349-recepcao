import {
  LayoutGrid,
  Palette,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { parseBRLToCentavos } from '../../lib/format';
import {
  DEFAULT_MODULOS_ATIVOS,
  DEFAULT_PERMISSOES_FUNCIONARIO,
  DEFAULT_PERMISSOES_GERENCIA,
  MODULO_LABELS,
  PERMISSAO_GRUPOS,
  TEMA_DESTAQUE_OPTIONS,
  isSafeHttpUrl,
} from '../../lib/permissions';
import type {
  AppStatePayload,
  ModuloOpcionalKey,
  PaginaCustomizada,
  Perfil,
  PermissaoKey,
  PersonalizacoesAdmin,
  TemaDestaque,
} from '../../types/domain';

interface PersonalizacoesStudioProps {
  state: AppStatePayload;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

type StudioTab = 'regras' | 'permissoes' | 'abas' | 'paginas' | 'visual';

const formatCentavosInput = (centavos: number | undefined) => {
  const val = (centavos ?? 0) / 100;
  return val.toFixed(2).replace('.', ',');
};

export function PersonalizacoesStudio({
  state,
  onRefresh,
  onNotify,
}: PersonalizacoesStudioProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<StudioTab>('regras');
  const [saving, setSaving] = useState(false);

  // Rules & texts
  const [valorInicial, setValorInicial] = useState('0,00');
  const [valorMinAlerta, setValorMinAlerta] = useState('0,00');
  const [mensagemBoasVindas, setMensagemBoasVindas] = useState('');
  const [lembreteFechamento, setLembreteFechamento] = useState('');
  const [permitirComentarios, setPermitirComentarios] = useState(true);
  const [avisoChecklist, setAvisoChecklist] = useState(true);
  const [alertarAbertura, setAlertarAbertura] = useState(false);
  const [alertarRecorrente, setAlertarRecorrente] = useState(false);
  const [exigirObsDiferenca, setExigirObsDiferenca] = useState(true);
  const [exigirChecklistFechar, setExigirChecklistFechar] = useState(false);
  const [permitirMultiParticipantes, setPermitirMultiParticipantes] = useState(true);
  const [permitirDataPassada, setPermitirDataPassada] = useState(false);
  const [categoriasCustom, setCategoriasCustom] = useState<string[]>([]);
  const [novaCategoria, setNovaCategoria] = useState('');

  // Permissions
  const [permsFunc, setPermsFunc] = useState<Record<PermissaoKey, boolean>>({
    ...DEFAULT_PERMISSOES_FUNCIONARIO,
  });
  const [permsGer, setPermsGer] = useState<Record<PermissaoKey, boolean>>({
    ...DEFAULT_PERMISSOES_GERENCIA,
  });

  // Modules & custom tab labels
  const [modulosAtivos, setModulosAtivos] = useState<Record<ModuloOpcionalKey, boolean>>({
    ...DEFAULT_MODULOS_ATIVOS,
  });
  const [nomesAbas, setNomesAbas] = useState<
    Partial<Record<ModuloOpcionalKey | 'dashboard' | 'turno', string>>
  >({});

  // Visual
  const [temaDestaque, setTemaDestaque] = useState<TemaDestaque>('roxo349');
  const [compactarLayout, setCompactarLayout] = useState(false);

  // Custom Pages
  const [paginas, setPaginas] = useState<PaginaCustomizada[]>([]);
  const [novaPagTitulo, setNovaPagTitulo] = useState('');
  const [novaPagDesc, setNovaPagDesc] = useState('');
  const [novaPagTipo, setNovaPagTipo] = useState<'ANOTACOES' | 'LISTA_TAREFAS' | 'LINK'>('ANOTACOES');
  const [novaPagUrl, setNovaPagUrl] = useState('');
  const [novaPagConteudo, setNovaPagConteudo] = useState('');
  const [novaPagPerfis, setNovaPagPerfis] = useState<Perfil[]>([
    'FUNCIONARIO',
    'GERENCIA',
    'ADMINISTRADOR',
  ]);

  // Sync from live server state
  useEffect(() => {
    const p: PersonalizacoesAdmin | undefined = state.personalizacoes;
    if (!p) return;
    setValorInicial(formatCentavosInput(p.valor_inicial_padrao));
    setValorMinAlerta(formatCentavosInput(p.valor_minimo_alerta_caixa));
    setMensagemBoasVindas(p.mensagem_boas_vindas ?? '');
    setLembreteFechamento(p.lembrete_fechamento ?? '');
    setPermitirComentarios(p.permitir_comentarios_passagem ?? true);
    setAvisoChecklist(p.aviso_checklist_antes_fechar ?? true);
    setAlertarAbertura(p.alertar_abertura_diferenca ?? false);
    setAlertarRecorrente(p.alertar_checklist_recorrente ?? false);
    setExigirObsDiferenca(p.exigir_observacao_diferenca_caixa ?? true);
    setExigirChecklistFechar(p.exigir_checklist_para_fechar ?? false);
    setPermitirMultiParticipantes(p.permitir_multiplos_participantes ?? true);
    setPermitirDataPassada(p.permitir_funcionario_data_passada ?? false);
    setCategoriasCustom(Array.isArray(p.categorias_ocorrencia_custom) ? p.categorias_ocorrencia_custom : []);
    setModulosAtivos({
      ...DEFAULT_MODULOS_ATIVOS,
      ...(p.modulos_ativos || {}),
      achados: p.modulos_ativos?.achados ?? p.habilitar_achados_perdidos ?? true,
    });
    setNomesAbas(p.nomes_abas || {});
    setPermsFunc({
      ...DEFAULT_PERMISSOES_FUNCIONARIO,
      ...(p.permissoes?.FUNCIONARIO || {}),
    });
    setPermsGer({
      ...DEFAULT_PERMISSOES_GERENCIA,
      ...(p.permissoes?.GERENCIA || {}),
    });
    setTemaDestaque(p.tema_destaque || 'roxo349');
    setCompactarLayout(Boolean(p.compactar_layout));
    setPaginas(Array.isArray(p.paginas_customizadas) ? p.paginas_customizadas : []);
  }, [state.personalizacoes]);

  function addCategoria() {
    const clean = novaCategoria.trim();
    if (clean.length < 2) return;
    if (categoriasCustom.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      onNotify('Essa categoria já está na lista.', 'err');
      return;
    }
    setCategoriasCustom((prev) => [...prev, clean]);
    setNovaCategoria('');
  }

  function togglePerfilNovaPag(p: Perfil) {
    setNovaPagPerfis((prev) => {
      if (prev.includes(p)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter((x) => x !== p);
      }
      return [...prev, p];
    });
  }

  function handleAddPagina() {
    const titulo = novaPagTitulo.trim();
    if (titulo.length < 2) {
      onNotify('Informe um nome com pelo menos 2 letras para a nova aba.', 'err');
      return;
    }
    if (novaPagTipo === 'LINK' && novaPagUrl.trim() && !isSafeHttpUrl(novaPagUrl)) {
      onNotify('O link precisa começar com https:// ou http://', 'err');
      return;
    }
    const page: PaginaCustomizada = {
      id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      titulo,
      descricao: novaPagDesc.trim(),
      tipo: novaPagTipo,
      visivel_para: [...novaPagPerfis],
      conteudo: novaPagConteudo.trim(),
      url_externa: novaPagTipo === 'LINK' ? novaPagUrl.trim() : '',
      itens: [],
      criado_em: new Date().toISOString(),
    };
    setPaginas((prev) => [...prev, page]);
    setNovaPagTitulo('');
    setNovaPagDesc('');
    setNovaPagUrl('');
    setNovaPagConteudo('');
    onNotify(`Aba "${titulo}" adicionada. Clique em "Salvar personalizações" para aplicar.`, 'ok');
  }

  async function handleSaveAll(e?: React.FormEvent) {
    e?.preventDefault();
    const valInit = valorInicial.trim() ? parseBRLToCentavos(valorInicial) : 0;
    if (valInit === null || valInit < 0) {
      onNotify('Informe um valor inicial padrão válido (ex.: 150,00).', 'err');
      return;
    }
    const valMin = valorMinAlerta.trim() ? parseBRLToCentavos(valorMinAlerta) : 0;
    if (valMin === null || valMin < 0) {
      onNotify('Informe um valor mínimo de alerta válido (ex.: 20,00 ou 0,00).', 'err');
      return;
    }

    const cleanNomes: Partial<Record<ModuloOpcionalKey | 'dashboard' | 'turno', string>> = {};
    for (const [k, v] of Object.entries(nomesAbas)) {
      if (typeof v === 'string' && v.trim()) {
        cleanNomes[k as ModuloOpcionalKey | 'dashboard' | 'turno'] = v.trim();
      }
    }

    setSaving(true);
    try {
      await apiRequest('/api/admin/personalizacoes', {
        method: 'PATCH',
        body: {
          valor_inicial_padrao: valInit,
          valor_minimo_alerta_caixa: valMin,
          mensagem_boas_vindas: mensagemBoasVindas.trim(),
          lembrete_fechamento: lembreteFechamento.trim(),
          habilitar_achados_perdidos: modulosAtivos.achados,
          permitir_comentarios_passagem: permitirComentarios,
          aviso_checklist_antes_fechar: avisoChecklist,
          alertar_abertura_diferenca: alertarAbertura,
          alertar_checklist_recorrente: alertarRecorrente,
          exigir_observacao_diferenca_caixa: exigirObsDiferenca,
          exigir_checklist_para_fechar: exigirChecklistFechar,
          permitir_multiplos_participantes: permitirMultiParticipantes,
          permitir_funcionario_data_passada: permitirDataPassada,
          categorias_ocorrencia_custom: categoriasCustom,
          modulos_ativos: modulosAtivos,
          nomes_abas: cleanNomes,
          permissoes: {
            FUNCIONARIO: permsFunc,
            GERENCIA: permsGer,
          },
          tema_destaque: temaDestaque,
          compactar_layout: compactarLayout,
          paginas_customizadas: paginas,
        },
      });
      await onRefresh();
      onNotify('Todas as personalizações foram salvas e aplicadas em tempo real!', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar personalizações.', 'err');
    } finally {
      setSaving(false);
    }
  }

  function applyPresetFunc(mode: 'padrao' | 'completo' | 'somente_operacao') {
    if (mode === 'padrao') {
      setPermsFunc({ ...DEFAULT_PERMISSOES_FUNCIONARIO });
    } else if (mode === 'completo') {
      setPermsFunc({ ...DEFAULT_PERMISSOES_GERENCIA });
    } else {
      setPermsFunc({
        ...DEFAULT_PERMISSOES_FUNCIONARIO,
        lancar_retirada: false,
        lancar_ajuste: false,
        resolver_ocorrencia: false,
        editar_achados: false,
        ver_relatorios: false,
        ver_auditoria: false,
        exportar_csv: false,
      });
    }
  }

  const tabs: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'regras', label: 'Regras e alertas', icon: SlidersHorizontal },
    { id: 'permissoes', label: 'Permissões', icon: ShieldCheck },
    { id: 'abas', label: 'Abas e funções', icon: LayoutGrid },
    { id: 'paginas', label: 'Criar páginas', icon: Sparkles },
    { id: 'visual', label: 'Visual e cores', icon: Palette },
  ];

  return (
    <section>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-brand dark:text-slate-500 transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{open ? 'Ocultar personalizações avançadas' : 'Mais opções de personalização'}</span>
        </button>
      </div>

      {open && (
        <form
          onSubmit={handleSaveAll}
          className="mt-3 bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl overflow-hidden view-enter"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Central de personalização do sistema
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Escolha o que cada tipo de conta pode fazer, ative ou desative funções, renomeie
                abas, mude as cores e crie novas páginas — tudo sem código.
              </p>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl btn-brand disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Salvando...' : 'Salvar personalizações'}</span>
            </button>
          </div>

          {/* Sub-navigation */}
          <div className="px-4 py-2.5 bg-[#FAF9FE] dark:bg-[#140E2A] border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-wrap gap-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                    active
                      ? 'nav-active-brand font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#EFEAFA] dark:hover:bg-[#261B4B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab content */}
          <div className="p-6 space-y-6">
            {tab === 'regras' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Valor inicial padrão do caixa (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={valorInicial}
                      onChange={(e) => setValorInicial(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Usado quando não houver turno anterior para puxar automaticamente.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Valor mínimo de diferença para alertar no sino (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={valorMinAlerta}
                      onChange={(e) => setValorMinAlerta(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Use 0,00 para receber alerta de qualquer diferença de caixa.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Recado na tela inicial (opcional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      placeholder="Ex.: Confira as chaves dos armários antes de sair."
                      value={mensagemBoasVindas}
                      onChange={(e) => setMensagemBoasVindas(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                      Lembrete ao fechar o turno (opcional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      placeholder="Ex.: Conferiu o troco, o celular da recepção e desligou o ar?"
                      value={lembreteFechamento}
                      onChange={(e) => setLembreteFechamento(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                  </div>
                </div>

                <div className="border-t border-[#EEEBF6] dark:border-[#281E4A] pt-5 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exigirObsDiferenca}
                      onChange={(e) => setExigirObsDiferenca(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      <strong>Exigir justificativa</strong> quando houver diferença no fechamento do
                      caixa
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exigirChecklistFechar}
                      onChange={(e) => setExigirChecklistFechar(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      <strong>Bloquear fechamento do turno</strong> enquanto houver item do checklist
                      sem conferir
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permitirMultiParticipantes}
                      onChange={(e) => setPermitirMultiParticipantes(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Permitir adicionar <strong>mais de uma pessoa</strong> trabalhando no mesmo
                      turno
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permitirDataPassada}
                      onChange={(e) => setPermitirDataPassada(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Permitir que funcionários abram turnos de <strong>dias anteriores/futuros</strong>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permitirComentarios}
                      onChange={(e) => setPermitirComentarios(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Permitir <strong>comentários e contestações</strong> nos cards de passagem
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={avisoChecklist}
                      onChange={(e) => setAvisoChecklist(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Mostrar lembrete no painel inicial sobre <strong>checklist pendente</strong>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertarAbertura}
                      onChange={(e) => setAlertarAbertura(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Avisar no sino quando a <strong>abertura do turno</strong> tiver diferença de
                      valor
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertarRecorrente}
                      onChange={(e) => setAlertarRecorrente(e.target.checked)}
                      className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                    />
                    <span>
                      Avisar no sino sobre <strong>problemas repetidos no checklist</strong>
                    </span>
                  </label>
                </div>

                {/* Custom occurrence categories */}
                <div className="border-t border-[#EEEBF6] dark:border-[#281E4A] pt-5 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Categorias extras de ocorrências
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Adicione tipos personalizados que aparecem ao registrar uma nova ocorrência
                      (ex.: Limpeza, Som, Estacionamento, Catraca).
                    </p>
                  </div>
                  <div className="flex gap-2 max-w-md">
                    <input
                      type="text"
                      value={novaCategoria}
                      onChange={(e) => setNovaCategoria(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCategoria();
                        }
                      }}
                      placeholder="Nome da categoria..."
                      className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    />
                    <button
                      type="button"
                      onClick={addCategoria}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Incluir</span>
                    </button>
                  </div>
                  {categoriasCustom.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {categoriasCustom.map((cat) => (
                        <span
                          key={cat}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg bg-[#F2EFFB] dark:bg-[#261B4B] text-slate-800 dark:text-slate-100"
                        >
                          <span>{cat}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCategoriasCustom((prev) => prev.filter((x) => x !== cat))
                            }
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label={`Remover ${cat}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'permissoes' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      O que cada tipo de conta pode fazer
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Contas de <strong>Administrador</strong> sempre têm acesso total. As regras
                      abaixo valem tanto na tela quanto no servidor.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] shrink-0">
                    <button
                      type="button"
                      onClick={() => applyPresetFunc('somente_operacao')}
                      className="px-2.5 py-1 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                    >
                      Funcionário restrito
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetFunc('padrao')}
                      className="px-2.5 py-1 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                    >
                      Padrão
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetFunc('completo')}
                      className="px-2.5 py-1 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                    >
                      Liberar tudo
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E4E1F0] dark:border-[#2F2357] text-slate-500 dark:text-slate-400">
                        <th className="text-left font-medium py-2 pr-4">Ação</th>
                        <th className="text-center font-medium py-2 px-3 w-28">Funcionário</th>
                        <th className="text-center font-medium py-2 px-3 w-28">Gerência</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
                      {PERMISSAO_GRUPOS.map((grupo) => (
                        <React.Fragment key={grupo.titulo}>
                          <tr className="bg-[#FAF9FE] dark:bg-[#140E2A]">
                            <td
                              colSpan={3}
                              className="py-1.5 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                            >
                              {grupo.titulo}
                            </td>
                          </tr>
                          {grupo.itens.map((item) => (
                            <tr key={item.key}>
                              <td className="py-2 pr-4 text-slate-800 dark:text-slate-200">
                                {item.label}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={Boolean(permsFunc[item.key])}
                                  onChange={(e) =>
                                    setPermsFunc((prev) => ({
                                      ...prev,
                                      [item.key]: e.target.checked,
                                    }))
                                  }
                                  className="w-4 h-4 accent-[#362569] dark:accent-[#E4FE43] cursor-pointer"
                                />
                              </td>
                              <td className="py-2 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={Boolean(permsGer[item.key])}
                                  onChange={(e) =>
                                    setPermsGer((prev) => ({
                                      ...prev,
                                      [item.key]: e.target.checked,
                                    }))
                                  }
                                  className="w-4 h-4 accent-[#362569] dark:accent-[#E4FE43] cursor-pointer"
                                />
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'abas' && (
              <div className="space-y-4">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Ligar, desligar ou renomear abas do sistema
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Desmarque uma função para ocultá-la de funcionários e gerência (você, como
                    admin, continua vendo para reativar quando quiser). Também pode mudar o nome que
                    aparece no menu.
                  </p>
                </div>

                <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
                  {MODULO_LABELS.map((m) => (
                    <div
                      key={m.key}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={modulosAtivos[m.key] !== false}
                          onChange={(e) =>
                            setModulosAtivos((prev) => ({ ...prev, [m.key]: e.target.checked }))
                          }
                          className="mt-0.5 w-4 h-4 accent-[#362569] dark:accent-[#E4FE43]"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {m.defaultLabel}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {m.descricao}
                          </div>
                        </div>
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        placeholder={`Nome personalizado (padrão: ${m.defaultLabel})`}
                        value={nomesAbas[m.key] || ''}
                        onChange={(e) =>
                          setNomesAbas((prev) => ({ ...prev, [m.key]: e.target.value }))
                        }
                        className="sm:w-64 px-3 py-1.5 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'paginas' && (
              <div className="space-y-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Criar novas abas no menu (sem programar)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Crie um mural de recados, uma lista de tarefas compartilhada (ex.: compras ou
                    manutenção) ou um atalho para outro site/planilha. Depois clique em{' '}
                    <strong>Salvar personalizações</strong>.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#FAF9FE] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      maxLength={50}
                      value={novaPagTitulo}
                      onChange={(e) => setNovaPagTitulo(e.target.value)}
                      placeholder="Nome da nova aba (ex.: Mural de avisos)"
                      className="sm:col-span-2 px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                    />
                    <select
                      value={novaPagTipo}
                      onChange={(e) =>
                        setNovaPagTipo(e.target.value as 'ANOTACOES' | 'LISTA_TAREFAS' | 'LINK')
                      }
                      className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                    >
                      <option value="ANOTACOES">Bloco de anotações / mural</option>
                      <option value="LISTA_TAREFAS">Lista de tarefas compartilhada</option>
                      <option value="LINK">Atalho para link externo</option>
                    </select>
                  </div>

                  <input
                    type="text"
                    maxLength={240}
                    value={novaPagDesc}
                    onChange={(e) => setNovaPagDesc(e.target.value)}
                    placeholder="Breve explicação da página (opcional)"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                  />

                  {novaPagTipo === 'LINK' && (
                    <input
                      type="url"
                      value={novaPagUrl}
                      onChange={(e) => setNovaPagUrl(e.target.value)}
                      placeholder="https://exemplo.com (comece com https://)"
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                    />
                  )}

                  {novaPagTipo !== 'LISTA_TAREFAS' && (
                    <textarea
                      rows={2}
                      maxLength={4000}
                      value={novaPagConteudo}
                      onChange={(e) => setNovaPagConteudo(e.target.value)}
                      placeholder={
                        novaPagTipo === 'LINK'
                          ? 'Orientação exibida antes do botão de abrir o link (opcional)'
                          : 'Texto inicial do mural/anotações (opcional)'
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Quem pode ver:</span>
                      {(
                        [
                          ['FUNCIONARIO', 'Funcionário'],
                          ['GERENCIA', 'Gerência'],
                          ['ADMINISTRADOR', 'Admin'],
                        ] as Array<[Perfil, string]>
                      ).map(([pf, lbl]) => (
                        <label key={pf} className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={novaPagPerfis.includes(pf)}
                            onChange={() => togglePerfilNovaPag(pf)}
                            className="accent-[#362569] dark:accent-[#E4FE43]"
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleAddPagina}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336] hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar aba</span>
                    </button>
                  </div>
                </div>

                {paginas.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma página personalizada criada ainda.
                  </div>
                ) : (
                  <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
                    {paginas.map((pg) => (
                      <div key={pg.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {pg.titulo}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {pg.tipo === 'ANOTACOES'
                              ? 'Bloco de anotações'
                              : pg.tipo === 'LISTA_TAREFAS'
                                ? 'Lista de tarefas'
                                : 'Link externo'}{' '}
                            · Visível para {pg.visivel_para.join(', ').toLowerCase()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPaginas((prev) => prev.filter((x) => x.id !== pg.id))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remover</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'visual' && (
              <div className="space-y-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Paleta de destaque do sistema
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Escolha o tom principal dos botões e da aba ativa (funciona no modo claro e no
                    modo escuro).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {TEMA_DESTAQUE_OPTIONS.map((opt) => {
                    const selected = temaDestaque === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTemaDestaque(opt.id)}
                        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#362569] dark:border-[#E4FE43] bg-[#F7F5FC] dark:bg-[#241A47]'
                            : 'border-[#E4E1F0] dark:border-[#2F2357] hover:bg-[#FAF9FE] dark:hover:bg-[#1F163D]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-2">
                          <span
                            className="w-5 h-5 rounded-md border border-black/10"
                            style={{ backgroundColor: opt.swatchPrimary }}
                          />
                          <span
                            className="w-5 h-5 rounded-md border border-black/10"
                            style={{ backgroundColor: opt.swatchAccent }}
                          />
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {opt.nome}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.descricao}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-start gap-2.5 text-xs pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={compactarLayout}
                    onChange={(e) => setCompactarLayout(e.target.checked)}
                    className="mt-0.5 accent-[#362569] dark:accent-[#E4FE43]"
                  />
                  <span>
                    <strong>Modo compacto</strong> — reduz espaçamentos para mostrar mais
                    informações na tela (ótimo para monitores menores da recepção)
                  </span>
                </label>
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
