import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Paperclip,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest, downloadAuthorizedFile } from '../../lib/api';
import {
  formatDateTimeBR,
  labelGravidade,
  labelSituacaoOcorrencia,
} from '../../lib/format';
import { compressImageFile, hasPerm } from '../../lib/permissions';
import {
  CATEGORIAS_OCORRENCIA,
  type AppStatePayload,
  type FocusTarget,
  type GravidadeOcorrencia,
  type Ocorrencia,
  type SituacaoOcorrencia,
  type Turno,
  type UsuarioPublico,
  type ViewRoute,
} from '../../types/domain';

interface OcorrenciasViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
  focusTarget?: FocusTarget | null;
}

export function OcorrenciasView({
  state,
  usuario,
  turnoAtivo,
  onRefresh,
  onNotify,
  onNavigate,
  focusTarget,
}: OcorrenciasViewProps) {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_OCORRENCIA[0]);
  const [gravidade, setGravidade] = useState<GravidadeOcorrencia>('MEDIA');
  const [showDetails, setShowDetails] = useState(false);
  const [envolvidos, setEnvolvidos] = useState('');
  const [consequencias, setConsequencias] = useState('');
  const [providencias, setProvidencias] = useState('');
  const [responsavelId, setResponsavelId] = useState<string>('');
  const [filtroSituacao, setFiltroSituacao] = useState<'TODAS' | SituacaoOcorrencia>('TODAS');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteOcId, setConfirmDeleteOcId] = useState<number | null>(null);
  const [deletingOcId, setDeletingOcId] = useState<number | null>(null);
  const [resolvingOcId, setResolvingOcId] = useState<number | null>(null);
  const [highlightedOcId, setHighlightedOcId] = useState<number | null>(null);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';
  const canResolver = hasPerm(usuario, state.personalizacoes, 'resolver_ocorrencia');

  useEffect(() => {
    if (focusTarget?.tipo === 'ocorrencia') {
      setFiltroSituacao('TODAS');
      setHighlightedOcId(focusTarget.id);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(`ocorrencia-card-${focusTarget.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      const clearTimer = window.setTimeout(() => setHighlightedOcId(null), 5000);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [focusTarget?.nonce, focusTarget?.tipo, focusTarget?.id]);

  // Inline editing for follow-up updates on existing occurrences
  const [editingOcId, setEditingOcId] = useState<number | null>(null);
  const [editProvidencias, setEditProvidencias] = useState('');
  const [editConsequencias, setEditConsequencias] = useState('');
  const [editResponsavelId, setEditResponsavelId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const listaFiltrada = useMemo(() => {
    return state.ocorrencias.filter((o) => {
      // Non-admin accounts only see active occurrences here; resolved ones stay inside the shift record and reports
      if (!isAdmin && o.situacao === 'RESOLVIDA') return false;
      return filtroSituacao === 'TODAS' ? true : o.situacao === filtroSituacao;
    });
  }, [state.ocorrencias, filtroSituacao, isAdmin]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!turnoAtivo) {
      setFormError('Abra um turno antes de registrar ocorrências.');
      return;
    }
    if (titulo.trim().length < 3) {
      setFormError('Informe um título curto com pelo menos 3 caracteres.');
      return;
    }
    if (descricao.trim().length < 5) {
      setFormError('Explique o que aconteceu (pelo menos 5 caracteres).');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest('/api/ocorrencias', {
        method: 'POST',
        body: {
          turno_id: turnoAtivo.id,
          titulo: titulo.trim(),
          descricao: descricao.trim(),
          categoria,
          gravidade,
          envolvidos: envolvidos.trim() || null,
          consequencias: consequencias.trim() || null,
          providencias: providencias.trim() || null,
          responsavel_id: responsavelId ? Number(responsavelId) : null,
        },
      });
      setTitulo('');
      setDescricao('');
      setEnvolvidos('');
      setConsequencias('');
      setProvidencias('');
      setResponsavelId('');
      setShowDetails(false);
      await onRefresh();
      onNotify('Ocorrência registrada no livro com sucesso.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar ocorrência.';
      setFormError(msg);
      onNotify(msg, 'err');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(oc: Ocorrencia, situacao: SituacaoOcorrencia) {
    if (situacao === 'RESOLVIDA') setResolvingOcId(oc.id);
    try {
      await apiRequest(`/api/ocorrencias/${oc.id}`, {
        method: 'PATCH',
        body: {
          versao: oc.versao,
          situacao,
        },
      });
      await onRefresh();
      onNotify(
        situacao === 'RESOLVIDA'
          ? isAdmin
            ? `Ocorrência #${oc.id} marcada como resolvida.`
            : `Ocorrência #${oc.id} resolvida! Ela permanece salva no registro do turno e nos relatórios.`
          : `Situação da ocorrência #${oc.id} atualizada.`,
        'ok'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar ocorrência.', 'err');
      await onRefresh();
    } finally {
      setResolvingOcId(null);
    }
  }

  function startEdit(oc: Ocorrencia) {
    setEditingOcId(oc.id);
    setEditProvidencias(oc.providencias || '');
    setEditConsequencias(oc.consequencias || '');
    setEditResponsavelId(oc.responsavel_id ? String(oc.responsavel_id) : '');
  }

  async function handleSaveEdit(oc: Ocorrencia) {
    setSavingEdit(true);
    try {
      await apiRequest(`/api/ocorrencias/${oc.id}`, {
        method: 'PATCH',
        body: {
          versao: oc.versao,
          providencias: editProvidencias.trim() || null,
          consequencias: editConsequencias.trim() || null,
          responsavel_id: editResponsavelId ? Number(editResponsavelId) : null,
        },
      });
      setEditingOcId(null);
      await onRefresh();
      onNotify(`Detalhes da ocorrência #${oc.id} atualizados.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar atualização.', 'err');
      await onRefresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleUpload(oc: Ocorrencia, file: File | null) {
    if (!file) return;
    const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (isImage) {
      if (file.size > 12 * 1024 * 1024) {
        onNotify('Escolha uma foto com menos de 12 MB.', 'err');
        return;
      }
      try {
        const compressed = await compressImageFile(file, 960, 0.68, 95 * 1024);
        const base64 = compressed.base64.includes(',')
          ? compressed.base64.split(',')[1]
          : compressed.base64;
        await apiRequest(`/api/ocorrencias/${oc.id}/anexos`, {
          method: 'POST',
          body: {
            nome: compressed.nome,
            mime: compressed.mime,
            base64,
          },
        });
        await onRefresh();
        onNotify('Foto otimizada e anexada com sucesso.', 'ok');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao enviar foto.', 'err');
      }
      return;
    }
    if (file.type !== 'application/pdf') {
      onNotify('Formato não suportado. Envie uma foto (JPG, PNG, WebP) ou PDF.', 'err');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify('O arquivo PDF deve ter no máximo 2 MB para não pesar no armazenamento.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        await apiRequest(`/api/ocorrencias/${oc.id}/anexos`, {
          method: 'POST',
          body: {
            nome: file.name,
            mime: 'application/pdf',
            base64,
          },
        });
        await onRefresh();
        onNotify('PDF anexado com sucesso.', 'ok');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao enviar anexo.', 'err');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAdminExcluirOc(id: number) {
    setDeletingOcId(id);
    try {
      await apiRequest(`/api/admin/ocorrencias/${id}`, { method: 'DELETE' });
      setConfirmDeleteOcId(null);
      await onRefresh();
      onNotify(`Ocorrência #${id} excluída permanentemente.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir ocorrência.', 'err');
    } finally {
      setDeletingOcId(null);
    }
  }

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  const getFuncName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.funcionarios.find((f) => f.id === id)?.nome || `#${id}`;
  };

  const funcionariosAtivos = useMemo(() => {
    const activeFuncIds = new Set(
      state.usuarios.filter((u) => u.ativo && !u.excluido).map((u) => u.funcionario_id)
    );
    return state.funcionarios.filter((f) => f.ativo && activeFuncIds.has(f.id));
  }, [state.funcionarios, state.usuarios]);

  return (
    <div className="space-y-6">
      {!turnoAtivo && (
        <section className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold text-sm">Nenhum turno aberto no momento</div>
            <p>
              Para registrar um novo problema ou observação, primeiro abra o seu turno. Você já pode acompanhar ou atualizar ocorrências antigas abaixo.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('turno')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <span>Ir para Abrir Turno</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </section>
      )}

      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Registrar problema ou observação
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Use esta aba para anotar qualquer imprevisto (equipamento quebrado, reclamação, falta de material, manutenção).
            Os registros não são apagados — depois basta mudar a situação para <strong>Em andamento</strong> ou <strong>Resolvida</strong>.
          </p>
        </div>

        {formError && (
          <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Resumo / Título
              </label>
              <input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Esteira 2 fazendo barulho forte"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Categoria
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              >
                {Array.from(
                  new Set([
                    ...CATEGORIAS_OCORRENCIA,
                    ...(state.personalizacoes?.categorias_ocorrencia_custom || []),
                  ])
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Gravidade
              </label>
              <select
                value={gravidade}
                onChange={(e) => setGravidade(e.target.value as GravidadeOcorrencia)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              >
                <option value="BAIXA">Baixa (informativo)</option>
                <option value="MEDIA">Média (precisa atenção)</option>
                <option value="ALTA">Alta (urgente)</option>
                <option value="CRITICA">Crítica (risco/parada)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              O que aconteceu?
            </label>
            <textarea
              rows={3}
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva rapidamente o problema, horário aproximado e se já avisou alguém..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
            >
              {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span>
                {showDetails
                  ? 'Ocultar detalhes opcionais'
                  : 'Adicionar mais detalhes (envolvidos, consequências, providências, responsável)'}
              </span>
            </button>
          </div>

          {showDetails && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A]/60 border border-[#E4E1F0] dark:border-[#2F2357]">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Pessoas envolvidas
                </label>
                <input
                  type="text"
                  value={envolvidos}
                  onChange={(e) => setEnvolvidos(e.target.value)}
                  placeholder="Alunos, professores ou equipe"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Responsável por resolver
                </label>
                <select
                  value={responsavelId}
                  onChange={(e) => setResponsavelId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                >
                  <option value="">A definir</option>
                  {funcionariosAtivos.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Consequências / impacto
                </label>
                <input
                  type="text"
                  value={consequencias}
                  onChange={(e) => setConsequencias(e.target.value)}
                  placeholder="Ex.: Equipamento ficou interditado"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Providências já tomadas
                </label>
                <input
                  type="text"
                  value={providencias}
                  onChange={(e) => setProvidencias(e.target.value)}
                  placeholder="Ex.: Manutenção avisada pelo WhatsApp"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={!turnoAtivo || submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Registrando...' : 'Registrar ocorrência'}</span>
          </button>
        </form>
      </section>

      {/* Occurrences List */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Ocorrências registradas ({listaFiltrada.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isAdmin
                ? 'Acompanhe todas as ocorrências, atualize providências ou marque como resolvida.'
                : 'Quando marcada como resolvida, a ocorrência sai desta lista e permanece salva no registro do turno e nos relatórios.'}
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 dark:bg-[#140E2A] rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
            {(isAdmin
              ? (['TODAS', 'PENDENTE', 'EM_ANDAMENTO', 'RESOLVIDA'] as const)
              : (['TODAS', 'PENDENTE', 'EM_ANDAMENTO'] as const)
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFiltroSituacao(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filtroSituacao === st
                    ? 'bg-white dark:bg-[#2A1E52] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {st === 'TODAS' ? 'Todas' : labelSituacaoOcorrencia(st)}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
          {listaFiltrada.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {!isAdmin && filtroSituacao === 'TODAS'
                ? 'Nenhuma ocorrência em aberto no momento. Tudo certo!'
                : 'Nenhuma ocorrência encontrada para o filtro selecionado.'}
            </div>
          ) : (
            listaFiltrada.map((oc) => {
              const isEditing = editingOcId === oc.id;
              const isHighlighted = highlightedOcId === oc.id;
              const isResolvida = oc.situacao === 'RESOLVIDA';
              return (
                <div
                  key={oc.id}
                  id={`ocorrencia-card-${oc.id}`}
                  className={`p-5 space-y-3 transition-colors ${
                    isHighlighted
                      ? 'bg-amber-50 dark:bg-amber-900/30 ring-2 ring-inset ring-amber-500'
                      : isResolvida
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                        : ''
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">#{oc.id}</span>
                        <span className="mx-1.5">·</span>
                        <span>Turno #{oc.turno_id}</span>
                        <span className="mx-1.5">·</span>
                        <span>{oc.categoria}</span>
                        <span className="mx-1.5">·</span>
                        <span
                          className={`font-semibold ${
                            isResolvida
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : oc.gravidade === 'CRITICA' || oc.gravidade === 'ALTA'
                                ? 'text-red-700 dark:text-red-400'
                                : oc.gravidade === 'MEDIA'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isResolvida ? 'Resolvida' : labelGravidade(oc.gravidade)}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span className="font-mono">{formatDateTimeBR(oc.criado_em)}</span>
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {oc.titulo}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isResolvida && canResolver && (
                        <button
                          type="button"
                          disabled={resolvingOcId === oc.id}
                          onClick={() => void handleStatusChange(oc, 'RESOLVIDA')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {resolvingOcId === oc.id ? 'Resolvendo...' : 'Marcar como resolvida'}
                          </span>
                        </button>
                      )}
                      {isResolvida && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolvida</span>
                        </span>
                      )}
                      <select
                        value={oc.situacao}
                        onChange={(e) =>
                          void handleStatusChange(oc, e.target.value as SituacaoOcorrencia)
                        }
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                      >
                        <option value="PENDENTE">Pendente</option>
                        <option value="EM_ANDAMENTO">Em andamento</option>
                        {canResolver && <option value="RESOLVIDA">Resolvida</option>}
                      </select>
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingOcId(null) : startEdit(oc))}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
                      >
                        {isEditing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        <span>{isEditing ? 'Cancelar' : 'Editar providências'}</span>
                      </button>
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer">
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Anexar foto</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null;
                            void handleUpload(oc, file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {isAdmin &&
                        (confirmDeleteOcId === oc.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingOcId === oc.id}
                              onClick={() => void handleAdminExcluirOc(oc.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                            >
                              {deletingOcId === oc.id ? '...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOcId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOcId(oc.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        ))}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {oc.descricao}
                  </p>

                  {isEditing ? (
                    <div className="p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Providências tomadas / atualização
                          </label>
                          <textarea
                            rows={2}
                            value={editProvidencias}
                            onChange={(e) => setEditProvidencias(e.target.value)}
                            placeholder="O que foi feito para resolver?"
                            className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Consequências / impacto
                          </label>
                          <textarea
                            rows={2}
                            value={editConsequencias}
                            onChange={(e) => setEditConsequencias(e.target.value)}
                            placeholder="Ex.: Voltou a funcionar normalmente"
                            className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="w-full sm:w-64">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Responsável pela resolução
                          </label>
                          <select
                            value={editResponsavelId}
                            onChange={(e) => setEditResponsavelId(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                          >
                            <option value="">A definir</option>
                            {funcionariosAtivos.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(oc)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingEdit ? 'Salvando...' : 'Salvar atualização'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Registrado por: {getUserName(oc.usuario_id)}</span>
                      {oc.responsavel_id && <span>Responsável: {getFuncName(oc.responsavel_id)}</span>}
                      {oc.envolvidos && <span>Envolvidos: {oc.envolvidos}</span>}
                      {oc.consequencias && <span>Consequências: {oc.consequencias}</span>}
                      {oc.providencias && (
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          Providências: {oc.providencias}
                        </span>
                      )}
                    </div>
                  )}

                  {oc.anexos && oc.anexos.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-3">
                      {oc.anexos.map((ax) => (
                        <button
                          key={ax.id}
                          type="button"
                          onClick={() =>
                            void downloadAuthorizedFile(`/api/anexos/${ax.caminho}`, ax.nome)
                          }
                          className="inline-flex items-center gap-1.5 text-xs text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>{ax.nome}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
