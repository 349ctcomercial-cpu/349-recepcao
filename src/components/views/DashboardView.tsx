import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Monitor,
  Wallet,
} from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  calcularResumoFinanceiro,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTimeBR,
  labelStatusPassagem,
  labelStatusTurno,
} from '../../lib/format';
import type {
  AppStatePayload,
  FocusTarget,
  Turno,
  UsuarioPublico,
  ViewRoute,
} from '../../types/domain';

interface DashboardViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onNavigate: (route: ViewRoute) => void;
  onOpenFocus?: (target: Omit<FocusTarget, 'nonce'>) => void;
}

export function DashboardView({
  state,
  usuario,
  turnoAtivo,
  onNavigate,
  onOpenFocus,
}: DashboardViewProps) {
  const userMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of state.usuarios) map.set(u.id, u.funcionario_nome);
    return map;
  }, [state.usuarios]);

  const userName = (id: number | null | undefined) => {
    if (!id) return '—';
    return userMap.get(id) || `#${id}`;
  };
  const cfgName = (id: number) => {
    const c = state.configuracoes_turnos.find((x) => x.id === id);
    return c ? `${c.nome} (${c.entrada}–${c.saida})` : `Turno #${id}`;
  };

  const resumoAtivo = useMemo(() => {
    if (!turnoAtivo) return null;
    const movs = state.movimentacoes_financeiras.filter((m) => m.turno_id === turnoAtivo.id);
    return calcularResumoFinanceiro(turnoAtivo.valor_inicial, movs);
  }, [state.movimentacoes_financeiras, turnoAtivo]);

  const ocorrenciasAbertas = useMemo(
    () => state.ocorrencias.filter((o) => o.situacao !== 'RESOLVIDA'),
    [state.ocorrencias]
  );

  const pendenciasAbertas = useMemo(
    () => state.pendencias.filter((p) => !p.resolvida_em),
    [state.pendencias]
  );

  const novidadesChecklist = useMemo(() => {
    if (!turnoAtivo) {
      return state.registros_checklist.filter((r) => r.status === 'COM_NOVIDADE').slice(0, 5);
    }
    return state.registros_checklist.filter(
      (r) => r.turno_id === turnoAtivo.id && r.status === 'COM_NOVIDADE'
    );
  }, [state.registros_checklist, turnoAtivo]);

  const ultimaPassagem = state.passagens_servico[0] || null;

  const chartCategorias = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of state.ocorrencias) {
      map.set(o.categoria, (map.get(o.categoria) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([categoria, quantidade]) => ({ categoria, quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade)
      .slice(0, 6);
  }, [state.ocorrencias]);

  const chartDivergencias = useMemo(() => {
    return [...state.turnos]
      .filter((t) => t.status === 'ENCERRADO')
      .slice(0, 8)
      .reverse()
      .map((t) => ({
        turno: formatDateBR(t.data_operacao).slice(0, 5) + ` #${t.id}`,
        diferenca: Number(((t.diferenca ?? 0) / 100).toFixed(2)),
      }));
  }, [state.turnos]);

  // Recurring checklist issues across consecutive shifts
  const itensRecorrentes = useMemo(() => {
    const counts = new Map<number, number>();
    const recentTurnos = state.turnos.slice(0, 5).map((t) => t.id);
    for (const tId of recentTurnos) {
      const flagged = new Set(
        state.registros_checklist
          .filter((r) => r.turno_id === tId && r.status === 'COM_NOVIDADE')
          .map((r) => r.item_id)
      );
      for (const itemId of flagged) {
        counts.set(itemId, (counts.get(itemId) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count >= 2)
      .map(([itemId, count]) => ({
        nome: state.itens_checklist.find((i) => i.id === itemId)?.nome || `Item #${itemId}`,
        count,
      }));
  }, [state.turnos, state.registros_checklist, state.itens_checklist]);

  const turnosAbertos = useMemo(
    () => state.turnos.filter((t) => t.status !== 'ENCERRADO'),
    [state.turnos]
  );

  const passagensAguardandoParaMim = useMemo(() => {
    if (usuario.perfil === 'ADMINISTRADOR') return [];
    return state.passagens_servico.filter((p) => {
      if (p.status !== 'AGUARDANDO') return false;
      const turno = state.turnos.find((t) => t.id === p.turno_id);
      const parts = state.turnos_participantes?.[String(p.turno_id)] || [];
      const isEquipeSaida =
        p.entregue_por === usuario.id ||
        turno?.usuario_id === usuario.id ||
        parts.some((pt) => pt.usuario_id === usuario.id);
      return !isEquipeSaida;
    });
  }, [state.passagens_servico, state.turnos, state.turnos_participantes, usuario.id, usuario.perfil]);

  const meusTurnosSemConfirmar = useMemo(() => {
    if (usuario.perfil === 'ADMINISTRADOR') return [];
    return state.turnos.filter((t) => {
      if (t.status !== 'ENCERRADO') return false;
      const parts = state.turnos_participantes?.[String(t.id)] || [];
      return parts.some((pt) => pt.usuario_id === usuario.id && !pt.confirmado_em);
    });
  }, [state.turnos, state.turnos_participantes, usuario.id, usuario.perfil]);

  const checklistAtivoPendente = useMemo(() => {
    if (!turnoAtivo || state.personalizacoes?.aviso_checklist_antes_fechar === false) return 0;
    const ativos = state.itens_checklist.filter((i) => i.ativo);
    const conferidos = new Set(
      state.registros_checklist
        .filter((r) => r.turno_id === turnoAtivo.id)
        .map((r) => r.item_id)
    );
    return ativos.filter((i) => !conferidos.has(i.id)).length;
  }, [
    turnoAtivo,
    state.itens_checklist,
    state.registros_checklist,
    state.personalizacoes?.aviso_checklist_antes_fechar,
  ]);

  const temPrioridades =
    turnosAbertos.length > 0 ||
    passagensAguardandoParaMim.length > 0 ||
    meusTurnosSemConfirmar.length > 0;

  return (
    <div className="space-y-6 view-enter">
      {state.personalizacoes?.mensagem_boas_vindas && (
        <div className="bg-[#EFEAFA] dark:bg-[#241A47] border border-[#CFC7EB] dark:border-[#413075] rounded-2xl px-4 py-3 text-xs text-[#2A1C54] dark:text-[#E4FE43] font-medium">
          {state.personalizacoes.mensagem_boas_vindas}
        </div>
      )}
      {temPrioridades && (
        <section className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/80 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Prioridades que precisam da sua atenção agora</span>
          </div>

          <div className="space-y-2.5">
            {passagensAguardandoParaMim.map((p) => (
              <div
                key={`prio-pass-${p.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-[#1B1336] border border-amber-300 dark:border-amber-800/80 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    Confirmar recebimento da Passagem do Turno #{p.turno_id}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Entregou (saída): <strong>{userName(p.entregue_por)}</strong> · Aguardando confirmação do próximo turno.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenFocus
                      ? onOpenFocus({ route: 'passagem', tipo: 'passagem', id: p.turno_id })
                      : onNavigate('passagem')
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl btn-brand font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Analisar e confirmar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            {meusTurnosSemConfirmar.map((t) => (
              <div
                key={`prio-part-${t.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-[#1B1336] border border-amber-300 dark:border-amber-800/80 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    Confirmar sua participação no Turno #{t.id} ({formatDateBR(t.data_operacao)})
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Você trabalhou neste turno já encerrado e ainda não confirmou o fechamento.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const temPass = state.passagens_servico.some((x) => x.turno_id === t.id);
                    if (onOpenFocus) {
                      onOpenFocus({
                        route: temPass ? 'passagem' : 'turno',
                        tipo: temPass ? 'passagem' : 'turno',
                        id: t.id,
                      });
                    } else {
                      onNavigate(temPass ? 'passagem' : 'turno');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Confirmar participação</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            {turnosAbertos.map((t) => (
              <div
                key={`prio-open-${t.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-white dark:bg-[#1B1336] border border-amber-300 dark:border-amber-800/80 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    Turno #{t.id} ainda está aberto ({formatDateBR(t.data_operacao)})
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    {cfgName(t.configuracao_id)} · Aberto por {userName(t.usuario_id)} às {formatTimeBR(t.aberto_em)}.
                    {checklistAtivoPendente > 0 && turnoAtivo?.id === t.id && (
                      <span className="ml-1 text-amber-700 dark:text-amber-400 font-semibold">
                        ({checklistAtivoPendente} item(ns) do checklist sem conferir)
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {checklistAtivoPendente > 0 && turnoAtivo?.id === t.id && (
                    <button
                      type="button"
                      onClick={() => onNavigate('checklist')}
                      className="px-3 py-2 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Ver checklist
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenFocus
                        ? onOpenFocus({ route: 'turno', tipo: 'turno', id: t.id })
                        : onNavigate('turno')
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <span>Fechar turno agora</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white mr-1.5">Resumo do dia:</span>
          acompanhe aqui o turno aberto, o saldo em gaveta, pendências e passagens de serviço da 349 CT Academia.
        </div>
        <div className="flex flex-wrap gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('financeiro')}
            className="px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
          >
            Lançar caixa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ocorrencias')}
            className="px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] font-medium cursor-pointer"
          >
            Nova ocorrência
          </button>
          <button
            type="button"
            onClick={() => onNavigate('passagem')}
            className="px-3.5 py-1.5 rounded-xl btn-brand font-semibold cursor-pointer whitespace-nowrap"
          >
            Passagens
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Turno atual</span>
            <Clock className="w-4 h-4" />
          </div>
          {turnoAtivo ? (
            <div className="mt-3">
              <div className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                {cfgName(turnoAtivo.configuracao_id).split(' (')[0]}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {userName(turnoAtivo.usuario_id)} · Aberto às {formatTimeBR(turnoAtivo.aberto_em)} ·{' '}
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  {labelStatusTurno(turnoAtivo.status)}
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <div className="text-lg font-semibold text-slate-900 dark:text-white">
                Nenhum turno aberto
              </div>
              <button
                type="button"
                onClick={() => onNavigate('turno')}
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
              >
                <span>Abrir turno agora</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Saldo financeiro do turno</span>
            <Wallet className="w-4 h-4" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
              {resumoAtivo ? formatBRL(resumoAtivo.saldo_esperado) : 'R$ 0,00'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {resumoAtivo
                ? `Inicial ${formatBRL(resumoAtivo.valor_inicial)} · Retiradas ${formatBRL(resumoAtivo.retiradas)}`
                : 'Aguardando abertura de caixa'}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ocorrências em aberto</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
              {ocorrenciasAbertas.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {state.ocorrencias.length} total · {pendenciasAbertas.length} pendências transmitidas
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Checklist com novidade</span>
            <ClipboardList className="w-4 h-4" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
              {novidadesChecklist.length}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {itensRecorrentes.length > 0
                ? `${itensRecorrentes.length} item(ns) recorrente(s) nos últimos turnos`
                : 'Nenhum problema recorrente detectado'}
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Ocorrências por categoria
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribuição consolidada de registros no livro
            </p>
          </div>
          {chartCategorias.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-lg">
              <span>Nenhuma ocorrência registrada até o momento.</span>
              <button
                type="button"
                onClick={() => onNavigate('ocorrencias')}
                className="mt-2 font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
              >
                Registrar ocorrência
              </button>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartCategorias} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="categoria" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1B1336',
                      border: '1px solid #372866',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="quantidade"
                    name="Ocorrências"
                    fill="#5B3DB8"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Divergências financeiras (R$)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Diferença entre valor entregue e saldo esperado nos últimos turnos encerrados
            </p>
          </div>
          {chartDivergencias.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-lg">
              <span>Nenhum turno encerrado ainda para comparar divergências.</span>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartDivergencias} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="turno" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    formatter={(value: unknown) => [`R$ ${Number(value || 0).toFixed(2).replace('.', ',')}`, 'Diferença']}
                    contentStyle={{
                      backgroundColor: '#1B1336',
                      border: '1px solid #372866',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="diferenca"
                    fill="#362569"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Operational Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Latest Handover */}
        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Última passagem de serviço
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('passagem')}
              className="text-xs font-medium text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
            >
              Ver todas
            </button>
          </div>
          {ultimaPassagem ? (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Turno</span>
                <span className="font-mono font-medium">#{ultimaPassagem.turno_id}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span
                  className={`font-medium ${
                    ultimaPassagem.status === 'RECEBIDA'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : ultimaPassagem.status === 'AGUARDANDO'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {labelStatusPassagem(ultimaPassagem.status)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Entregou (saída)</span>
                <span className="font-medium">{userName(ultimaPassagem.entregue_por)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Recebeu (próximo turno)</span>
                <span className="font-medium">{userName(ultimaPassagem.recebido_por)}</span>
              </div>
              <div className="pt-2 border-t border-[#EEEBF6] dark:border-[#281E4A] text-slate-500 dark:text-slate-400">
                {formatDateTimeBR(ultimaPassagem.recebida_em || ultimaPassagem.criada_em)}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              As passagens aparecem automaticamente quando um turno é encerrado.
            </p>
          )}
        </div>

        {/* Pending Attention Items */}
        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pendências e recorrências
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('checklist')}
              className="text-xs font-medium text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
            >
              Checklist
            </button>
          </div>
          {pendenciasAbertas.length === 0 && itensRecorrentes.length === 0 ? (
            <div className="py-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Sem pendências abertas ou itens recorrentes no momento.</span>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {itensRecorrentes.map((item) => (
                <div
                  key={`rec-${item.nome}`}
                  className="pb-2 border-b border-[#EEEBF6] dark:border-[#281E4A] last:border-0"
                >
                  <div className="font-medium text-amber-700 dark:text-amber-400">
                    Recorrência: {item.nome}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Com novidade em {item.count} dos últimos turnos
                  </div>
                </div>
              ))}
              {pendenciasAbertas.slice(0, 4).map((p) => (
                <div
                  key={p.id}
                  className="pb-2 border-b border-[#EEEBF6] dark:border-[#281E4A] last:border-0"
                >
                  <div className="text-slate-800 dark:text-slate-200">{p.descricao}</div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Turno #{p.turno_id} · {formatDateTimeBR(p.criado_em)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Connected Terminals */}
        <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Terminais conectados
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {state.terminais_conectados.length}
            </span>
          </div>
          {state.terminais_conectados.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Nenhum terminal em sincronização ativa.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {state.terminais_conectados.map((term, idx) => (
                <div
                  key={`${term.terminal}-${term.usuario_login}-${idx}`}
                  className="flex items-center justify-between gap-2 pb-2 border-b border-[#EEEBF6] dark:border-[#281E4A] last:border-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-mono font-medium text-slate-900 dark:text-white truncate">
                        {term.terminal}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        {term.usuario_nome}
                      </div>
                    </div>
                  </div>
                  <span className="text-slate-400 font-mono shrink-0">
                    {formatTimeBR(term.conectado_em)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
