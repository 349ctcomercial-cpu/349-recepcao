import { AlertCircle, ArrowRight, CheckCircle2, Lock, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusItem,
  labelStatusPassagem,
} from '../../lib/format';
import type {
  AppStatePayload,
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
}

export function PassagemView({
  state,
  usuario,
  onRefresh,
  onNotify,
  onNavigate,
}: PassagemViewProps) {
  const [ressalvasByTurno, setRessalvasByTurno] = useState<Record<number, string>>({});
  const [busyTurno, setBusyTurno] = useState<number | null>(null);
  const [errorByTurno, setErrorByTurno] = useState<Record<number, string>>({});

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

  const pendenciasAbertas = state.pendencias.filter((p) => !p.resolvida_em);
  const aguardandoCount = state.passagens_servico.filter((p) => p.status === 'AGUARDANDO').length;
  const confirmadasCount = state.passagens_servico.filter((p) => p.status !== 'AGUARDANDO').length;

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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="text-slate-500 dark:text-slate-400">Aguardando confirmação</div>
            <div className="text-xl font-mono font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
              {aguardandoCount}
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
                <button
                  type="button"
                  onClick={() => void resolverPendencia(pend.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Resolver</span>
                </button>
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
            const checks = state.registros_checklist.filter(
              (r) => r.turno_id === p.turno_id && r.status === 'COM_NOVIDADE'
            );
            const ocs = state.ocorrencias.filter((o) => o.turno_id === p.turno_id);
            const pends = state.pendencias.filter((pd) => pd.turno_id === p.turno_id);
            const isOwner = p.entregue_por === usuario.id;
            const locked = p.status !== 'AGUARDANDO';
            const cardError = errorByTurno[p.turno_id];

            return (
              <div
                key={p.id}
                className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EEEBF6] dark:border-[#281E4A]">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Passagem #{p.id} · Turno #{p.turno_id}
                      {turno ? ` · ${formatDateBR(turno.data_operacao)}` : ''}
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                      Entregue por {getUserName(p.entregue_por)}
                    </h3>
                  </div>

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
                </div>

                {turno && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Saldo esperado</div>
                      <div className="font-mono font-semibold mt-0.5">
                        {formatBRL(turno.saldo_esperado ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Valor entregue</div>
                      <div className="font-mono font-semibold mt-0.5">
                        {formatBRL(turno.valor_entregue ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Diferença</div>
                      <div
                        className={`font-mono font-semibold mt-0.5 ${
                          (turno.diferenca ?? 0) !== 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatBRL(turno.diferenca ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        Novidades / Ocorrências
                      </div>
                      <div className="font-mono font-semibold mt-0.5">
                        {checks.length} item(ns) · {ocs.length} ocorrência(s)
                      </div>
                    </div>
                  </div>
                )}

                {p.observacoes && (
                  <div className="text-xs text-slate-700 dark:text-slate-300 bg-[#F7F5FC] dark:bg-[#140E2A]/60 p-3 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357] whitespace-pre-line">
                    <span className="font-semibold">Observações: </span>
                    {p.observacoes}
                  </div>
                )}

                {checks.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Itens do checklist com novidade:
                    </div>
                    {checks.map((c) => (
                      <div key={c.id} className="text-slate-600 dark:text-slate-400">
                        •{' '}
                        {state.itens_checklist.find((i) => i.id === c.item_id)?.nome ||
                          `#${c.item_id}`}{' '}
                        ({labelStatusItem(c.status)}): {c.descricao}
                      </div>
                    ))}
                  </div>
                )}

                {ocs.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Ocorrências registradas neste turno:
                    </div>
                    {ocs.map((o) => (
                      <div key={o.id} className="text-slate-600 dark:text-slate-400">
                        • <strong>{o.titulo}</strong> ({o.categoria}): {o.descricao}
                      </div>
                    ))}
                  </div>
                )}

                {pends.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-slate-700 dark:text-slate-300">
                      Pendências transmitidas:
                    </div>
                    {pends.map((pd) => (
                      <div key={pd.id} className="text-slate-600 dark:text-slate-400">
                        • {pd.descricao}{' '}
                        <span className="text-slate-400">
                          ({pd.resolvida_em ? 'Resolvida' : 'Em aberto'})
                        </span>
                      </div>
                    ))}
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
                      Recebido por:{' '}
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
                ) : isOwner ? (
                  <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 bg-[#F7F5FC] dark:bg-[#140E2A] p-3 rounded-lg border border-[#E4E1F0] dark:border-[#2F2357]">
                    <UserCheck className="w-4 h-4 shrink-0 text-[#4E3596] dark:text-[#E4FE43] mt-0.5" />
                    <span>
                      Você encerrou e entregou este turno. Por segurança, quem precisa confirmar o recebimento é o <strong>próximo funcionário</strong> logado com a própria conta.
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
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
