import {
  CheckCircle2,
  PackageSearch,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateBR, formatDateTimeBR, todayISO } from '../../lib/format';
import type {
  AppStatePayload,
  ItemAchadoPerdido,
  Turno,
  UsuarioPublico,
} from '../../types/domain';
import { AuthImage } from '../AuthImage';

interface AchadosPerdidosViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function AchadosPerdidosView({
  state,
  usuario,
  turnoAtivo,
  onRefresh,
  onNotify,
}: AchadosPerdidosViewProps) {
  const isAdmin = usuario.perfil === 'ADMINISTRADOR';

  // Form
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [localEncontrado, setLocalEncontrado] = useState('');
  const [provavelDono, setProvavelDono] = useState('');
  const [dataPerdido, setDataPerdido] = useState(todayISO());
  const [turnoId, setTurnoId] = useState<string>(turnoAtivo ? String(turnoAtivo.id) : '');
  const [fotoData, setFotoData] = useState<{
    mime: 'image/png' | 'image/jpeg' | 'image/webp';
    base64: string;
    preview: string;
    nome: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  // Filters
  const [busca, setBusca] = useState('');
  const [filtroData, setFiltroData] = useState('');
  const [filtroTurno, setFiltroTurno] = useState('');
  const [soComFoto, setSoComFoto] = useState(false);

  // Actions
  const [devolvendoId, setDevolvendoId] = useState<number | null>(null);
  const [entreguePara, setEntreguePara] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  function handleSelectFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('Envie uma foto nos formatos PNG, JPG ou WebP.', 'err');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify('A foto deve ter no máximo 5 MB.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setFotoData({
        mime: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
        base64: result,
        preview: result,
        nome: file.name,
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleCadastrar(e: React.FormEvent) {
    e.preventDefault();
    if (titulo.trim().length < 2) return;
    setSaving(true);
    try {
      await apiRequest<ItemAchadoPerdido>('/api/achados-perdidos', {
        method: 'POST',
        body: {
          titulo: titulo.trim(),
          descricao: descricao.trim(),
          local_encontrado: localEncontrado.trim(),
          provavel_dono: provavelDono.trim(),
          data_perdido: dataPerdido,
          turno_id: turnoId ? Number(turnoId) : turnoAtivo?.id ?? null,
          foto: fotoData ? { mime: fotoData.mime, base64: fotoData.base64 } : null,
        },
      });
      setTitulo('');
      setDescricao('');
      setLocalEncontrado('');
      setProvavelDono('');
      setFotoData(null);
      await onRefresh();
      onNotify('Objeto registrado em achados e perdidos.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar objeto.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function handleMarcarAchado(id: number) {
    setBusyId(id);
    try {
      await apiRequest(`/api/achados-perdidos/${id}/devolver`, {
        method: 'POST',
        body: { entregue_para: entreguePara.trim() },
      });
      setDevolvendoId(null);
      setEntreguePara('');
      await onRefresh();
      onNotify('Objeto marcado como achado/devolvido e mantido na passagem do turno.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar objeto.', 'err');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExcluir(id: number) {
    setBusyId(id);
    try {
      await apiRequest(`/api/admin/achados-perdidos/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await onRefresh();
      onNotify('Objeto excluído permanentemente.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir objeto.', 'err');
    } finally {
      setBusyId(null);
    }
  }

  // Only show items still marked as PERDIDO in the active list
  const perdidosAtivos = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (state.achados_perdidos || []).filter((item) => {
      if (item.status !== 'PERDIDO') return false;
      if (filtroData && item.data_perdido !== filtroData) return false;
      if (filtroTurno && String(item.turno_id || '') !== filtroTurno) return false;
      if (soComFoto && !item.foto_caminho) return false;
      if (!q) return true;
      const haystack = [
        item.titulo,
        item.descricao,
        item.local_encontrado,
        item.provavel_dono,
        item.data_perdido,
        formatDateBR(item.data_perdido),
        item.turno_id ? `turno ${item.turno_id} #${item.turno_id}` : '',
        getUserName(item.registrado_por),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [state.achados_perdidos, busca, filtroData, filtroTurno, soComFoto, state.usuarios]);

  const totalPerdidos = useMemo(
    () => (state.achados_perdidos || []).filter((i) => i.status === 'PERDIDO').length,
    [state.achados_perdidos]
  );

  const turnosComObjetos = useMemo(() => {
    const ids = Array.from(
      new Set(
        (state.achados_perdidos || [])
          .filter((i) => i.status === 'PERDIDO' && i.turno_id)
          .map((i) => i.turno_id as number)
      )
    ).sort((a, b) => b - a);
    return ids;
  }, [state.achados_perdidos]);

  return (
    <div className="space-y-6">
      {/* Simple compact registration card */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <PackageSearch className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
              <span>Registrar objeto perdido</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Quando o objeto for encontrado/devolvido, ele sai desta lista e fica registrado apenas na passagem do turno em que foi lançado.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
            {totalPerdidos} ativo(s)
          </span>
        </div>

        <form onSubmit={handleCadastrar} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              minLength={2}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Nome / título do objeto *"
              className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
            <input
              type="date"
              required
              value={dataPerdido}
              onChange={(e) => setDataPerdido(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
            <select
              value={turnoId}
              onChange={(e) => setTurnoId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            >
              <option value="">
                {turnoAtivo ? `Turno ativo (#${turnoAtivo.id})` : 'Sem turno vinculado'}
              </option>
              {state.turnos.slice(0, 30).map((t) => (
                <option key={t.id} value={t.id}>
                  Turno #{t.id} · {formatDateBR(t.data_operacao)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={localEncontrado}
              onChange={(e) => setLocalEncontrado(e.target.value)}
              placeholder="Local (ex.: vestiário masculino, recepção, sala 2)"
              className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
            <input
              type="text"
              value={provavelDono}
              onChange={(e) => setProvavelDono(e.target.value)}
              placeholder="Provável dono (opcional)"
              className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>

          <textarea
            rows={2}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Descrição (cor, marca, tamanho, detalhes...)"
            className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{fotoData ? 'Trocar foto' : 'Anexar foto (opcional)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleSelectFoto}
                  className="hidden"
                />
              </label>
              {fotoData && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <img
                    src={fotoData.preview}
                    alt="Prévia"
                    className="w-9 h-9 rounded-md object-cover border border-[#DFDCEB] dark:border-[#372866]"
                  />
                  <span className="max-w-[140px] truncate">{fotoData.nome}</span>
                  <button
                    type="button"
                    onClick={() => setFotoData(null)}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                    aria-label="Remover foto"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Salvando...' : 'Adicionar objeto'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Search & List */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar por nome, descrição, local, dono, turno..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>
          <input
            type="date"
            value={filtroData}
            onChange={(e) => setFiltroData(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            title="Filtrar por data"
          />
          <select
            value={filtroTurno}
            onChange={(e) => setFiltroTurno(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          >
            <option value="">Todos os turnos</option>
            {turnosComObjetos.map((id) => (
              <option key={id} value={String(id)}>
                Turno #{id}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-[#F7F5FC] dark:bg-[#140E2A] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={soComFoto}
              onChange={(e) => setSoComFoto(e.target.checked)}
              className="accent-[#362569]"
            />
            <span>Apenas com foto</span>
          </label>
        </div>

        {(busca || filtroData || filtroTurno || soComFoto) && (
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{perdidosAtivos.length} objeto(s) encontrado(s) no filtro.</span>
            <button
              type="button"
              onClick={() => {
                setBusca('');
                setFiltroData('');
                setFiltroTurno('');
                setSoComFoto(false);
              }}
              className="font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        )}

        {perdidosAtivos.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-lg">
            Nenhum objeto perdido pendente no momento.
          </div>
        ) : (
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {perdidosAtivos.map((item) => (
              <div key={item.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start gap-3">
                {item.foto_caminho && (
                  <AuthImage
                    filename={item.foto_caminho}
                    alt={item.titulo}
                    className="w-16 h-16"
                  />
                )}
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">
                      {item.titulo}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {formatDateBR(item.data_perdido)}
                      {item.turno_id ? ` · Turno #${item.turno_id}` : ''}
                    </span>
                  </div>
                  {item.descricao && (
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.descricao}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.local_encontrado && (
                      <span>
                        Local: <strong className="text-slate-700 dark:text-slate-200">{item.local_encontrado}</strong>
                      </span>
                    )}
                    {item.provavel_dono && (
                      <span>
                        Provável dono:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">{item.provavel_dono}</strong>
                      </span>
                    )}
                    <span>
                      Por {getUserName(item.registrado_por)} em {formatDateTimeBR(item.registrado_em)}
                    </span>
                  </div>

                  {devolvendoId === item.id && (
                    <div className="mt-2 p-2.5 rounded-lg bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={entreguePara}
                        onChange={(e) => setEntreguePara(e.target.value)}
                        placeholder="Entregue para / observação (opcional)"
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleMarcarAchado(item.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {busyId === item.id ? 'Salvando...' : 'Confirmar achado'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDevolvendoId(null);
                            setEntreguePara('');
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-md border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {devolvendoId !== item.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setDevolvendoId(item.id);
                        setEntreguePara('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Marcar como achado</span>
                    </button>
                  )}
                  {isAdmin &&
                    (confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleExcluir(item.id)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-[11px] rounded-lg border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
