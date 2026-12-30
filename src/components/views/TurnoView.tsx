import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Lock,
  Plus,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  calcularResumoFinanceiro,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusTurno,
  parseBRLToCentavos,
  todayISO,
} from '../../lib/format';
import type {
  AppStatePayload,
  FocusTarget,
  Turno,
  UsuarioPublico,
  ViewRoute,
} from '../../types/domain';

interface TurnoViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onSelectTurno: (id: number | null) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
  focusTarget?: FocusTarget | null;
  onOpenFocus?: (target: Omit<FocusTarget, 'nonce'>) => void;
}

export function TurnoView({
  state,
  usuario,
  turnoAtivo,
  onSelectTurno,
  onRefresh,
  onNotify,
  onNavigate,
  focusTarget,
  onOpenFocus,
}: TurnoViewProps) {
  const [dataOp, setDataOp] = useState(todayISO());
  const [configId, setConfigId] = useState<number>(state.configuracoes_turnos[0]?.id || 1);
  const [valorInicial, setValorInicial] = useState(() => {
    const def = state.personalizacoes?.valor_inicial_padrao ?? 15000;
    return (def / 100).toFixed(2).replace('.', ',');
  });
  const [recebidoDeIds, setRecebidoDeIds] = useState<number[]>([]);
  const [participantesIds, setParticipantesIds] = useState<number[]>([]);
  const [obsIniciais, setObsIniciais] = useState('');
  const [submittingOpen, setSubmittingOpen] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const didAutoConfig = useRef(false);

  // Active shift participants state
  const [novoParticipanteId, setNovoParticipanteId] = useState<string>('');
  const [busyParticipante, setBusyParticipante] = useState(false);
  const [highlightedTurnoId, setHighlightedTurnoId] = useState<number | null>(null);
  const lastAutoTurnoAntId = useRef<number | null>(null);

  // Closing shift state
  const [valorEntregue, setValorEntregue] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [obsFinais, setObsFinais] = useState('');
  const [pendenciaInput, setPendenciaInput] = useState('');
  const [pendencias, setPendencias] = useState<string[]>([]);
  const [confirmCloseModal, setConfirmCloseModal] = useState(false);
  const [submittingClose, setSubmittingClose] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [deleteTargetTurno, setDeleteTargetTurno] = useState<Turno | null>(null);
  const [deletingTurno, setDeletingTurno] = useState(false);
  const [deleteTurnoError, setDeleteTurnoError] = useState<string | null>(null);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';
  const isPriv = isAdmin || usuario.perfil === 'GERENCIA';
  const hojeStr = useMemo(() => todayISO(), []);

  const colegasAtivos = useMemo(
    () => state.usuarios.filter((u) => u.ativo && !u.excluido && u.id !== usuario.id),
    [state.usuarios, usuario.id]
  );

  const meusTurnosPendentesConfirmacao = useMemo(() => {
    if (usuario.perfil === 'ADMINISTRADOR') return [];
    return state.turnos.filter((t) => {
      if (t.status !== 'ENCERRADO') return false;
      const list = state.turnos_participantes?.[String(t.id)] || [];
      return list.some((p) => p.usuario_id === usuario.id && !p.confirmado_em);
    });
  }, [state.turnos, state.turnos_participantes, usuario.id, usuario.perfil]);

  // Smart lookup: prefer latest shift on the SAME dataOp, otherwise latest closed shift prior to dataOp
  const turnoAnterior = useMemo(() => {
    const doDia = state.turnos
      .filter((t) => t.data_operacao === dataOp)
      .sort((a, b) => b.id - a.id);
    if (doDia.length > 0) return doDia[0];

    const anteriores = state.turnos
      .filter((t) => t.data_operacao < dataOp && t.status === 'ENCERRADO')
      .sort((a, b) => b.id - a.id);
    if (anteriores.length > 0) return anteriores[0];

    return state.turnos.find((t) => t.status === 'ENCERRADO') || null;
  }, [state.turnos, dataOp]);

  const valorEsperadoAnterior = useMemo(() => {
    if (!turnoAnterior) return null;
    if (turnoAnterior.valor_entregue !== null) return turnoAnterior.valor_entregue;
    if (turnoAnterior.saldo_esperado !== null) return turnoAnterior.saldo_esperado;
    return turnoAnterior.valor_inicial;
  }, [turnoAnterior]);

  const [receberEsperado, setReceberEsperado] = useState(true);

  useEffect(() => {
    if (!isAdmin && dataOp !== hojeStr) {
      setDataOp(hojeStr);
    }
  }, [isAdmin, dataOp, hojeStr]);

  const usuariosAtivosLista = useMemo(
    () => state.usuarios.filter((u) => u.ativo && !u.excluido),
    [state.usuarios]
  );

  // Smart auto-select shift period: prefer first config not opened today in America/Sao_Paulo, else match current hour
  useEffect(() => {
    if (didAutoConfig.current || state.configuracoes_turnos.length === 0) return;
    const openedToday = new Set(
      state.turnos.filter((t) => t.data_operacao === dataOp).map((t) => t.configuracao_id)
    );
    const firstFree = state.configuracoes_turnos.find((c) => !openedToday.has(c.id));
    if (firstFree) {
      setConfigId(firstFree.id);
      didAutoConfig.current = true;
      return;
    }
    try {
      const nowParts = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
      const matched = state.configuracoes_turnos.find(
        (c) => nowParts >= c.entrada && nowParts < c.saida
      );
      if (matched) setConfigId(matched.id);
    } catch {
      // ignore timezone formatting issues
    }
    didAutoConfig.current = true;
  }, [state.configuracoes_turnos, state.turnos, dataOp]);

  useEffect(() => {
    if (valorEsperadoAnterior !== null && receberEsperado) {
      setValorInicial((valorEsperadoAnterior / 100).toFixed(2).replace('.', ','));
    }
    if (turnoAnterior && lastAutoTurnoAntId.current !== turnoAnterior.id) {
      const activeIds = new Set(usuariosAtivosLista.map((u) => u.id));
      const parts = state.turnos_participantes?.[String(turnoAnterior.id)] || [];
      const sugeridos = Array.from(
        new Set([turnoAnterior.usuario_id, ...parts.map((pt) => pt.usuario_id)])
      ).filter((uid) => activeIds.has(uid));
      setRecebidoDeIds(sugeridos);
      lastAutoTurnoAntId.current = turnoAnterior.id;
    }
  }, [
    valorEsperadoAnterior,
    receberEsperado,
    turnoAnterior?.id,
    turnoAnterior?.usuario_id,
    usuariosAtivosLista,
    state.turnos_participantes,
  ]);

  useEffect(() => {
    const activeIds = new Set(usuariosAtivosLista.map((u) => u.id));
    setRecebidoDeIds((prev) => {
      const next = prev.filter((id) => activeIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [usuariosAtivosLista]);

  useEffect(() => {
    if (focusTarget?.tipo === 'turno') {
      setHighlightedTurnoId(focusTarget.id);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(`turno-row-${focusTarget.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      const clearTimer = window.setTimeout(() => setHighlightedTurnoId(null), 5000);
      return () => {
        window.clearTimeout(timer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [focusTarget?.nonce, focusTarget?.tipo, focusTarget?.id]);

  const valorInicialCentavos = parseBRLToCentavos(valorInicial);
  const diferencaAbertura =
    valorEsperadoAnterior !== null && valorInicialCentavos !== null
      ? valorInicialCentavos - valorEsperadoAnterior
      : null;

  const resumoAtivo = useMemo(() => {
    if (!turnoAtivo) return null;
    const movs = state.movimentacoes_financeiras.filter((m) => m.turno_id === turnoAtivo.id);
    return calcularResumoFinanceiro(turnoAtivo.valor_inicial, movs);
  }, [state.movimentacoes_financeiras, turnoAtivo]);

  const valorEntregueCentavos = parseBRLToCentavos(valorEntregue);
  const diferencaPrevista =
    resumoAtivo && valorEntregueCentavos !== null
      ? valorEntregueCentavos - resumoAtivo.saldo_esperado
      : null;

  async function handleAbrirTurno(e: React.FormEvent) {
    e.preventDefault();
    setOpenError(null);
    const centavos = parseBRLToCentavos(valorInicial);
    if (centavos === null || centavos < 0) {
      const msg = 'Informe um valor inicial válido em reais (ex.: 150,00).';
      setOpenError(msg);
      onNotify(msg, 'err');
      return;
    }
    const efetivoCentavos =
      receberEsperado && valorEsperadoAnterior !== null ? valorEsperadoAnterior : centavos;
    const obsFinalAbrir = (() => {
      const base = obsIniciais.trim();
      if (
        valorEsperadoAnterior !== null &&
        !receberEsperado &&
        efetivoCentavos !== valorEsperadoAnterior
      ) {
        const nota = `[Abertura com diferença] Esperado do turno anterior #${turnoAnterior?.id}: ${formatBRL(valorEsperadoAnterior)} · Recebido informado: ${formatBRL(efetivoCentavos)} (diferença: ${formatBRL(efetivoCentavos - valorEsperadoAnterior)}).`;
        return base ? `${base}\n${nota}` : nota;
      }
      return base || null;
    })();

    const firstRecUser = recebidoDeIds
      .map((uid) => usuariosAtivosLista.find((u) => u.id === uid))
      .find(Boolean);

    setSubmittingOpen(true);
    try {
      const criado = await apiRequest<
        Turno & {
          passagem_vinculada?: {
            turno_id: number;
            usuario_id: number;
            usuario_nome: string;
          } | null;
        }
      >('/api/turnos/abrir', {
        method: 'POST',
        body: {
          data_operacao:
            isAdmin || state.personalizacoes?.permitir_funcionario_data_passada ? dataOp : hojeStr,
          configuracao_id: configId,
          valor_inicial: efetivoCentavos,
          entregue_por: firstRecUser ? firstRecUser.funcionario_id : null,
          recebido_de_ids: recebidoDeIds,
          observacoes: obsFinalAbrir,
          participantes_ids:
            state.personalizacoes?.permitir_multiplos_participantes === false ? [] : participantesIds,
        },
      });
      setObsIniciais('');
      setParticipantesIds([]);
      onSelectTurno(criado.id);
      await onRefresh();
      if (criado.passagem_vinculada) {
        onNotify(
          `Turno #${criado.id} aberto! A passagem do turno #${criado.passagem_vinculada.turno_id} foi marcada automaticamente como recebida (confirmação vinculada de ${criado.passagem_vinculada.usuario_nome}).`,
          'ok'
        );
      } else {
        onNotify(`Turno #${criado.id} aberto com sucesso! Agora você já pode lançar Caixa, Checklist e Ocorrências.`, 'ok');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao abrir turno.';
      setOpenError(msg);
      onNotify(msg, 'err');
    } finally {
      setSubmittingOpen(false);
    }
  }

  function addPendencia() {
    const clean = pendenciaInput.trim();
    if (!clean) return;
    setPendencias((prev) => [...prev, clean]);
    setPendenciaInput('');
  }

  function preencherSaldoEsperado() {
    if (!resumoAtivo) return;
    const formatted = (resumoAtivo.saldo_esperado / 100).toFixed(2).replace('.', ',');
    setValorEntregue(formatted);
    setCloseError(null);
  }

  function abrirConfirmacaoEncerramento() {
    setCloseError(null);
    if (valorEntregueCentavos === null || valorEntregueCentavos < 0) {
      const msg = 'Informe quanto dinheiro foi contado na gaveta ao encerrar.';
      setCloseError(msg);
      return;
    }
    if (diferencaPrevista !== 0 && !justificativa.trim()) {
      const msg = 'Existe diferença entre o saldo esperado e o entregue. Preencha a justificativa abaixo antes de encerrar.';
      setCloseError(msg);
      return;
    }
    setConfirmCloseModal(true);
  }

  async function handleEncerrarTurno() {
    if (!turnoAtivo || !resumoAtivo) return;
    if (valorEntregueCentavos === null || valorEntregueCentavos < 0) {
      setCloseError('Informe o valor efetivamente entregue em dinheiro.');
      return;
    }
    if (diferencaPrevista !== 0 && !justificativa.trim()) {
      setCloseError('Há divergência de caixa. Preencha a justificativa obrigatória.');
      return;
    }
    setSubmittingClose(true);
    setCloseError(null);
    try {
      await apiRequest(`/api/turnos/${turnoAtivo.id}/encerrar`, {
        method: 'POST',
        body: {
          valor_entregue: valorEntregueCentavos,
          justificativa: justificativa.trim() || null,
          observacoes_finais: obsFinais.trim() || null,
          pendencias_transmitidas: pendencias,
        },
      });
      setConfirmCloseModal(false);
      setValorEntregue('');
      setJustificativa('');
      setObsFinais('');
      setPendencias([]);
      await onRefresh();
      onNotify('Turno encerrado! A passagem foi criada para o próximo funcionário confirmar.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao encerrar turno.';
      setCloseError(msg);
      onNotify(msg, 'err');
      setConfirmCloseModal(false);
    } finally {
      setSubmittingClose(false);
    }
  }

  async function handleAdminExcluirTurno() {
    if (!deleteTargetTurno) return;
    setDeletingTurno(true);
    setDeleteTurnoError(null);
    try {
      await apiRequest(`/api/admin/turnos/${deleteTargetTurno.id}`, { method: 'DELETE' });
      const removedId = deleteTargetTurno.id;
      setDeleteTargetTurno(null);
      if (turnoAtivo?.id === removedId) {
        onSelectTurno(null);
      }
      await onRefresh();
      onNotify(`Turno #${removedId} excluído permanentemente.`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir turno.';
      setDeleteTurnoError(msg);
      onNotify(msg, 'err');
    } finally {
      setDeletingTurno(false);
    }
  }

  function toggleParticipanteOpen(userId: number) {
    setParticipantesIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  function toggleRecebidoDe(userId: number) {
    setRecebidoDeIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  async function handleAddParticipanteAtivo() {
    if (!turnoAtivo || !novoParticipanteId) return;
    setBusyParticipante(true);
    try {
      const added = await apiRequest<{
        passagem_vinculada?: {
          turno_id: number;
          usuario_id: number;
          usuario_nome: string;
        } | null;
      }>(`/api/turnos/${turnoAtivo.id}/participantes`, {
        method: 'POST',
        body: { usuario_id: Number(novoParticipanteId) },
      });
      setNovoParticipanteId('');
      await onRefresh();
      if (added.passagem_vinculada) {
        onNotify(
          `Participante adicionado! A passagem do turno #${added.passagem_vinculada.turno_id} foi marcada automaticamente como recebida (confirmação vinculada de ${added.passagem_vinculada.usuario_nome}).`,
          'ok'
        );
      } else {
        onNotify('Participante adicionado à equipe deste turno.', 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar participante.', 'err');
    } finally {
      setBusyParticipante(false);
    }
  }

  async function handleRemoveParticipanteAtivo(userId: number) {
    if (!turnoAtivo) return;
    setBusyParticipante(true);
    try {
      await apiRequest(`/api/turnos/${turnoAtivo.id}/participantes/${userId}`, {
        method: 'DELETE',
      });
      await onRefresh();
      onNotify('Participante removido do turno.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover participante.', 'err');
    } finally {
      setBusyParticipante(false);
    }
  }

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };
  const getCfgName = (id: number) => {
    const c = state.configuracoes_turnos.find((x) => x.id === id);
    return c ? `${c.nome} (${c.entrada}–${c.saida})` : `#${id}`;
  };

  const participantesAtivo = turnoAtivo ? state.turnos_participantes?.[String(turnoAtivo.id)] || [] : [];
  const canManageParticipantesAtivo = Boolean(
    turnoAtivo && (turnoAtivo.usuario_id === usuario.id || isPriv) && turnoAtivo.status !== 'ENCERRADO'
  );
  const candidatosParticipanteAtivo = turnoAtivo
    ? state.usuarios.filter(
        (u) =>
          u.ativo &&
          !u.excluido &&
          u.id !== turnoAtivo.usuario_id &&
          !participantesAtivo.some((p) => p.usuario_id === u.id)
      )
    : [];

  return (
    <div className="space-y-6">
      {meusTurnosPendentesConfirmacao.length > 0 && (
        <section className="bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-700 rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                <Users className="w-4 h-4 shrink-0" />
                <span>
                  Você participou de {meusTurnosPendentesConfirmacao.length} turno(s) fechado(s) aguardando sua confirmação
                </span>
              </h2>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Confira o fechamento do caixa e confirme sua participação (ou registre uma objeção, se necessário).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {meusTurnosPendentesConfirmacao.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  const temPass = state.passagens_servico.some((p) => p.turno_id === t.id);
                  if (onOpenFocus) {
                    onOpenFocus({
                      route: temPass ? 'passagem' : 'turno',
                      tipo: temPass ? 'passagem' : 'turno',
                      id: t.id,
                    });
                  } else if (onNavigate && temPass) {
                    onNavigate('passagem');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                <span>
                  Analisar e confirmar Turno #{t.id} ({formatDateBR(t.data_operacao)})
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </section>
      )}
      {/* Step-by-step orientation strip */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
        <div className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
          Como funciona a rotina do turno
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="font-semibold text-[#362569] dark:text-[#E4FE43]">1. Abrir turno</div>
            <p className="mt-1 leading-relaxed">
              Informe o período e o dinheiro inicial recebido na gaveta (troco).
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="font-semibold text-[#362569] dark:text-[#E4FE43]">2. Registrar o dia</div>
            <p className="mt-1 leading-relaxed">
              Lance entradas/retiradas no Caixa, faça o Checklist e anote Ocorrências.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="font-semibold text-[#362569] dark:text-[#E4FE43]">3. Encerrar turno</div>
            <p className="mt-1 leading-relaxed">
              Conte o caixa físico, deixe recados/pendências e clique em encerrar.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]">
            <div className="font-semibold text-[#362569] dark:text-[#E4FE43]">4. Confirmar passagem</div>
            <p className="mt-1 leading-relaxed">
              Quem assumir entra com o próprio login e confirma o recebimento na aba Passagem.
            </p>
          </div>
        </div>

        {turnoAtivo && onNavigate && (
          <div className="mt-4 pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 mr-1">
              Ir direto com o turno #{turnoAtivo.id}:
            </span>
            <button
              type="button"
              onClick={() => onNavigate('financeiro')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5 text-[#4E3596] dark:text-[#E4FE43]" />
              <span>Lançar Caixa</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('checklist')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#4E3596] dark:text-[#E4FE43]" />
              <span>Fazer Checklist</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ocorrencias')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-[#4E3596] dark:text-[#E4FE43]" />
              <span>Registrar Problema</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('passagem')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
            >
              <span>Ver Passagens</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Open New Shift */}
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Abrir novo turno
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Responsável logado: <strong className="text-slate-800 dark:text-slate-200">{usuario.funcionario_nome}</strong>.
              Não é permitido abrir dois turnos iguais na mesma data e período.
            </p>
          </div>

          {openError && (
            <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{openError}</span>
            </div>
          )}

          <form onSubmit={handleAbrirTurno} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Data de operação
                </label>
                <input
                  type="date"
                  required
                  disabled={!isAdmin && !state.personalizacoes?.permitir_funcionario_data_passada}
                  value={
                    isAdmin || state.personalizacoes?.permitir_funcionario_data_passada
                      ? dataOp
                      : hojeStr
                  }
                  onChange={(e) => setDataOp(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:bg-slate-100 dark:disabled:bg-[#1D1538] disabled:text-slate-600 dark:disabled:text-slate-300 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isAdmin || state.personalizacoes?.permitir_funcionario_data_passada
                    ? 'Você pode abrir turnos em qualquer data.'
                    : 'Somente a data de hoje é permitida.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Período / Turno
                </label>
                <select
                  value={configId}
                  onChange={(e) => setConfigId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
                >
                  {state.configuracoes_turnos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({c.entrada}–{c.saida})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {valorEsperadoAnterior !== null && turnoAnterior && (
              <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-[#362569] dark:text-[#E4FE43]">
                      Valor esperado do turno anterior (#{turnoAnterior.id} ·{' '}
                      {turnoAnterior.data_operacao === dataOp
                        ? 'mesmo dia'
                        : formatDateBR(turnoAnterior.data_operacao)}
                      )
                    </div>
                    <input
                      type="text"
                      readOnly
                      value={formatBRL(valorEsperadoAnterior)}
                      className="mt-1 w-44 px-3 py-1.5 text-sm font-mono font-bold tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-slate-100 dark:bg-[#1F173B] text-slate-900 dark:text-[#E4FE43] cursor-not-allowed"
                    />
                  </div>
                  <label className="inline-flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={receberEsperado}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setReceberEsperado(checked);
                        if (checked) {
                          setValorInicial((valorEsperadoAnterior / 100).toFixed(2).replace('.', ','));
                        }
                      }}
                      className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569]"
                    />
                    <span>
                      <strong>Recebido exatamente o valor esperado</strong>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Desmarque para informar outro valor contado
                      </span>
                    </span>
                  </label>
                </div>

                {!receberEsperado && diferencaAbertura !== null && diferencaAbertura !== 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                    <strong>Diferença na abertura:</strong>{' '}
                    <span className="font-mono font-semibold">{formatBRL(diferencaAbertura)}</span>{' '}
                    ({diferencaAbertura > 0 ? 'a mais' : 'a menos'} do que o esperado). Essa diferença será registrada automaticamente nas observações de abertura.
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor efetivamente recebido (R$)
              </label>
              <input
                type="text"
                required
                inputMode="decimal"
                disabled={valorEsperadoAnterior !== null && receberEsperado}
                value={valorInicial}
                onChange={(e) => setValorInicial(e.target.value)}
                placeholder="150,00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:bg-slate-100 dark:disabled:bg-[#1D1538] disabled:text-slate-600 dark:disabled:text-slate-300 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {valorEsperadoAnterior !== null && receberEsperado
                  ? 'Travado no valor esperado do turno anterior.'
                  : 'Fundo de troco realmente contado na gaveta.'}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#362569] dark:text-[#E4FE43]">
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>De quem você recebeu o caixa (turno anterior)?</span>
                </span>
                {recebidoDeIds.length > 0 && (
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {recebidoDeIds.length} selecionado(s)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Puxamos automaticamente quem fechou o turno anterior. Você pode marcar uma ou mais pessoas. Elas não confirmam esta passagem — apenas quem assumir o <strong>próximo</strong> turno confirma.
              </p>
              {usuariosAtivosLista.length === 0 ? (
                <div className="text-[11px] text-slate-500">Nenhum funcionário ativo encontrado.</div>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {usuariosAtivosLista.map((u) => {
                    const checked = recebidoDeIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                          checked
                            ? 'bg-[#362569] border-[#362569] text-white dark:bg-[#E4FE43] dark:border-[#E4FE43] dark:text-[#1D123D] font-semibold'
                            : 'bg-white dark:bg-[#1B1336] border-[#DFDCEB] dark:border-[#372866] text-slate-700 dark:text-slate-200 hover:bg-[#EFEAFA] dark:hover:bg-[#261B4B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRecebidoDe(u.id)}
                          className="accent-[#362569] dark:accent-[#1D123D]"
                        />
                        <span>{u.funcionario_nome}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              {turnoAnterior && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Turno anterior de referência: <strong>#{turnoAnterior.id}</strong> ({getUserName(turnoAnterior.usuario_id)}).
                </p>
              )}
            </div>

            {colegasAtivos.length > 0 &&
              state.personalizacoes?.permitir_multiplos_participantes !== false && (
              <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#362569] dark:text-[#E4FE43]">
                  <Users className="w-3.5 h-3.5" />
                  <span>Mais alguém vai ficar no caixa neste turno? (opcional)</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Quem for adicionado precisará conferir e confirmar o fechamento depois que o turno for encerrado (podendo registrar objeções se houver).
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {colegasAtivos.map((u) => {
                    const checked = participantesIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                          checked
                            ? 'bg-[#362569] border-[#362569] text-white dark:bg-[#E4FE43] dark:border-[#E4FE43] dark:text-[#1D123D] font-semibold'
                            : 'bg-white dark:bg-[#1B1336] border-[#DFDCEB] dark:border-[#372866] text-slate-700 dark:text-slate-200 hover:bg-[#EFEAFA] dark:hover:bg-[#261B4B]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleParticipanteOpen(u.id)}
                          className="accent-[#362569] dark:accent-[#1D123D]"
                        />
                        <span>{u.funcionario_nome}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Observações ao abrir (opcional)
              </label>
              <textarea
                rows={2}
                value={obsIniciais}
                onChange={(e) => setObsIniciais(e.target.value)}
                placeholder="Ex.: Recebi recepção organizada, sem pendências urgentes..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
              />
            </div>

            <button
              type="submit"
              disabled={submittingOpen}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{submittingOpen ? 'Abrindo...' : 'Abrir turno'}</span>
            </button>
          </form>
        </section>

        {/* Close Active Shift */}
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Encerrar turno ativo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              O saldo esperado soma automaticamente o dinheiro inicial + entradas + vendas de plano - retiradas + ajustes.
              Após encerrar, o turno fica travado para edição.
            </p>
          </div>

          {closeError && (
            <div className="mb-4 flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{closeError}</span>
            </div>
          )}

          {!turnoAtivo || !resumoAtivo ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-lg space-y-1.5">
              <div className="font-medium text-slate-700 dark:text-slate-200">
                Nenhum turno aberto selecionado
              </div>
              <p>
                Abra um turno ao lado ou clique em um turno com status <strong>Aberto / Em andamento</strong> na tabela abaixo.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A]/60 border border-[#E4E1F0] dark:border-[#2F2357] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Turno</span>
                  <span className="font-semibold">
                    #{turnoAtivo.id} · {formatDateBR(turnoAtivo.data_operacao)} ·{' '}
                    {getCfgName(turnoAtivo.configuracao_id)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Valor inicial</span>
                  <span className="font-mono tabular-nums">{formatBRL(resumoAtivo.valor_inicial)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Entradas + Vendas de planos
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{formatBRL(resumoAtivo.entradas + resumoAtivo.vendas_planos)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Retiradas</span>
                  <span className="font-mono tabular-nums text-red-700 dark:text-red-400">
                    -{formatBRL(resumoAtivo.retiradas)}
                  </span>
                </div>
                <div
                  className={`flex justify-between ${
                    resumoAtivo.ajustes !== 0
                      ? 'px-2.5 py-1.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-semibold'
                      : ''
                  }`}
                >
                  <span>Ajustes aplicados</span>
                  <span className="font-mono tabular-nums">
                    {resumoAtivo.ajustes > 0
                      ? `+${formatBRL(resumoAtivo.ajustes)}`
                      : formatBRL(resumoAtivo.ajustes)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#DFDCEB] dark:border-[#372866]">
                  <div className="flex justify-between text-sm font-semibold">
                    <span>Saldo esperado na gaveta</span>
                    <span className="font-mono tabular-nums text-[#362569] dark:text-[#E4FE43]">
                      {formatBRL(resumoAtivo.saldo_esperado)}
                    </span>
                  </div>
                  {resumoAtivo.ajustes !== 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1 text-right">
                      Previsão ajustada automaticamente com os lançamentos de ajuste.
                    </div>
                  )}
                </div>
              </div>

              {/* Active Shift Team Management */}
              <div className="p-3.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#362569] dark:text-[#E4FE43]">
                    <Users className="w-3.5 h-3.5" />
                    <span>Equipe neste turno ({1 + participantesAtivo.length})</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#1B1336] border border-[#DFDCEB] dark:border-[#372866] font-medium">
                    {getUserName(turnoAtivo.usuario_id)}{' '}
                    <span className="text-[10px] text-slate-400">(abriu)</span>
                  </span>
                  {participantesAtivo.map((pt) => (
                    <span
                      key={pt.usuario_id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EFEAFA] dark:bg-[#241A47] border border-[#CFC7EB] dark:border-[#413075] font-medium"
                    >
                      <span>{getUserName(pt.usuario_id)}</span>
                      {canManageParticipantesAtivo && (
                        <button
                          type="button"
                          disabled={busyParticipante}
                          onClick={() => void handleRemoveParticipanteAtivo(pt.usuario_id)}
                          className="text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-40"
                          title="Remover participante"
                          aria-label="Remover participante"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canManageParticipantesAtivo && candidatosParticipanteAtivo.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      value={novoParticipanteId}
                      onChange={(e) => setNovoParticipanteId(e.target.value)}
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                    >
                      <option value="">Adicionar outra pessoa ao turno...</option>
                      {candidatosParticipanteAtivo.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.funcionario_nome}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!novoParticipanteId || busyParticipante}
                      onClick={() => void handleAddParticipanteAtivo()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Valor contado / entregue (R$)
                    </label>
                    <button
                      type="button"
                      onClick={preencherSaldoEsperado}
                      className="text-[11px] font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                    >
                      Usar saldo esperado
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={valorEntregue}
                    onChange={(e) => setValorEntregue(e.target.value)}
                    placeholder="Ex.: 250,00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Diferença (Entregue - Esperado)
                  </label>
                  <div
                    className={`px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-[#F7F5FC] dark:bg-[#140E2A]/60 ${
                      diferencaPrevista === null
                        ? 'text-slate-400'
                        : diferencaPrevista === 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-red-700 dark:text-red-400 font-semibold'
                    }`}
                  >
                    {diferencaPrevista === null
                      ? '—'
                      : diferencaPrevista === 0
                        ? `${formatBRL(0)} (Caixa bateu)`
                        : formatBRL(diferencaPrevista)}
                  </div>
                </div>
              </div>

              {diferencaPrevista !== null && diferencaPrevista !== 0 && (
                <div>
                  <label className="block text-xs font-medium text-red-700 dark:text-red-400 mb-1.5">
                    Justificativa obrigatória da diferença
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={justificativa}
                    onChange={(e) => setJustificativa(e.target.value)}
                    placeholder="Explique o motivo da sobra ou falta no caixa..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Recados / pendências para o próximo turno (opcional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={pendenciaInput}
                    onChange={(e) => setPendenciaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addPendencia();
                      }
                    }}
                    placeholder="Ex.: Verificar impressora sem toner"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addPendencia}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] whitespace-nowrap cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {pendencias.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {pendencias.map((p, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357]"
                      >
                        <span>{p}</span>
                        <button
                          type="button"
                          onClick={() => setPendencias((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Remover pendência"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Observações finais (opcional)
                </label>
                <textarea
                  rows={2}
                  value={obsFinais}
                  onChange={(e) => setObsFinais(e.target.value)}
                  placeholder="Resumo geral para quem vai assumir o próximo turno..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none"
                />
              </div>

              {state.personalizacoes?.lembrete_fechamento && (
                <div className="p-3 rounded-lg bg-[#EFEAFA] dark:bg-[#241A47] border border-[#CFC7EB] dark:border-[#413075] text-xs text-[#2A1C54] dark:text-[#E4FE43]">
                  <strong>Lembrete ao fechar:</strong> {state.personalizacoes.lembrete_fechamento}
                </div>
              )}

              <button
                type="button"
                disabled={valorEntregueCentavos === null}
                onClick={abrirConfirmacaoEncerramento}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Encerrar turno e gerar passagem</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Shifts Table */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Turnos registrados
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Clique em um turno aberto para selecioná-lo como ativo nas abas de Caixa, Checklist e Encerramento.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {state.turnos.length} turno(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">Turno</th>
                <th className="text-left font-medium px-4 py-2.5">Data</th>
                <th className="text-left font-medium px-4 py-2.5">Responsável</th>
                <th className="text-left font-medium px-4 py-2.5">Status</th>
                <th className="text-right font-medium px-4 py-2.5">Inicial</th>
                <th className="text-right font-medium px-4 py-2.5">Esperado</th>
                <th className="text-right font-medium px-4 py-2.5">Entregue</th>
                <th className="text-right font-medium px-4 py-2.5">Diferença</th>
                <th className="text-right font-medium px-4 py-2.5">Seleção</th>
                {isAdmin && <th className="text-right font-medium px-4 py-2.5">Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.turnos.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 10 : 9} className="text-center py-8 text-slate-500 dark:text-slate-400">
                    Nenhum turno registrado até o momento. Use o formulário acima para abrir o primeiro turno.
                  </td>
                </tr>
              ) : (
                state.turnos.map((t) => {
                  const selected = turnoAtivo?.id === t.id;
                  const canSelect = t.status !== 'ENCERRADO';
                  const parts = state.turnos_participantes?.[String(t.id)] || [];
                  const partsNaoAdmin = parts.filter((pt) => {
                    const u = state.usuarios.find((x) => x.id === pt.usuario_id);
                    return u?.perfil !== 'ADMINISTRADOR';
                  });
                  const pendentesPart = partsNaoAdmin.filter((pt) => !pt.confirmado_em);
                  const comObjecao = parts.filter((pt) => Boolean(pt.objecao) && !pt.objecao_resolvida_em);
                  const isHighlighted = highlightedTurnoId === t.id;
                  return (
                    <tr
                      key={t.id}
                      id={`turno-row-${t.id}`}
                      onClick={() => canSelect && onSelectTurno(t.id)}
                      className={`transition-colors ${canSelect ? 'cursor-pointer' : ''} ${
                        isHighlighted
                          ? 'bg-amber-100 dark:bg-amber-900/40 ring-2 ring-inset ring-amber-500'
                          : selected
                            ? 'bg-[#EFEAFA] dark:bg-[#2A1E52]/65'
                            : canSelect
                              ? 'hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B]/40'
                              : 'opacity-90'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                        <span className="font-mono text-slate-400 mr-1.5">#{t.id}</span>
                        {getCfgName(t.configuracao_id).split(' (')[0]}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums whitespace-nowrap">
                        {formatDateBR(t.data_operacao)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{getUserName(t.usuario_id)}</div>
                        {parts.length > 0 && (
                          <div className="text-[10px] mt-0.5 space-y-0.5">
                            {t.status !== 'ENCERRADO' ? (
                              <span className="text-slate-500 dark:text-slate-400">
                                +{parts.map((pt) => getUserName(pt.usuario_id)).join(', ')}
                              </span>
                            ) : comObjecao.length > 0 ? (
                              <span className="text-red-700 dark:text-red-400 font-semibold">
                                Objeção: {comObjecao.map((pt) => getUserName(pt.usuario_id)).join(', ')}
                              </span>
                            ) : pendentesPart.length > 0 ? (
                              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                Falta confirmar: {pendentesPart.map((pt) => getUserName(pt.usuario_id)).join(', ')}
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Equipe confirmou ({parts.length}/{parts.length})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            t.status === 'ENCERRADO'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {labelStatusTurno(t.status)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatBRL(t.valor_inicial)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {t.saldo_esperado !== null ? formatBRL(t.saldo_esperado) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {t.valor_entregue !== null ? formatBRL(t.valor_entregue) : '—'}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-medium ${
                          t.diferenca === null || t.diferenca === 0
                            ? 'text-slate-500'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {t.diferenca !== null ? formatBRL(t.diferenca) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {selected ? (
                          <span className="font-semibold text-[#362569] dark:text-[#E4FE43]">
                            Ativo
                          </span>
                        ) : canSelect ? (
                          <span className="text-[#4E3596] dark:text-slate-300 underline">
                            Selecionar
                          </span>
                        ) : (
                          <span className="text-slate-400">Encerrado</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td
                          className="px-4 py-2.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTurnoError(null);
                              setDeleteTargetTurno(t);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                            title="Excluir turno (Admin)"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Excluir</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Admin Delete Shift Modal */}
      {isAdmin && deleteTargetTurno && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-red-700 dark:text-red-400">
              Excluir turno #{deleteTargetTurno.id} ({labelStatusTurno(deleteTargetTurno.status)})
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta ação é exclusiva do Administrador e remove permanentemente o turno de{' '}
              <strong>{formatDateBR(deleteTargetTurno.data_operacao)}</strong> ({getCfgName(deleteTargetTurno.configuracao_id)}),
              junto com todos os registros vinculados (caixa, checklist, ocorrências, anexos, pendências e passagem de serviço).
            </p>
            {deleteTurnoError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteTurnoError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingTurno}
                onClick={() => {
                  setDeleteTargetTurno(null);
                  setDeleteTurnoError(null);
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingTurno}
                onClick={() => void handleAdminExcluirTurno()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingTurno ? 'Excluindo...' : 'Confirmar exclusão'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmCloseModal && turnoAtivo && resumoAtivo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Confirmar encerramento do turno #{turnoAtivo.id}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta ação bloqueia o turno contra novas alterações e cria a passagem para o próximo funcionário confirmar.
              Saldo esperado: <strong className="font-mono">{formatBRL(resumoAtivo.saldo_esperado)}</strong> ·
              Valor entregue: <strong className="font-mono">{formatBRL(valorEntregueCentavos ?? 0)}</strong>
              {diferencaPrevista !== 0 && (
                <>
                  {' '}
                  · Diferença:{' '}
                  <strong className="font-mono text-red-700 dark:text-red-400">
                    {formatBRL(diferencaPrevista ?? 0)}
                  </strong>
                </>
              )}
              . Aberto em {formatDateTimeBR(turnoAtivo.aberto_em)}.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCloseModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingClose}
                onClick={() => void handleEncerrarTurno()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{submittingClose ? 'Encerrando...' : 'Confirmar encerramento'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
