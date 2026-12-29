import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  labelStatusItem,
  labelStatusTurno,
  labelTipoMov,
} from '../../lib/format';
import type { AppStatePayload } from '../../types/domain';

interface HistoricoViewProps {
  state: AppStatePayload;
}

export function HistoricoView({ state }: HistoricoViewProps) {
  const [busca, setBusca] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [funcId, setFuncId] = useState('');
  const [soDivergentes, setSoDivergentes] = useState(false);
  const [selectedTurnoId, setSelectedTurnoId] = useState<number | null>(
    state.turnos[0]?.id ?? null
  );

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };
  const getCfgName = (id: number) =>
    state.configuracoes_turnos.find((c) => c.id === id)?.nome || `#${id}`;

  const turnosFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return state.turnos.filter((t) => {
      if (dataInicio && t.data_operacao < dataInicio) return false;
      if (dataFim && t.data_operacao > dataFim) return false;
      if (funcId && String(t.usuario_id) !== funcId) return false;
      if (soDivergentes && (!t.diferenca || t.diferenca === 0)) return false;
      if (q) {
        const resp = getUserName(t.usuario_id).toLowerCase();
        const cfg = getCfgName(t.configuracao_id).toLowerCase();
        const obs = (t.observacoes || '').toLowerCase();
        const matchOc = state.ocorrencias.some(
          (o) =>
            o.turno_id === t.id &&
            (o.titulo.toLowerCase().includes(q) || o.descricao.toLowerCase().includes(q))
        );
        if (!resp.includes(q) && !cfg.includes(q) && !obs.includes(q) && !String(t.id).includes(q) && !matchOc) {
          return false;
        }
      }
      return true;
    });
  }, [state, busca, dataInicio, dataFim, funcId, soDivergentes]);

  const timeline = useMemo(() => {
    if (!selectedTurnoId) return [];
    const turno = state.turnos.find((t) => t.id === selectedTurnoId);
    if (!turno) return [];

    const events: Array<{ time: string; tipo: string; texto: string }> = [
      {
        time: turno.aberto_em,
        tipo: 'Turno aberto',
        texto: `Aberto por ${getUserName(turno.usuario_id)} com caixa inicial de ${formatBRL(turno.valor_inicial)} no terminal ${turno.terminal}.`,
      },
    ];

    for (const c of state.registros_checklist.filter((r) => r.turno_id === selectedTurnoId)) {
      const nome = state.itens_checklist.find((i) => i.id === c.item_id)?.nome || `#${c.item_id}`;
      events.push({
        time: c.criado_em,
        tipo: `Checklist (${c.momento === 'ABERTURA' ? 'Abertura' : 'Encerramento'})`,
        texto: `${nome}: ${labelStatusItem(c.status)}${c.descricao ? ` — ${c.descricao}` : ''}`,
      });
    }

    for (const m of state.movimentacoes_financeiras.filter((x) => x.turno_id === selectedTurnoId)) {
      events.push({
        time: m.criado_em,
        tipo: labelTipoMov(m.tipo),
        texto: `${formatBRL(m.valor)} — ${m.descricao} (${getUserName(m.usuario_id)} · ${m.terminal})`,
      });
    }

    for (const o of state.ocorrencias.filter((x) => x.turno_id === selectedTurnoId)) {
      events.push({
        time: o.criado_em,
        tipo: 'Ocorrência',
        texto: `${o.titulo} (${o.categoria}) — ${o.descricao}`,
      });
    }

    if (turno.encerrado_em) {
      events.push({
        time: turno.encerrado_em,
        tipo: 'Turno encerrado',
        texto: `Esperado: ${formatBRL(turno.saldo_esperado ?? 0)} · Entregue: ${formatBRL(turno.valor_entregue ?? 0)} · Diferença: ${formatBRL(turno.diferenca ?? 0)}.`,
      });
    }

    return events.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
  }, [state, selectedTurnoId]);

  return (
    <div className="space-y-6">
      {/* Filters */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Consultar turnos anteriores
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Filtre por período, colaborador ou palavra-chave e clique em um turno para ver tudo que aconteceu nele em ordem de horário.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por turno, funcionário ou ocorrência..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>
          <input
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <input
            type="date"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <select
            value={funcId}
            onChange={(e) => setFuncId(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          >
            <option value="">Todos os funcionários</option>
            {state.usuarios.map((u) => (
              <option key={u.id} value={u.id}>
                {u.funcionario_nome}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={soDivergentes}
              onChange={(e) => setSoDivergentes(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Mostrar apenas turnos com divergência financeira</span>
          </label>
          <span className="text-xs font-mono text-slate-500">
            {turnosFiltrados.length} resultado(s)
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Results List */}
        <div className="lg:col-span-5 bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E1F0] dark:border-[#2F2357] text-xs font-semibold">
            Turnos encontrados
          </div>
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] max-h-[540px] overflow-y-auto">
            {turnosFiltrados.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum turno corresponde aos filtros aplicados.
              </div>
            ) : (
              turnosFiltrados.map((t) => {
                const active = selectedTurnoId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTurnoId(t.id)}
                    className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EFEAFA] dark:bg-[#2A1E52]/65'
                        : 'hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        #{t.id} · {getCfgName(t.configuracao_id)}
                      </span>
                      <span className="font-mono text-slate-500">
                        {formatDateBR(t.data_operacao)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {getUserName(t.usuario_id)} · {labelStatusTurno(t.status)}
                      </span>
                      <span
                        className={`font-mono ${
                          t.diferenca && t.diferenca !== 0
                            ? 'text-red-700 dark:text-red-400 font-semibold'
                            : ''
                        }`}
                      >
                        {t.diferenca !== null ? formatBRL(t.diferenca) : 'Aberto'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Chronological Timeline */}
        <div className="lg:col-span-7 bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            {selectedTurnoId
              ? `Linha do tempo cronológica — Turno #${selectedTurnoId}`
              : 'Selecione um turno'}
          </h3>
          {timeline.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Selecione um turno à esquerda para inspecionar todos os registros cronológicos.
            </div>
          ) : (
            <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] max-h-[500px] overflow-y-auto">
              {timeline.map((ev, idx) => (
                <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 text-xs">
                  <span className="font-mono text-slate-400 shrink-0 w-32">
                    {formatDateTimeBR(ev.time)}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">{ev.tipo}</div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      {ev.texto}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
