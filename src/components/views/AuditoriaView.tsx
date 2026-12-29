import { useMemo, useState } from 'react';
import { formatDateTimeBR } from '../../lib/format';
import type { AppStatePayload } from '../../types/domain';

interface AuditoriaViewProps {
  state: AppStatePayload;
}

export function AuditoriaView({ state }: AuditoriaViewProps) {
  const [tabelaFiltro, setTabelaFiltro] = useState('TODAS');

  const tabelas = useMemo(() => {
    const s = new Set(state.auditoria.map((a) => a.tabela));
    return ['TODAS', ...Array.from(s)];
  }, [state.auditoria]);

  const rows = useMemo(() => {
    return state.auditoria.filter((a) =>
      tabelaFiltro === 'TODAS' ? true : a.tabela === tabelaFiltro
    );
  }, [state.auditoria, tabelaFiltro]);

  return (
    <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Trilha de auditoria imutável
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Últimos {rows.length} eventos registrados pelo servidor (sem permissão de exclusão ou
            edição).
          </p>
        </div>
        <select
          value={tabelaFiltro}
          onChange={(e) => setTabelaFiltro(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
        >
          {tabelas.map((t) => (
            <option key={t} value={t}>
              {t === 'TODAS' ? 'Todas as tabelas' : t}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-[#F7F5FC] dark:bg-[#140E2A]/80 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">Data/Hora</th>
              <th className="text-left font-medium px-4 py-2.5">Tabela</th>
              <th className="text-left font-medium px-4 py-2.5">Operação</th>
              <th className="text-left font-medium px-4 py-2.5">Usuário</th>
              <th className="text-left font-medium px-4 py-2.5">Terminal</th>
              <th className="text-left font-medium px-4 py-2.5">Detalhes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-slate-500">
                  Nenhum evento registrado.
                </td>
              </tr>
            ) : (
              rows.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                    {formatDateTimeBR(a.criado_em)}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-medium">{a.tabela}</td>
                  <td className="px-4 py-2.5 font-mono">{a.operacao}</td>
                  <td className="px-4 py-2.5">{a.usuario_login || 'sistema'}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{a.terminal || '—'}</td>
                  <td className="px-4 py-2.5 max-w-md truncate font-mono text-[11px] text-slate-500">
                    {a.novo ? JSON.stringify(a.novo) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
