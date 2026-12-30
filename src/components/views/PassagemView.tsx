import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  MessageSquare,
  PackageSearch,
  Send,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { AuthImage } from '../AuthImage';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusItem,
  labelStatusPassagem,
} from '../../lib/format';
import { hasPerm } from '../../lib/permissions';
import type {
  AppStatePayload,
  FocusTarget,
  PassagemServico,
  UsuarioPublico,
  ViewRoute,
} from '../../types/domain';

interface PassagemViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
  focusTarget?: FocusTarget | null;
}

export function PassagemView({
  state,
  usuario,
  onRefresh,
  onNotify,
  onNavigate,
  focusTarget,
}: PassagemViewProps) {
  const [ressalvasByTurno, setRessalvasByTurno] = useState<Record<number, string>>({});
  const [objecaoByTurno, setObjecaoByTurno] = useState<Record<number, string>>({});
  const [busyParticipacaoTurno, setBusyParticipacaoTurno] = useState<number | null>(null);
  const [busyTurno, setBusyTurno] = useState<number | null>(null);
  const [errorByTurno, setErrorByTurno] = useState<Record<number, string>>({});
  const [highlightedTurnoId, setHighlightedTurnoId] = useState<number | null>(null);
  const [confirmDeletePassId, setConfirmDeletePassId] = useState<number | null>(null);
  const [deletingPassId, setDeletingPassId] = useState<number | null>(null);
  const [confirmDeletePendId, setConfirmDeletePendId] = useState<number | null>(null);
  const [deletingPendId, setDeletingPendId] = useState<number | null>(null);
  const [interacaoTipoByTurno, setInteracaoTipoByTurno] = useState<
    Record<number, 'COMENTARIO' | 'CONTESTACAO'>
  >({});
  const [interacaoTextoByTurno, setInteracaoTextoByTurno] = useState<Record<number, string>>({});
  const [busyInteracaoTurno, setBusyInteracaoTurno] = useState<number | null>(null);
  const [confirmDeleteIntKey, setConfirmDeleteIntKey] = useState<string | null>(null);
  const [deletingIntKey, setDeletingIntKey] = useState<string | null>(null);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';

  useEffect(() => {
    if (focusTarget?.tipo === 'passagem') {
      setHighlightedTurnoId(focusTarget.id);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(`passagem-turno-${focusTarget.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      const clearTimer = window.setTimeout(() => setHighlightedTurnoId(null), 5000);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [focusTarget?.nonce, focusTarget?.tipo, focusTarget?.id]);

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  async function confirmar(
    p: PassagemServico,
    status: 'RECEBIDA' | 'RECEBIDA_COM_RESSALVAS'
  ) {
    const ressalvas = (ressalvasByTurno[p.turno_id] || '').trim();
    if (status === 'RECEBIDA_COM_RESSALVAS' && !ressalvas) {
      const msg = 'Descreva o problema ou diferença encontrada antes de confirmar com ressalvas.';
      setErrorByTurno((prev) => ({ ...prev, [p.turno_id]: msg }));
      onNotify(msg, 'err');
      return;
    }
    setBusyTurno(p.turno_id);
    setErrorByTurno((prev) => {
      const next = { ...prev };
      delete next[p.turno_id];
      return next;
    });
    try {
      await apiRequest(`/api/passagens/${p.turno_id}/confirmar`, {
        method: 'POST',
        body: {
          status,
          ressalvas: ressalvas || null,
        },
      });
      setRessalvasByTurno((prev) => {
        const next = { ...prev };
        delete next[p.turno_id];
        return next;
      });
      await onRefresh();
      onNotify(`Passagem do turno #${p.turno_id} confirmada com sucesso!`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao confirmar passagem.';
      setErrorByTurno((prev) => ({ ...prev, [p.turno_id]: msg }));
      onNotify(msg, 'err');
    } finally {
      setBusyTurno(null);
    }
  }

  async function resolverPendencia(id: number) {
    try {
      await apiRequest(`/api/pendencias/${id}/resolver`, { method: 'POST' });
      await onRefresh();
      onNotify('Pendência marcada como resolvida.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao resolver pendência.', 'err');
    }
  }

  async function handleAdminExcluirPendencia(id: number) {
    setDeletingPendId(id);
    try {
      await apiRequest(`/api/admin/pendencias/${id}`, { method: 'DELETE' });
      setConfirmDeletePendId(null);
      await onRefresh();
      onNotify(`Pendência #${id} excluída.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir pendência.', 'err');
    } finally {
      setDeletingPendId(null);
    }
  }

  async function handleAdminExcluirPassagem(p: PassagemServico) {
    setDeletingPassId(p.id);
    setErrorByTurno((prev) => {
      const next = { ...prev };
      delete next[p.turno_id];
      return next;
    });
    try {
      await apiRequest(`/api/admin/passagens/${p.id}`, { method: 'DELETE' });
      setConfirmDeletePassId(null);
      await onRefresh();
      onNotify(`Passagem #${p.id} excluída permanentemente.`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir passagem.';
      setErrorByTurno((prev) => ({ ...prev, [p.turno_id]: msg }));
      onNotify(msg, 'err');
    } finally {
      setDeletingPassId(null);
    }
  }

  async function confirmarParticipacao(turnoId: number, comObjecao: boolean) {
    const objecao = (objecaoByTurno[turnoId] || '').trim();
    if (comObjecao && !objecao) {
      const msg = 'Descreva sua objeção antes de enviar.';
      setErrorByTurno((prev) => ({ ...prev, [turnoId]: msg }));
      onNotify(msg, 'err');
      return;
    }
    setBusyParticipacaoTurno(turnoId);
    setErrorByTurno((prev) => {
      const next = { ...prev };
      delete next[turnoId];
      return next;
    });
    try {
      await apiRequest(`/api/turnos/${turnoId}/confirmar-participacao`, {
        method: 'POST',
        body: { objecao: comObjecao ? objecao : null },
      });
      setObjecaoByTurno((prev) => {
        const next = { ...prev };
        delete next[turnoId];
        return next;
      });
      await onRefresh();
      onNotify(
        comObjecao
          ? `Confirmação com objeção registrada no turno #${turnoId}. O administrador será notificado.`
          : `Você confirmou o fechamento do turno #${turnoId}!`,
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao confirmar participação.';
      setErrorByTurno((prev) => ({ ...prev, [turnoId]: msg }));
      onNotify(msg, 'err');
    } finally {
      setBusyParticipacaoTurno(null);
    }
  }

  async function enviarInteracao(turnoId: number) {
    const tipo = interacaoTipoByTurno[turnoId] || 'COMENTARIO';
    const texto = (interacaoTextoByTurno[turnoId] || '').trim();
    if (texto.length < 2) {
      const msg = 'Escreva sua mensagem antes de enviar.';
      setErrorByTurno((prev) => ({ ...prev, [turnoId]: msg }));
      onNotify(msg, 'err');
      return;
    }
    setBusyInteracaoTurno(turnoId);
    setErrorByTurno((prev) => {
      const next = { ...prev };
      delete next[turnoId];
      return next;
    });
    try {
      await apiRequest(`/api/passagens/${turnoId}/interacoes`, {
        method: 'POST',
        body: { tipo, texto },
      });
      setInteracaoTextoByTurno((prev) => ({ ...prev, [turnoId]: '' }));
      await onRefresh();
      onNotify(
        tipo === 'CONTESTACAO'
          ? 'Contestação registrada! O administrador foi alertado.'
          : 'Comentário adicionado à passagem.',
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem.';
      setErrorByTurno((prev) => ({ ...prev, [turnoId]: msg }));
      onNotify(msg, 'err');
    } finally {
      setBusyInteracaoTurno(null);
    }
  }

  async function excluirInteracaoAdmin(turnoId: number, interacaoId: string) {
    const key = `${turnoId}:${interacaoId}`;
    setDeletingIntKey(key);
    try {
      await apiRequest(`/api/admin/passagens/${turnoId}/interacoes/${encodeURIComponent(interacaoId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteIntKey(null);
      await onRefresh();
      onNotify('Mensagem removida.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover mensagem.', 'err');
    } finally {
      setDeletingIntKey(null);
    }
  }

  const pendenciasAbertas = state.pendencias.filter((p) => !p.resolvida_em);
  const aguardandoCount = state.passagens_servico.filter((p) => p.status === 'AGUARDANDO').length;
  const confirmadasCount = state.passagens_servico.filter((p) => p.status !== 'AGUARDANDO').length;
  const pendentesEquipeCount = Object.entries(state.turnos_participantes || {}).reduce(
    (acc, [tId, list]) => {
      const t = state.turnos.find((x) => x.id === Number(tId));
      if (!t || t.status !== 'ENCERRADO') return acc;
      return acc + list.filter((pt) => !pt.confirmado_em).length;
    },
    0
  );

  return (
    <div className="space-y-6">
      {/* Orientation + Counters */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recebimento e confirmação de turno
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              1. Confira o caixa entregue → 2. Leia as novidades e ocorrências → 3. Se notar diferença ou problema, descreva em ressalvas → 4. Confirme o recebimento.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('turno')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline whitespace-nowrap self-start cursor-pointer"
            >
              <span>Ir para Turnos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="text-slate-500 dark:text-slate-400">Aguardando confirmação</div>
            <div className="text-xl font-mono font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
              {aguardandoCount}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="text-slate-500 dark:text-slate-400">Equipe sem confirmar</div>
            <div
              className={`text-xl font-mono font-semibold mt-0.5 ${
                pendentesEquipeCount > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {pendentesEquipeCount}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="text-slate-500 dark:text-slate-400">Confirmadas e bloqueadas</div>
            <div className="text-xl font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
              {confirmadasCount}
            </div>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="text-slate-500 dark:text-slate-400">Pendências em aberto</div>
            <div className="text-xl font-mono font-semibold text-[#362569] dark:text-[#E4FE43] mt-0.5">
              {pendenciasAbertas.length}
            </div>
          </div>
        </div>
      </section>

      {/* Pending items transmitted across shifts */}
      {pendenciasAbertas.length > 0 && (
        <section className="bg-white dark:bg-[#1B1336] border border-amber-200 dark:border-amber-900/60 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300 mb-1">
            Recados e pendências transmitidas em aberto ({pendenciasAbertas.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Clique em <strong>Resolver</strong> assim que concluir a tarefa deixada pelo turno anterior.
          </p>
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {pendenciasAbertas.map((pend) => (
              <div key={pend.id} className="py-2.5 flex items-center justify-between gap-4">
                <div className="text-xs">
                  <div className="text-slate-900 dark:text-slate-100 font-medium">
                    {pend.descricao}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Turno #{pend.turno_id} · {formatDateTimeBR(pend.criado_em)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void resolverPendencia(pend.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Resolver</span>
                  </button>
                  {isAdmin &&
                    (confirmDeletePendId === pend.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingPendId === pend.id}
                          onClick={() => void handleAdminExcluirPendencia(pend.id)}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                        >
                          {deletingPendId === pend.id ? '...' : 'Confirmar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePendId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePendId(pend.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Handover Records */}
      <section className="space-y-4">
        {state.passagens_servico.length === 0 ? (
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-10 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="font-semibold text-sm text-slate-800 dark:text-slate-200">
              Nenhuma passagem aguardando no momento
            </div>
            <p>
              Quando alguém encerrar um turno na aba <strong>Turnos</strong>, a passagem aparece automaticamente aqui para o próximo funcionário conferir e confirmar.
            </p>
          </div>
        ) : (
          state.passagens_servico.map((p) => {
            const turno = state.turnos.find((t) => t.id === p.turno_id);
            const movsDoTurno = state.movimentacoes_financeiras.filter((m) => m.turno_id === p.turno_id);
            const totalAjustes = movsDoTurno
              .filter((m) => m.tipo === 'AJUSTE')
              .reduce((acc, m) => acc + m.valor, 0);
            const checks = state.registros_checklist.filter(
              (r) => r.turno_id === p.turno_id && r.status === 'COM_NOVIDADE'
            );
            const ocs = state.ocorrencias.filter((o) => o.turno_id === p.turno_id);
            const pends = state.pendencias.filter((pd) => pd.turno_id === p.turno_id);
            const pendsAbertasTurno = pends.filter((pd) => !pd.resolvida_em).length;
            const temDivergencia = Boolean(turno && (turno.diferenca ?? 0) !== 0);
            const locked = p.status !== 'AGUARDANDO';
            const cardError = errorByTurno[p.turno_id];
            const participantes = state.turnos_participantes?.[String(p.turno_id)] || [];
            const isEquipeSaida =
              p.entregue_por === usuario.id ||
              turno?.usuario_id === usuario.id ||
              participantes.some((pt) => pt.usuario_id === usuario.id);
            const interacoes = state.passagens_interacoes?.[String(p.turno_id)] || [];
            const temContestacao = interacoes.some((it) => it.tipo === 'CONTESTACAO');
            const pendentesPart = participantes.filter((pt) => !pt.confirmado_em);
            const comObjecao = participantes.filter((pt) => Boolean(pt.objecao));
            const meuRegistroPart = participantes.find((pt) => pt.usuario_id === usuario.id);
            const isHighlighted = highlightedTurnoId === p.turno_id;
            const tipoDraft = interacaoTipoByTurno[p.turno_id] || 'COMENTARIO';
            const textoDraft = interacaoTextoByTurno[p.turno_id] || '';
            const equipeSaidaNomes = Array.from(
              new Set([p.entregue_por, ...(turno ? [turno.usuario_id] : []), ...participantes.map((pt) => pt.usuario_id)])
            ).map((uid) => getUserName(uid));

            return (
              <div
                key={p.id}
                id={`passagem-turno-${p.turno_id}`}
                className={`rounded-xl p-6 space-y-4 border-2 transition-all ${
                  isHighlighted
                    ? 'ring-4 ring-amber-400/70 dark:ring-[#E4FE43]/60 border-amber-500 dark:border-[#E4FE43] bg-amber-50/30 dark:bg-[#241A47]'
                    : temDivergencia || comObjecao.length > 0 || temContestacao
                      ? 'bg-red-50/40 dark:bg-red-950/20 border-red-400 dark:border-red-700'
                      : 'bg-white dark:bg-[#1B1336] border-[#E4E1F0] dark:border-[#2F2357]'
                }`}
              >
                {temDivergencia && turno && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-600 text-white text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        ATENÇÃO: DIVERGÊNCIA NO CAIXA ({formatBRL(turno.diferenca ?? 0)})
                      </div>
                      <div className="mt-0.5 opacity-95">
                        {turno.justificativa
                          ? `Justificativa registrada: ${turno.justificativa}`
                          : 'Este turno foi encerrado com diferença entre o valor esperado e o valor entregue.'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EEEBF6] dark:border-[#281E4A]">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Passagem #{p.id} · Turno #{p.turno_id}
                      {turno ? ` · ${formatDateBR(turno.data_operacao)}` : ''}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                      Entregou o turno (saída): {equipeSaidaNomes.join(', ')}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Recebido por (próximo turno):{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {p.recebido_por ? getUserName(p.recebido_por) : 'Aguardando próximo turno'}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        p.status === 'RECEBIDA'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : p.status === 'AGUARDANDO'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {locked && <Lock className="w-3.5 h-3.5" />}
                      <span>{labelStatusPassagem(p.status)}</span>
                    </div>
                    {isAdmin &&
                      (confirmDeletePassId === p.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingPassId === p.id}
                            onClick={() => void handleAdminExcluirPassagem(p)}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                          >
                            {deletingPassId === p.id ? '...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePassId(null)}
                            className="px-2.5 py-1 text-[11px] font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePassId(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Excluir</span>
                        </button>
                      ))}
                  </div>
                </div>

                {turno && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
                      <div className="text-slate-500 dark:text-slate-400">Saldo esperado</div>
                      <div className="font-mono text-lg font-bold text-[#362569] dark:text-[#E4FE43] mt-0.5 tabular-nums">
                        {formatBRL(turno.saldo_esperado ?? 0)}
                      </div>
                      {totalAjustes !== 0 && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium mt-0.5">
                          Inclui {totalAjustes > 0 ? `+${formatBRL(totalAjustes)}` : formatBRL(totalAjustes)} em ajustes
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
                      <div className="text-slate-500 dark:text-slate-400">Valor entregue</div>
                      <div className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {formatBRL(turno.valor_entregue ?? 0)}
                      </div>
                    </div>
                    <div
                      className={`p-3.5 rounded-lg border ${
                        temDivergencia
                          ? 'bg-red-100 dark:bg-red-950/50 border-red-300 dark:border-red-700'
                          : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      }`}
                    >
                      <div className="text-slate-600 dark:text-slate-300">Diferença</div>
                      <div
                        className={`font-mono text-lg font-bold mt-0.5 tabular-nums ${
                          temDivergencia
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {temDivergencia ? formatBRL(turno.diferenca ?? 0) : 'R$ 0,00 (OK)'}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
                      <div className="text-slate-500 dark:text-slate-400">Alertas do turno</div>
                      <div className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1 space-y-0.5">
                        <div>{checks.length} novidade(s) · {ocs.length} ocorrência(s)</div>
                        <div className={pendsAbertasTurno > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 font-normal text-xs'}>
                          {pendsAbertasTurno} pendência(s) em aberto
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {p.observacoes && (
                  <div className="text-xs text-slate-900 dark:text-slate-100 bg-[#EFEAFA] dark:bg-[#241A47] p-4 rounded-lg border-l-4 border-[#362569] dark:border-[#E4FE43] whitespace-pre-line">
                    <div className="font-bold text-[#362569] dark:text-[#E4FE43] mb-1">
                      Observações da passagem
                    </div>
                    {p.observacoes}
                  </div>
                )}

                {pends.length > 0 && (
                  <div className="text-xs space-y-1.5 bg-amber-50 dark:bg-amber-950/35 p-4 rounded-lg border-l-4 border-amber-500">
                    <div className="font-bold text-amber-900 dark:text-amber-300">
                      Pendências transmitidas ({pendsAbertasTurno} em aberto)
                    </div>
                    {pends.map((pd) => (
                      <div key={pd.id} className="text-amber-950 dark:text-amber-100">
                        • <strong>{pd.descricao}</strong>{' '}
                        <span className="opacity-75">
                          ({pd.resolvida_em ? 'Resolvida' : 'Em aberto'})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {checks.length > 0 && (
                  <div className="text-xs space-y-1.5 bg-[#F7F5FC] dark:bg-[#140E2A] p-3.5 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Itens do checklist com novidade ({checks.length}):
                    </div>
                    {checks.map((c) => (
                      <div key={c.id} className="text-slate-700 dark:text-slate-300">
                        • <strong>{state.itens_checklist.find((i) => i.id === c.item_id)?.nome || `#${c.item_id}`}</strong>{' '}
                        ({labelStatusItem(c.status)}): {c.descricao}
                      </div>
                    ))}
                  </div>
                )}

                {ocs.length > 0 && (
                  <div className="text-xs space-y-1.5 bg-[#F7F5FC] dark:bg-[#140E2A] p-3.5 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Ocorrências registradas neste turno ({ocs.length}):
                    </div>
                    {ocs.map((o) => (
                      <div key={o.id} className="text-slate-700 dark:text-slate-300">
                        • <strong>{o.titulo}</strong> ({o.categoria}): {o.descricao}
                      </div>
                    ))}
                  </div>
                )}

                {(() => {
                  const achadosTurno = (state.achados_perdidos || []).filter(
                    (a) => a.turno_id === p.turno_id
                  );
                  if (achadosTurno.length === 0) return null;
                  return (
                    <div className="text-xs space-y-2 bg-[#F7F5FC] dark:bg-[#140E2A] p-3.5 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                        <PackageSearch className="w-3.5 h-3.5 text-[#4E3596] dark:text-[#E4FE43]" />
                        <span>Achados e perdidos deste turno ({achadosTurno.length})</span>
                      </div>
                      <div className="space-y-2">
                        {achadosTurno.map((a) => (
                          <div
                            key={a.id}
                            className="flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            {a.foto_caminho && (
                              <AuthImage
                                filename={a.foto_caminho}
                                alt={a.titulo}
                                className="w-10 h-10"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {a.titulo}{' '}
                                <span
                                  className={
                                    a.status === 'DEVOLVIDO'
                                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                      : 'text-amber-700 dark:text-amber-400 font-medium'
                                  }
                                >
                                  ({a.status === 'DEVOLVIDO' ? 'Achado / devolvido' : 'Perdido'})
                                </span>
                              </div>
                              {a.descricao && <div className="truncate">{a.descricao}</div>}
                              {a.status === 'DEVOLVIDO' && (
                                <div className="text-slate-500 dark:text-slate-400">
                                  Resolvido por {getUserName(a.encontrado_por)}
                                  {a.entregue_para ? ` · Entregue para: ${a.entregue_para}` : ''}
                                  {a.encontrado_em ? ` (${formatDateTimeBR(a.encontrado_em)})` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {participantes.length > 0 && (
                  <div
                    className={`p-4 rounded-lg border-l-4 text-xs space-y-2.5 ${
                      comObjecao.length > 0
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-600'
                        : pendentesPart.length > 0
                          ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-500'
                          : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <Users className="w-4 h-4 shrink-0" />
                        <span>Confirmação de quem trabalhou neste turno</span>
                      </div>
                      <span className="font-mono text-[11px] font-semibold">
                        {participantes.length - pendentesPart.length}/{participantes.length} confirmaram
                      </span>
                    </div>

                    {pendentesPart.length > 0 && (
                      <div className="text-amber-900 dark:text-amber-200 font-semibold">
                        Fechamento ainda não confirmado por:{' '}
                        {pendentesPart.map((pt) => getUserName(pt.usuario_id)).join(', ')}.
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {participantes.map((pt) => (
                        <div
                          key={pt.usuario_id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-700 dark:text-slate-200"
                        >
                          <div>
                            <strong>{getUserName(pt.usuario_id)}</strong>:{' '}
                            {!pt.confirmado_em ? (
                              <span className="text-amber-800 dark:text-amber-300 font-medium">
                                Aguardando análise e confirmação
                              </span>
                            ) : pt.objecao ? (
                              <span className="text-red-700 dark:text-red-300 font-semibold">
                                Confirmou com objeção — “{pt.objecao}”
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Confirmou o fechamento (de acordo)
                              </span>
                            )}
                          </div>
                          {pt.confirmado_em && (
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              {formatDateTimeBR(pt.confirmado_em)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {meuRegistroPart && !meuRegistroPart.confirmado_em && turno?.status === 'ENCERRADO' && (
                      <div className="mt-3 pt-3 border-t border-amber-300/60 dark:border-amber-800/60 space-y-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          Sua confirmação de participação neste turno
                        </div>
                        <textarea
                          rows={2}
                          value={objecaoByTurno[p.turno_id] || ''}
                          onChange={(e) =>
                            setObjecaoByTurno((prev) => ({
                              ...prev,
                              [p.turno_id]: e.target.value,
                            }))
                          }
                          placeholder="Se não concordar com algum valor ou anotação do fechamento, escreva sua objeção aqui (opcional)..."
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyParticipacaoTurno === p.turno_id}
                            onClick={() => void confirmarParticipacao(p.turno_id, false)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {busyParticipacaoTurno === p.turno_id
                                ? 'Salvando...'
                                : 'Confirmar fechamento (estou de acordo)'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busyParticipacaoTurno === p.turno_id}
                            onClick={() => void confirmarParticipacao(p.turno_id, true)}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-400 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50 disabled:opacity-50 cursor-pointer"
                          >
                            Confirmar com objeção
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {cardError && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cardError}</span>
                  </div>
                )}

                {locked ? (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-6 gap-y-1">
                    <span>
                      Recebido por (próximo turno):{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {getUserName(p.recebido_por)}
                      </strong>
                    </span>
                    <span className="font-mono">{formatDateTimeBR(p.recebida_em)}</span>
                    {p.ressalvas && (
                      <span className="text-red-700 dark:text-red-400 font-medium">
                        Ressalvas: {p.ressalvas}
                      </span>
                    )}
                  </div>
                ) : isEquipeSaida ? (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 bg-[#F7F5FC] dark:bg-[#140E2A] p-3 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <UserCheck className="w-4 h-4 shrink-0 text-[#4E3596] dark:text-[#E4FE43] mt-0.5" />
                    <span>
                      Você fez parte da equipe que entregou este turno. Por segurança, quem precisa confirmar o recebimento é alguém do <strong>próximo turno</strong> com a própria conta.
                    </span>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Ressalvas / observações no recebimento (obrigatório apenas se houver divergência ou problema)
                      </label>
                      <textarea
                        rows={2}
                        value={ressalvasByTurno[p.turno_id] || ''}
                        onChange={(e) =>
                          setRessalvasByTurno((prev) => ({
                            ...prev,
                            [p.turno_id]: e.target.value,
                          }))
                        }
                        placeholder="Ex.: Conferi o caixa e estava R$ 5,00 a menos..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyTurno === p.turno_id}
                        onClick={() => void confirmar(p, 'RECEBIDA')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {busyTurno === p.turno_id ? 'Confirmando...' : 'Tudo certo — confirmar recebimento'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyTurno === p.turno_id}
                        onClick={() => void confirmar(p, 'RECEBIDA_COM_RESSALVAS')}
                        className="px-4 py-2 text-xs font-semibold rounded-lg border border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50 cursor-pointer"
                      >
                        Receber com ressalvas
                      </button>
                    </div>
                  </div>
                )}

                {/* Comentários e Contestações (aberto a qualquer funcionário, mesmo após bloqueio) */}
                <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#362569] dark:text-[#E4FE43]">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Comentários e contestações ({interacoes.length})</span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Qualquer funcionário pode comentar ou contestar
                    </span>
                  </div>

                  {interacoes.length > 0 && (
                    <div className="space-y-2">
                      {interacoes.map((it) => {
                        const isContest = it.tipo === 'CONTESTACAO';
                        const intKey = `${p.turno_id}:${it.id}`;
                        return (
                          <div
                            key={it.id}
                            className={`p-3 rounded-lg border text-xs space-y-1 ${
                              isContest
                                ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-950 dark:text-red-100'
                                : 'bg-[#F7F5FC] dark:bg-[#140E2A] border-[#E4E1F0] dark:border-[#2F2357] text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                    isContest
                                      ? 'bg-red-600 text-white'
                                      : 'bg-[#362569] text-white dark:bg-[#E4FE43] dark:text-[#1D123D]'
                                  }`}
                                >
                                  {isContest ? 'Contestação' : 'Comentário'}
                                </span>
                                <span className="font-semibold">{getUserName(it.usuario_id)}</span>
                                <span className="text-[11px] font-mono opacity-70">
                                  {formatDateTimeBR(it.criado_em)}
                                </span>
                              </div>
                              {isAdmin &&
                                (confirmDeleteIntKey === intKey ? (
                                  <span className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={deletingIntKey === intKey}
                                      onClick={() => void excluirInteracaoAdmin(p.turno_id, it.id)}
                                      className="px-2 py-0.5 text-[10px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white cursor-pointer"
                                    >
                                      Confirmar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteIntKey(null)}
                                      className="px-2 py-0.5 text-[10px] rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteIntKey(intKey)}
                                    className="text-[11px] text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                                  >
                                    Excluir
                                  </button>
                                ))}
                            </div>
                            <p className="whitespace-pre-line leading-relaxed">{it.texto}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {state.personalizacoes?.permitir_comentarios_passagem !== false &&
                    hasPerm(usuario, state.personalizacoes, 'comentar_passagem') && (
                  <div className="space-y-2 bg-[#F7F5FC] dark:bg-[#140E2A] p-3 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setInteracaoTipoByTurno((prev) => ({
                            ...prev,
                            [p.turno_id]: 'COMENTARIO',
                          }))
                        }
                        className={`px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                          tipoDraft === 'COMENTARIO'
                            ? 'bg-[#362569] text-white dark:bg-[#E4FE43] dark:text-[#1D123D]'
                            : 'border border-[#DFDCEB] dark:border-[#372866] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Comentário / Observação
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setInteracaoTipoByTurno((prev) => ({
                            ...prev,
                            [p.turno_id]: 'CONTESTACAO',
                          }))
                        }
                        className={`px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                          tipoDraft === 'CONTESTACAO'
                            ? 'bg-red-600 text-white'
                            : 'border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                        }`}
                      >
                        Contestação / Reclamação
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={textoDraft}
                        onChange={(e) =>
                          setInteracaoTextoByTurno((prev) => ({
                            ...prev,
                            [p.turno_id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void enviarInteracao(p.turno_id);
                          }
                        }}
                        placeholder={
                          tipoDraft === 'CONTESTACAO'
                            ? 'Descreva sua contestação ou reclamação sobre esta passagem...'
                            : 'Escreva uma observação ou comentário sobre esta passagem...'
                        }
                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                      />
                      <button
                        type="button"
                        disabled={busyInteracaoTurno === p.turno_id || textoDraft.trim().length < 2}
                        onClick={() => void enviarInteracao(p.turno_id)}
                        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                          tipoDraft === 'CONTESTACAO'
                            ? 'bg-red-700 hover:bg-red-800'
                            : 'bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] dark:text-[#1D123D]'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{busyInteracaoTurno === p.turno_id ? 'Enviando...' : 'Enviar'}</span>
                      </button>
                    </div>
                  </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
