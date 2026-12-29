import { Database, Download, Mail, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { apiRequest, downloadAuthorizedFile } from '../../lib/api';
import { formatBRL, formatDateTimeBR, labelPerfil, parseBRLToCentavos } from '../../lib/format';
import type { AppStatePayload, Perfil } from '../../types/domain';

interface AdminViewProps {
  state: AppStatePayload;
  currentUserId: number;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function AdminView({ state, currentUserId, onRefresh, onNotify }: AdminViewProps) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<Perfil>('FUNCIONARIO');
  const [busyUser, setBusyUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [sendingResetId, setSendingResetId] = useState<number | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [novoTurnoNome, setNovoTurnoNome] = useState('');
  const [novoTurnoEntrada, setNovoTurnoEntrada] = useState('06:00');
  const [novoTurnoSaida, setNovoTurnoSaida] = useState('14:00');

  const [novoItemNome, setNovoItemNome] = useState('');
  const [novoPlanoNome, setNovoPlanoNome] = useState('');
  const [novoPlanoValor, setNovoPlanoValor] = useState('');
  const [busyPlano, setBusyPlano] = useState(false);
  const [confirmDeletePlanoId, setConfirmDeletePlanoId] = useState<string | null>(null);
  const [deletingPlanoId, setDeletingPlanoId] = useState<string | null>(null);
  const [estabelecimento, setEstabelecimento] = useState(state.estabelecimento);
  const [retencaoDias, setRetencaoDias] = useState(
    state.configuracoes_sistema.backup_retencao_dias || '30'
  );
  const [busyBackup, setBusyBackup] = useState(false);

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    setUserError(null);
    setBusyUser(true);
    try {
      await apiRequest('/api/admin/usuarios', {
        method: 'POST',
        body: {
          nome: nome.trim(),
          email: email.trim().toLowerCase(),
          senha,
          perfil,
        },
      });
      setNome('');
      setEmail('');
      setSenha('');
      await onRefresh();
      onNotify('Usuário criado. No primeiro acesso ele será orientado a definir sua própria senha.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao criar usuário.';
      setUserError(msg);
      onNotify(msg, 'err');
    } finally {
      setBusyUser(false);
    }
  }

  async function handleSendReset(id: number) {
    setSendingResetId(id);
    try {
      const res = await apiRequest<{ ok: boolean; email: string }>(
        `/api/admin/usuarios/${id}/enviar-reset`,
        {
          method: 'POST',
          body: { redirect_to: `${window.location.origin}/redefinir-senha` },
        }
      );
      onNotify(`Link de redefinição enviado para ${res.email}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar link de senha.', 'err');
    } finally {
      setSendingResetId(null);
    }
  }

  async function toggleAtivo(id: number, ativo: boolean) {
    setUserError(null);
    try {
      await apiRequest(`/api/admin/usuarios/${id}`, {
        method: 'PATCH',
        body: { ativo: !ativo },
      });
      await onRefresh();
      onNotify(ativo ? 'Usuário desativado.' : 'Usuário reativado.', 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao alterar usuário.';
      setUserError(msg);
      onNotify(msg, 'err');
    }
  }

  async function handleDeleteUser(id: number, nomeUsuario: string) {
    setUserError(null);
    setDeletingId(id);
    try {
      const res = await apiRequest<{ ok: boolean; historico_preservado?: boolean }>(
        `/api/admin/usuarios/${id}`,
        { method: 'DELETE' }
      );
      setConfirmingDeleteId(null);
      await onRefresh();
      onNotify(
        res.historico_preservado
          ? `Acesso e login de ${nomeUsuario} excluídos. Todo o histórico operacional foi preservado.`
          : `Conta de ${nomeUsuario} excluída permanentemente do banco.`,
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir conta do usuário.';
      setUserError(msg);
      onNotify(msg, 'err');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAddTurnoConfig(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/config-turnos', {
        method: 'POST',
        body: {
          nome: novoTurnoNome.trim(),
          entrada: novoTurnoEntrada,
          saida: novoTurnoSaida,
        },
      });
      setNovoTurnoNome('');
      await onRefresh();
      onNotify('Configuração de turno salva.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar turno.', 'err');
    }
  }

  async function handleAddChecklistItem(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/itens-checklist', {
        method: 'POST',
        body: {
          nome: novoItemNome.trim(),
          ordem: state.itens_checklist.length + 1,
          ativo: true,
        },
      });
      setNovoItemNome('');
      await onRefresh();
      onNotify('Item adicionado ao checklist.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar item.', 'err');
    }
  }

  async function toggleChecklistItem(id: number, nomeItem: string, ordem: number, ativo: boolean) {
    try {
      await apiRequest('/api/admin/itens-checklist', {
        method: 'POST',
        body: { id, nome: nomeItem, ordem, ativo: !ativo },
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar item.', 'err');
    }
  }

  async function handleAddPlano(e: React.FormEvent) {
    e.preventDefault();
    const nomeTrim = novoPlanoNome.trim();
    if (nomeTrim.length < 2) return;
    let valorCentavos: number | null = null;
    if (novoPlanoValor.trim()) {
      const parsed = parseBRLToCentavos(novoPlanoValor);
      if (parsed === null || parsed < 0) {
        onNotify('Informe um valor sugerido válido (ex.: 149,90) ou deixe em branco.', 'err');
        return;
      }
      valorCentavos = parsed;
    }
    setBusyPlano(true);
    try {
      await apiRequest('/api/admin/planos', {
        method: 'POST',
        body: {
          nome: nomeTrim,
          valor_padrao: valorCentavos,
        },
      });
      setNovoPlanoNome('');
      setNovoPlanoValor('');
      await onRefresh();
      onNotify('Plano adicionado à lista padrão do Caixa.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao adicionar plano.', 'err');
    } finally {
      setBusyPlano(false);
    }
  }

  async function handleDeletePlano(id: string) {
    setDeletingPlanoId(id);
    try {
      await apiRequest(`/api/admin/planos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setConfirmDeletePlanoId(null);
      await onRefresh();
      onNotify('Plano removido da lista padrão.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir plano.', 'err');
    } finally {
      setDeletingPlanoId(null);
    }
  }

  async function handleSaveSystemConfig() {
    try {
      await apiRequest('/api/admin/config-sistema', {
        method: 'PATCH',
        body: {
          estabelecimento: estabelecimento.trim(),
          backup_retencao_dias: String(Number(retencaoDias) || 30),
        },
      });
      await onRefresh();
      onNotify('Configurações do sistema atualizadas.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar configurações.', 'err');
    }
  }

  async function handleCreateBackup() {
    setBusyBackup(true);
    try {
      await apiRequest('/api/admin/backups', { method: 'POST' });
      await onRefresh();
      onNotify('Backup salvo no Supabase Storage com SHA-256.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao gerar backup.', 'err');
    } finally {
      setBusyBackup(false);
    }
  }

  async function handleVerifyBackup(arquivo: string) {
    try {
      const res = await apiRequest<{ integro: boolean }>(
        `/api/admin/backups/verificar?arquivo=${encodeURIComponent(arquivo)}`
      );
      onNotify(
        res.integro
          ? `Backup ${arquivo} íntegro (SHA-256 confirmado).`
          : `ATENÇÃO: falha de integridade em ${arquivo}!`,
        res.integro ? 'ok' : 'err'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro na verificação.', 'err');
    }
  }

  return (
    <div className="space-y-6">
      {/* Users Management */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Usuários e controle de acesso
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            O e-mail cadastrado será usado para login e envio de links de redefinição de senha. No
            primeiro acesso o usuário define sua senha pessoal.
          </p>
        </div>

        <form onSubmit={handleAddUser} className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input
            type="text"
            required
            minLength={2}
            placeholder="Nome completo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <input
            type="email"
            required
            placeholder="E-mail (login e redefinição)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Senha inicial (mín. 6)"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <select
            value={perfil}
            onChange={(e) => setPerfil(e.target.value as Perfil)}
            className="px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          >
            <option value="FUNCIONARIO">Funcionário</option>
            <option value="GERENCIA">Gerência</option>
            <option value="ADMINISTRADOR">Administrador</option>
          </select>
          <button
            type="submit"
            disabled={busyUser}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{busyUser ? 'Criando...' : 'Adicionar'}</span>
          </button>
        </form>

        {userError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {userError}
          </div>
        )}

        <div className="overflow-x-auto border-t border-[#EEEBF6] dark:border-[#281E4A] pt-2">
          <table className="w-full text-xs">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium py-2 pr-4">Funcionário</th>
                <th className="text-left font-medium py-2 pr-4">E-mail</th>
                <th className="text-left font-medium py-2 pr-4">Perfil</th>
                <th className="text-left font-medium py-2 pr-4">Status</th>
                <th className="text-right font-medium py-2">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.usuarios
                .filter((u) => !u.excluido)
                .map((u) => {
                  const displayEmail = u.email || u.login;
                  const hasRealEmail = Boolean(
                    displayEmail && displayEmail.includes('@') && !displayEmail.endsWith('.local')
                  );
                  const isSelf = u.id === currentUserId;
                  const isConfirming = confirmingDeleteId === u.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-medium">{u.funcionario_nome}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-600 dark:text-slate-300">
                        {displayEmail}
                      </td>
                      <td className="py-2.5 pr-4">{labelPerfil(u.perfil)}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={
                            u.ativo
                              ? 'text-emerald-700 dark:text-[#E4FE43] font-medium'
                              : 'text-slate-400'
                          }
                        >
                          {u.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                        {u.primeiro_acesso && u.ativo && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium mt-0.5">
                            1º acesso pendente
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-3">
                        {isConfirming ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="text-[11px] text-red-700 dark:text-red-300 font-medium">
                              Excluir acesso e manter registros?
                            </span>
                            <button
                              type="button"
                              disabled={deletingId === u.id}
                              onClick={() => void handleDeleteUser(u.id, u.funcionario_nome)}
                              className="px-2 py-1 rounded-md bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === u.id ? 'Excluindo...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingDeleteId(null)}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </span>
                        ) : (
                          <>
                            {hasRealEmail && (
                              <button
                                type="button"
                                disabled={sendingResetId === u.id}
                                onClick={() => void handleSendReset(u.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-[#4E3596] dark:hover:text-[#E4FE43] hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>
                                  {sendingResetId === u.id ? 'Enviando...' : 'Enviar link de senha'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void toggleAtivo(u.id, u.ativo)}
                              className="text-xs font-medium text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                            >
                              {u.ativo ? 'Desativar' : 'Reativar'}
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => setConfirmingDeleteId(u.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Excluir</span>
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Shifts Config & Checklist Items */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Horários de turnos
          </h3>
          <form onSubmit={handleAddTurnoConfig} className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="Nome (ex.: 4º turno)"
              value={novoTurnoNome}
              onChange={(e) => setNovoTurnoNome(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
            <div className="flex gap-1">
              <input
                type="time"
                value={novoTurnoEntrada}
                onChange={(e) => setNovoTurnoEntrada(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
              <input
                type="time"
                value={novoTurnoSaida}
                onChange={(e) => setNovoTurnoSaida(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] cursor-pointer"
            >
              Adicionar
            </button>
          </form>
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] text-xs">
            {state.configuracoes_turnos.map((c) => (
              <div key={c.id} className="py-2 flex justify-between">
                <span className="font-medium">{c.nome}</span>
                <span className="font-mono text-slate-500">
                  {c.entrada} – {c.saida}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Itens do checklist
          </h3>
          <form onSubmit={handleAddChecklistItem} className="flex gap-2">
            <input
              type="text"
              required
              placeholder="Novo item (ex.: Ar-condicionado)"
              value={novoItemNome}
              onChange={(e) => setNovoItemNome(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] cursor-pointer"
            >
              Adicionar
            </button>
          </form>
          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] text-xs max-h-56 overflow-y-auto">
            {state.itens_checklist.map((i) => (
              <div key={i.id} className="py-2 flex justify-between items-center">
                <span className={i.ativo ? 'font-medium' : 'text-slate-400 line-through'}>
                  {i.nome}
                </span>
                <button
                  type="button"
                  onClick={() => void toggleChecklistItem(i.id, i.nome, i.ordem, i.ativo)}
                  className="text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                >
                  {i.ativo ? 'Desativar' : 'Ativar'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Backups & System Config */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Backups, integridade e esquema PostgreSQL/Supabase
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Cópias locais com checksum SHA-256 e política de retenção automática.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void downloadAuthorizedFile('/api/admin/schema-sql', '0001_initial_schema.sql')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Baixar SQL Supabase</span>
            </button>
            <button
              type="button"
              disabled={busyBackup}
              onClick={() => void handleCreateBackup()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{busyBackup ? 'Gerando...' : 'Criar backup agora'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nome do estabelecimento
            </label>
            <input
              type="text"
              value={estabelecimento}
              onChange={(e) => setEstabelecimento(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Retenção de backups (dias)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={retencaoDias}
              onChange={(e) => setRetencaoDias(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSaveSystemConfig()}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
          >
            Salvar configurações
          </button>
        </div>

        <div className="overflow-x-auto border-t border-[#EEEBF6] dark:border-[#281E4A] pt-2">
          <table className="w-full text-xs">
            <thead className="text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium py-2 pr-4">Arquivo</th>
                <th className="text-left font-medium py-2 pr-4">Origem</th>
                <th className="text-left font-medium py-2 pr-4">Criado em</th>
                <th className="text-right font-medium py-2 pr-4">Tamanho</th>
                <th className="text-right font-medium py-2">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {state.backups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-6 text-slate-500">
                    Nenhum backup registrado ainda.
                  </td>
                </tr>
              ) : (
                state.backups.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-4 font-mono">{b.arquivo}</td>
                    <td className="py-2.5 pr-4">{b.origem === 'MANUAL' ? 'Manual' : 'Automático'}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-500">
                      {formatDateTimeBR(b.criado_em)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {(b.tamanho_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => void handleVerifyBackup(b.arquivo)}
                        className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verificar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadAuthorizedFile(
                            `/api/admin/backups/download?arquivo=${encodeURIComponent(b.arquivo)}`,
                            b.arquivo.split('/').pop() || b.arquivo
                          )
                        }
                        className="inline-flex items-center gap-1 text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Baixar</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Plans Management */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Planos padrão da academia (Caixa)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cadastre os planos que aparecerão automaticamente na lista ao registrar uma venda de plano no Caixa.
            Se informar um valor sugerido, ele já é preenchido automaticamente (podendo ser ajustado se houver desconto).
          </p>
        </div>

        <form onSubmit={handleAddPlano} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            required
            minLength={2}
            placeholder="Nome do plano (ex.: Mensal Black)"
            value={novoPlanoNome}
            onChange={(e) => setNovoPlanoNome(e.target.value)}
            className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <input
            type="text"
            inputMode="decimal"
            placeholder="Valor sugerido R$ (opcional)"
            value={novoPlanoValor}
            onChange={(e) => setNovoPlanoValor(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <button
            type="submit"
            disabled={busyPlano}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{busyPlano ? 'Adicionando...' : 'Adicionar plano'}</span>
          </button>
        </form>

        <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] border-t border-[#EEEBF6] dark:border-[#281E4A]">
          {(state.planos || []).length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Nenhum plano cadastrado. Adicione um plano acima para aparecer no Caixa.
            </div>
          ) : (
            (state.planos || []).map((pl) => (
              <div key={pl.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">{pl.nome}</span>
                  <span className="ml-2 font-mono text-slate-500 dark:text-slate-400">
                    {pl.valor_padrao !== null ? formatBRL(pl.valor_padrao) : 'Valor livre'}
                  </span>
                </div>
                {confirmDeletePlanoId === pl.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deletingPlanoId === pl.id}
                      onClick={() => void handleDeletePlano(pl.id)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                    >
                      {deletingPlanoId === pl.id ? '...' : 'Confirmar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePlanoId(null)}
                      className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePlanoId(pl.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Excluir</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
