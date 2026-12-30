import {
  Camera,
  CheckCircle2,
  PackageSearch,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useDeferredValue, useMemo, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { formatDateBR, formatDateTimeBR, todayISO } from '../../lib/format';
import { compressImageFile, hasPerm } from '../../lib/permissions';
import type {
  AppStatePayload,
  ItemAchadoPerdido,
  Turno,
  UsuarioPublico,
} from '../../types/domain';
import { AuthImage } from '../AuthImage';
import { WebcamCaptureModal } from '../WebcamCaptureModal';

interface AchadosPerdidosViewProps {
  state: AppStatePayload;
  usuario: UsuarioPublico;
  turnoAtivo: Turno | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

interface FotoLocal {
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
  preview: string;
  nome: string;
  bytes?: number;
}

export function AchadosPerdidosView({
  state,
  usuario,
  turnoAtivo,
  onRefresh,
  onNotify,
}: AchadosPerdidosViewProps) {
  const isAdmin = usuario.perfil === 'ADMINISTRADOR';
  const canRegistrar = hasPerm(usuario, state.personalizacoes, 'registrar_achados');
  const canEditar = hasPerm(usuario, state.personalizacoes, 'editar_achados');
  const canDevolver = hasPerm(usuario, state.personalizacoes, 'devolver_achados');

  // Create Form
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [localEncontrado, setLocalEncontrado] = useState('');
  const [provavelDono, setProvavelDono] = useState('');
  const [dataPerdido, setDataPerdido] = useState(todayISO());
  const [turnoId, setTurnoId] = useState<string>(turnoAtivo ? String(turnoAtivo.id) : '');
  const [fotoData, setFotoData] = useState<FotoLocal | null>(null);
  const [processingFoto, setProcessingFoto] = useState(false);
  const [saving, setSaving] = useState(false);

  // Camera target: 'create' or 'edit'
  const [cameraTarget, setCameraTarget] = useState<'create' | 'edit' | null>(null);

  // Filters
  const [busca, setBusca] = useState('');
  const buscaDeferred = useDeferredValue(busca);
  const [filtroData, setFiltroData] = useState('');
  const [filtroTurno, setFiltroTurno] = useState('');
  const [soComFoto, setSoComFoto] = useState(false);

  // Inline mark-as-found
  const [devolvendoId, setDevolvendoId] = useState<number | null>(null);
  const [entreguePara, setEntreguePara] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Edit / Detail modal
  const [editItem, setEditItem] = useState<ItemAchadoPerdido | null>(null);
  const [editTitulo, setEditTitulo] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editLocal, setEditLocal] = useState('');
  const [editDono, setEditDono] = useState('');
  const [editData, setEditData] = useState(todayISO());
  const [editTurnoId, setEditTurnoId] = useState('');
  const [editNovaFoto, setEditNovaFoto] = useState<FotoLocal | null>(null);
  const [editRemoverFoto, setEditRemoverFoto] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const userMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const u of state.usuarios) map.set(u.id, u.funcionario_nome);
    return map;
  }, [state.usuarios]);

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return userMap.get(id) || `#${id}`;
  };

  async function processFile(
    e: React.ChangeEvent<HTMLInputElement>,
    onDone: (foto: FotoLocal) => void
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lowerName = (file.name || '').toLowerCase();
    const isAllowedType =
      file.type.startsWith('image/') ||
      (file.type === '' && /\.(png|jpe?g|webp|heic|heif)$/i.test(lowerName));
    if (!isAllowedType) {
      onNotify('Envie uma foto nos formatos PNG, JPG ou WebP.', 'err');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      onNotify('Escolha uma imagem com menos de 12 MB.', 'err');
      return;
    }
    setProcessingFoto(true);
    try {
      const compressed = await compressImageFile(file);
      onDone({
        mime: compressed.mime,
        base64: compressed.base64,
        preview: compressed.base64,
        nome: compressed.nome,
        bytes: compressed.bytes,
      });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Não foi possível processar esta foto.',
        'err'
      );
    } finally {
      setProcessingFoto(false);
    }
  }

  async function handleCadastrar(e: React.FormEvent) {
    e.preventDefault();
    if (titulo.trim().length < 2 || processingFoto) return;
    setSaving(true);
    try {
      const enviadoFoto = Boolean(fotoData);
      const created = await apiRequest<ItemAchadoPerdido>('/api/achados-perdidos', {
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
      if (enviadoFoto && !created.foto_caminho) {
        onNotify('Objeto salvo, mas a foto não foi vinculada. Tente anexar em Editar.', 'err');
      } else {
        onNotify('Objeto registrado em achados e perdidos.', 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao registrar objeto.', 'err');
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(item: ItemAchadoPerdido) {
    setEditItem(item);
    setEditTitulo(item.titulo);
    setEditDescricao(item.descricao || '');
    setEditLocal(item.local_encontrado || '');
    setEditDono(item.provavel_dono || '');
    setEditData(item.data_perdido);
    setEditTurnoId(item.turno_id ? String(item.turno_id) : '');
    setEditNovaFoto(null);
    setEditRemoverFoto(false);
  }

  async function handleSalvarEdicao(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem || editTitulo.trim().length < 2 || processingFoto) return;
    setSavingEdit(true);
    try {
      const enviadoFoto = Boolean(editNovaFoto);
      const updated = await apiRequest<ItemAchadoPerdido>(`/api/achados-perdidos/${editItem.id}`, {
        method: 'PATCH',
        body: {
          titulo: editTitulo.trim(),
          descricao: editDescricao.trim(),
          local_encontrado: editLocal.trim(),
          provavel_dono: editDono.trim(),
          data_perdido: editData,
          turno_id: editTurnoId ? Number(editTurnoId) : null,
          remover_foto: editRemoverFoto && !editNovaFoto,
          foto: editNovaFoto ? { mime: editNovaFoto.mime, base64: editNovaFoto.base64 } : undefined,
        },
      });
      setEditItem(null);
      setEditNovaFoto(null);
      setEditRemoverFoto(false);
      await onRefresh();
      if (enviadoFoto && !updated.foto_caminho) {
        onNotify('Dados salvos, mas a foto não foi vinculada. Tente novamente.', 'err');
      } else {
        onNotify('Informações do objeto atualizadas.', 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar alterações.', 'err');
    } finally {
      setSavingEdit(false);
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
      if (editItem?.id === id) setEditItem(null);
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
      if (editItem?.id === id) setEditItem(null);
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
    const q = buscaDeferred.trim().toLowerCase();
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
        userMap.get(item.registrado_por) || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [state.achados_perdidos, buscaDeferred, filtroData, filtroTurno, soComFoto, userMap]);

  const totalPerdidos = useMemo(
    () => (state.achados_perdidos || []).filter((i) => i.status === 'PERDIDO').length,
    [state.achados_perdidos]
  );

  const turnosComObjetos = useMemo(() => {
    return Array.from(
      new Set(
        (state.achados_perdidos || [])
          .filter((i) => i.status === 'PERDIDO' && i.turno_id)
          .map((i) => i.turno_id as number)
      )
    ).sort((a, b) => b - a);
  }, [state.achados_perdidos]);

  return (
    <div className="space-y-6 view-enter">
      {/* Compact registration card */}
      {canRegistrar && (
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <PackageSearch className="w-4 h-4 text-brand" />
                <span>Registrar objeto perdido</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Clique em qualquer objeto da lista para ver detalhes ou editar informações e fotos.
                Quando for achado, ele sai da lista e fica apenas na passagem do turno.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
              {totalPerdidos} pendente(s)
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
                className="sm:col-span-2 px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
              <input
                type="date"
                required
                value={dataPerdido}
                onChange={(e) => setDataPerdido(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
              <select
                value={turnoId}
                onChange={(e) => setTurnoId(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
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
                className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
              <input
                type="text"
                value={provavelDono}
                onChange={(e) => setProvavelDono(e.target.value)}
                placeholder="Provável dono (opcional)"
                className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>

            <textarea
              rows={2}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descrição (cor, marca, tamanho, detalhes...)"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{processingFoto ? 'Processando...' : fotoData ? 'Trocar arquivo' : 'Enviar foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void processFile(e, setFotoData)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setCameraTarget('create')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5 text-brand" />
                  <span>Usar câmera</span>
                </button>
                {fotoData && (
                  <div className="flex items-center gap-2 pl-1 text-xs text-slate-600 dark:text-slate-300">
                    <img
                      src={fotoData.preview}
                      alt="Prévia"
                      className="w-9 h-9 rounded-lg object-cover border border-[#DFDCEB] dark:border-[#372866]"
                    />
                    <span className="max-w-[150px] truncate">
                      {fotoData.nome}
                      {fotoData.bytes ? ` (${Math.max(1, Math.round(fotoData.bytes / 1024))} KB)` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFotoData(null)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="Remover foto"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={saving || processingFoto}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl btn-brand text-xs font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {processingFoto ? 'Processando foto...' : saving ? 'Salvando...' : 'Adicionar objeto'}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Active List */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar por nome, descrição, local, dono, turno..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>
          <input
            type="date"
            value={filtroData}
            onChange={(e) => setFiltroData(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            title="Filtrar por data"
          />
          <select
            value={filtroTurno}
            onChange={(e) => setFiltroTurno(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          >
            <option value="">Todos os turnos</option>
            {turnosComObjetos.map((id) => (
              <option key={id} value={String(id)}>
                Turno #{id}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#F7F5FC] dark:bg-[#140E2A] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={soComFoto}
              onChange={(e) => setSoComFoto(e.target.checked)}
              className="accent-[#362569] dark:accent-[#E4FE43]"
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
              className="font-semibold text-brand hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        )}

        {perdidosAtivos.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-[#E4E1F0] dark:border-[#2F2357] rounded-xl">
            Nenhum objeto perdido pendente no momento.
          </div>
        ) : (
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
            {perdidosAtivos.map((item) => (
              <div
                key={item.id}
                className="py-4 flex flex-col sm:flex-row sm:items-start gap-3.5 hover:bg-[#FAF9FE] dark:hover:bg-[#1F163D]/60 -mx-2 px-2 rounded-xl transition-colors"
              >
                {item.foto_caminho ? (
                  <AuthImage
                    filename={item.foto_caminho}
                    alt={item.titulo}
                    className="w-16 h-16 shrink-0"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="w-16 h-16 shrink-0 rounded-lg border border-dashed border-[#DFDCEB] dark:border-[#372866] flex flex-col items-center justify-center gap-0.5 text-[10px] text-slate-400 hover:text-brand hover:border-current cursor-pointer"
                    title="Adicionar foto"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Sem foto</span>
                  </button>
                )}

                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="text-left group cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white group-hover:text-brand transition-colors">
                        {item.titulo}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatDateBR(item.data_perdido)}
                        {item.turno_id ? ` · Turno #${item.turno_id}` : ''}
                      </span>
                    </div>
                  </button>
                  {item.descricao && (
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.descricao}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.local_encontrado && (
                      <span>
                        Local:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {item.local_encontrado}
                        </strong>
                      </span>
                    )}
                    {item.provavel_dono && (
                      <span>
                        Provável dono:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {item.provavel_dono}
                        </strong>
                      </span>
                    )}
                    <span>
                      Por {getUserName(item.registrado_por)} em {formatDateTimeBR(item.registrado_em)}
                    </span>
                  </div>

                  {devolvendoId === item.id && (
                    <div className="mt-2 p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#140E2A] border border-[#E4E1F0] dark:border-[#2F2357] flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={entreguePara}
                        onChange={(e) => setEntreguePara(e.target.value)}
                        placeholder="Entregue para / observação (opcional)"
                        className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleMarcarAchado(item.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {busyId === item.id ? 'Salvando...' : 'Confirmar achado'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDevolvendoId(null);
                            setEntreguePara('');
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canEditar && (
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] text-slate-700 dark:text-slate-200 hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                  )}
                  {canDevolver && devolvendoId !== item.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setDevolvendoId(item.id);
                        setEntreguePara('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Achado</span>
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
                        title="Excluir permanentemente"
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

      {/* Edit / Details Modal */}
      {editItem && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white dark:bg-[#1B1336] px-5 py-4 border-b border-[#E4E1F0] dark:border-[#2F2357] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Editar objeto perdido
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Corrija qualquer informação ou adicione/troque a foto pela câmera ou arquivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarEdicao} className="p-5 space-y-4">
              {/* Photo management */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-[#EEEBF6] dark:border-[#281E4A]">
                <div className="shrink-0">
                  {editNovaFoto ? (
                    <img
                      src={editNovaFoto.preview}
                      alt="Nova foto"
                      className="w-24 h-24 rounded-xl object-cover border border-[#DFDCEB] dark:border-[#372866]"
                    />
                  ) : !editRemoverFoto && editItem.foto_caminho ? (
                    <AuthImage
                      filename={editItem.foto_caminho}
                      alt={editItem.titulo}
                      className="w-24 h-24"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-xl border border-dashed border-[#DFDCEB] dark:border-[#372866] flex flex-col items-center justify-center text-[11px] text-slate-400">
                      <Camera className="w-5 h-5 mb-1" />
                      <span>Sem foto</span>
                    </div>
                  )}
                </div>
                {canEditar && (
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{processingFoto ? 'Processando...' : 'Enviar arquivo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          void processFile(e, (foto) => {
                            setEditNovaFoto(foto);
                            setEditRemoverFoto(false);
                          })
                        }
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setCameraTarget('edit')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5 text-brand" />
                      <span>Tirar com câmera</span>
                    </button>
                    {(editNovaFoto || (editItem.foto_caminho && !editRemoverFoto)) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditNovaFoto(null);
                          setEditRemoverFoto(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remover foto</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Nome / título do objeto
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    disabled={!canEditar}
                    value={editTitulo}
                    onChange={(e) => setEditTitulo(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Data em que foi perdido
                  </label>
                  <input
                    type="date"
                    required
                    disabled={!canEditar}
                    value={editData}
                    onChange={(e) => setEditData(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Turno vinculado
                  </label>
                  <select
                    disabled={!canEditar}
                    value={editTurnoId}
                    onChange={(e) => setEditTurnoId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  >
                    <option value="">Sem turno vinculado</option>
                    {state.turnos.slice(0, 40).map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        Turno #{t.id} · {formatDateBR(t.data_operacao)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Local
                  </label>
                  <input
                    type="text"
                    disabled={!canEditar}
                    value={editLocal}
                    onChange={(e) => setEditLocal(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Provável dono
                  </label>
                  <input
                    type="text"
                    disabled={!canEditar}
                    value={editDono}
                    onChange={(e) => setEditDono(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Descrição / detalhes
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEditar}
                    value={editDescricao}
                    onChange={(e) => setEditDescricao(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Registrado por {getUserName(editItem.registrado_por)} em{' '}
                {formatDateTimeBR(editItem.registrado_em)}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EEEBF6] dark:border-[#281E4A]">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="px-4 py-2 text-xs font-medium rounded-xl border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
                >
                  Fechar
                </button>
                {canEditar && (
                  <button
                    type="submit"
                    disabled={savingEdit || processingFoto}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-xl btn-brand disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {processingFoto ? 'Processando foto...' : savingEdit ? 'Salvando...' : 'Salvar alterações'}
                    </span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Live Webcam Modal */}
      <WebcamCaptureModal
        open={cameraTarget !== null}
        onClose={() => setCameraTarget(null)}
        onCapture={(foto) => {
          if (cameraTarget === 'edit') {
            setEditNovaFoto(foto);
            setEditRemoverFoto(false);
          } else {
            setFotoData(foto);
          }
          onNotify('Foto capturada pela câmera!', 'ok');
        }}
      />
    </div>
  );
}
