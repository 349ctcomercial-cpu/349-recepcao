import { Paperclip, Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { apiRequest, downloadAuthorizedFile } from '../../lib/api';
import {
  formatDateTimeBR,
  labelGravidade,
  labelSituacaoOcorrencia,
} from '../../lib/format';
import {
  CATEGORIAS_OCORRENCIA,
  type AppStatePayload,
  type GravidadeOcorrencia,
  type Ocorrencia,
  type SituacaoOcorrencia,
  type Turno,
} from '../../types/domain';

interface OcorrenciasViewProps {
  state: AppStatePayload;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function OcorrenciasView({
  state,
  turnoAtivo,
  onRefresh,
  onNotify,
}: OcorrenciasViewProps) {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_OCORRENCIA[0]);
  const [gravidade, setGravidade] = useState<GravidadeOcorrencia>('MEDIA');
  const [envolvidos, setEnvolvidos] = useState('');
  const [consequencias, setConsequencias] = useState('');
  const [providencias, setProvidencias] = useState('');
  const [responsavelId, setResponsavelId] = useState<string>('');
  const [filtroSituacao, setFiltroSituacao] = useState<'TODAS' | SituacaoOcorrencia>('TODAS');
  const [submitting, setSubmitting] = useState(false);

  const listaFiltrada = useMemo(() => {
    return state.ocorrencias.filter((o) =>
      filtroSituacao === 'TODAS' ? true : o.situacao === filtroSituacao
    );
  }, [state.ocorrencias, filtroSituacao]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!turnoAtivo) {
      onNotify('Abra um turno antes de registrar ocorrências.', 'err');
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
      await onRefresh();
      onNotify('Ocorrência registrada com sucesso.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar ocorrência.', 'err');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(oc: Ocorrencia, situacao: SituacaoOcorrencia) {
    try {
      await apiRequest(`/api/ocorrencias/${oc.id}`, {
        method: 'PATCH',
        body: {
          versao: oc.versao,
          situacao,
        },
      });
      await onRefresh();
      onNotify(`Situação da ocorrência #${oc.id} atualizada.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar ocorrência.', 'err');
      await onRefresh();
    }
  }

  async function handleUpload(oc: Ocorrencia, file: File | null) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify('O arquivo deve ter no máximo 5 MB.', 'err');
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
            mime: file.type || 'image/jpeg',
            base64,
          },
        });
        await onRefresh();
        onNotify('Anexo adicionado com sucesso.', 'ok');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao enviar anexo.', 'err');
      }
    };
    reader.readAsDataURL(file);
  }

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Registrar nova ocorrência
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Ocorrências não são excluídas do livro. Atualizações utilizam controle de versão contra
            sobrescrita simultânea.
          </p>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Título da ocorrência
              </label>
              <input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Goteira atingiu teclado da recepção"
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
                {CATEGORIAS_OCORRENCIA.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Gravidade
              </label>
              <select
                value={gravidade}
                onChange={(e) => setGravidade(e.target.value as GravidadeOcorrencia)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              >
                <option value="BAIXA">Baixa</option>
                <option value="MEDIA">Média</option>
                <option value="ALTA">Alta</option>
                <option value="CRITICA">Crítica</option>
              </select>
            </div>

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
                Responsável pela resolução
              </label>
              <select
                value={responsavelId}
                onChange={(e) => setResponsavelId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              >
                <option value="">A definir</option>
                {state.funcionarios
                  .filter((f) => f.ativo)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Descrição detalhada
            </label>
            <textarea
              rows={3}
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva os fatos com clareza..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Consequências
              </label>
              <input
                type="text"
                value={consequencias}
                onChange={(e) => setConsequencias(e.target.value)}
                placeholder="Ex.: Equipamento indisponível"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Providências adotadas
              </label>
              <input
                type="text"
                value={providencias}
                onChange={(e) => setProvidencias(e.target.value)}
                placeholder="Ex.: Acionada manutenção"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!turnoAtivo || submitting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Registrando...' : 'Registrar ocorrência'}</span>
          </button>
        </form>
      </section>

      {/* Occurrences List */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Ocorrências registradas ({listaFiltrada.length})
          </h3>
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#140E2A] rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
            {(['TODAS', 'PENDENTE', 'EM_ANDAMENTO', 'RESOLVIDA'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFiltroSituacao(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filtroSituacao === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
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
              Nenhuma ocorrência encontrada para o filtro selecionado.
            </div>
          ) : (
            listaFiltrada.map((oc) => (
              <div key={oc.id} className="p-5 space-y-3">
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
                        className={`font-medium ${
                          oc.gravidade === 'CRITICA' || oc.gravidade === 'ALTA'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Gravidade {labelGravidade(oc.gravidade)}
                      </span>
                      <span className="mx-1.5">·</span>
                      <span className="font-mono">{formatDateTimeBR(oc.criado_em)}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {oc.titulo}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={oc.situacao}
                      onChange={(e) =>
                        handleStatusChange(oc, e.target.value as SituacaoOcorrencia)
                      }
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                    >
                      <option value="PENDENTE">Pendente</option>
                      <option value="EM_ANDAMENTO">Em andamento</option>
                      <option value="RESOLVIDA">Resolvida</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Anexar</span>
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
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {oc.descricao}
                </p>

                <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Registrado por: {getUserName(oc.usuario_id)}</span>
                  {oc.envolvidos && <span>Envolvidos: {oc.envolvidos}</span>}
                  {oc.consequencias && <span>Consequências: {oc.consequencias}</span>}
                  {oc.providencias && <span>Providências: {oc.providencias}</span>}
                  <span className="font-mono">v{oc.versao}</span>
                </div>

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
            ))
          )}
        </div>
      </section>
    </div>
  );
}
