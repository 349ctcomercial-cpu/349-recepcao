import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Clock,
  Mail,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import {
  formatBRL,
  formatDateBR,
  labelPerfil,
  labelStatusPassagem,
  labelStatusTurno,
  parseBRLToCentavos,
} from '../../lib/format';
import type { AppStatePayload, Perfil, ViewRoute } from '../../types/domain';

interface AdminViewProps {
  state: AppStatePayload;
  currentUserId: number;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
  onNavigate?: (route: ViewRoute) => void;
}

export function AdminView({
  state,
  currentUserId,
  onRefresh,
  onNotify,
  onNavigate,
}: AdminViewProps) {
  // Users
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<Perfil>('FUNCIONARIO');
  const [busyUser, setBusyUser] = useState(false);
  const [userError, setUserError] = useState<string | null>(null);
  const [sendingResetId, setSendingResetId] = useState<number | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Quick deletion of shifts & handovers
  const [confirmDeleteTurnoId, setConfirmDeleteTurnoId] = useState<number | null>(null);
  const [deletingTurnoId, setDeletingTurnoId] = useState<number | null>(null);
  const [confirmDeletePassId, setConfirmDeletePassId] = useState<number | null>(null);
  const [deletingPassId, setDeletingPassId] = useState<number | null>(null);

  // Shifts config & checklist
  const [novoTurnoNome, setNovoTurnoNome] = useState('');
  const [novoTurnoEntrada, setNovoTurnoEntrada] = useState('06:00');
  const [novoTurnoSaida, setNovoTurnoSaida] = useState('14:00');
  const [editingTurnoCfgId, setEditingTurnoCfgId] = useState<number | null>(null);
  const [editCfgNome, setEditCfgNome] = useState('');
  const [editCfgEntrada, setEditCfgEntrada] = useState('06:00');
  const [editCfgSaida, setEditCfgSaida] = useState('14:00');
  const [savingCfgId, setSavingCfgId] = useState<number | null>(null);
  const [confirmDeleteCfgId, setConfirmDeleteCfgId] = useState<number | null>(null);
  const [deletingCfgId, setDeletingCfgId] = useState<number | null>(null);
  const [novoItemNome, setNovoItemNome] = useState('');
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<number | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<number | null>(null);

  // Plans
  const [novoPlanoNome, setNovoPlanoNome] = useState('');
  const [novoPlanoValor, setNovoPlanoValor] = useState('');
  const [busyPlano, setBusyPlano] = useState(false);
  const [confirmDeletePlanoId, setConfirmDeletePlanoId] = useState<string | null>(null);
  const [deletingPlanoId, setDeletingPlanoId] = useState<string | null>(null);

  // Academy name
  const [estabelecimento, setEstabelecimento] = useState(state.estabelecimento);
  const [savingName, setSavingName] = useState(false);

  // Discreet customizations panel
  const formatCentavosInput = (centavos: number | undefined) => {
    const val = (centavos ?? 0) / 100;
    return val.toFixed(2).replace('.', ',');
  };
  const [persOpen, setPersOpen] = useState(false);
  const [savingPers, setSavingPers] = useState(false);
  const [persValorInicial, setPersValorInicial] = useState(
    formatCentavosInput(state.personalizacoes?.valor_inicial_padrao)
  );
  const [persValorMinAlerta, setPersValorMinAlerta] = useState(
    formatCentavosInput(state.personalizacoes?.valor_minimo_alerta_caixa)
  );
  const [persMensagemBoasVindas, setPersMensagemBoasVindas] = useState(
    state.personalizacoes?.mensagem_boas_vindas ?? ''
  );
  const [persLembreteFechamento, setPersLembreteFechamento] = useState(
    state.personalizacoes?.lembrete_fechamento ?? ''
  );
  const [persAchados, setPersAchados] = useState(
    state.personalizacoes?.habilitar_achados_perdidos ?? true
  );
  const [persComentarios, setPersComentarios] = useState(
    state.personalizacoes?.permitir_comentarios_passagem ?? true
  );
  const [persAvisoChecklist, setPersAvisoChecklist] = useState(
    state.personalizacoes?.aviso_checklist_antes_fechar ?? true
  );
  const [persAlertarAbertura, setPersAlertarAbertura] = useState(
    state.personalizacoes?.alertar_abertura_diferenca ?? false
  );
  const [persAlertarRecorrente, setPersAlertarRecorrente] = useState(
    state.personalizacoes?.alertar_checklist_recorrente ?? false
  );

  useEffect(() => {
    setEstabelecimento(state.estabelecimento);
  }, [state.estabelecimento]);

  useEffect(() => {
    const p = state.personalizacoes;
    if (!p) return;
    setPersValorInicial(formatCentavosInput(p.valor_inicial_padrao));
    setPersValorMinAlerta(formatCentavosInput(p.valor_minimo_alerta_caixa));
    setPersMensagemBoasVindas(p.mensagem_boas_vindas ?? '');
    setPersLembreteFechamento(p.lembrete_fechamento ?? '');
    setPersAchados(p.habilitar_achados_perdidos);
    setPersComentarios(p.permitir_comentarios_passagem);
    setPersAvisoChecklist(p.aviso_checklist_antes_fechar);
    setPersAlertarAbertura(p.alertar_abertura_diferenca);
    setPersAlertarRecorrente(p.alertar_checklist_recorrente);
  }, [state.personalizacoes]);

  // Wipe all records modal
  const [wipeModalOpen, setWipeModalOpen] = useState(false);
  const [wipeInput, setWipeInput] = useState('');
  const [wiping, setWiping] = useState(false);
  const [wipeError, setWipeError] = useState<string | null>(null);

  const getUserName = (id: number | null | undefined) => {
    if (!id) return '—';
    return state.usuarios.find((u) => u.id === id)?.funcionario_nome || `#${id}`;
  };

  const getCfgName = (id: number) => {
    const c = state.configuracoes_turnos.find((x) => x.id === id);
    return c ? c.nome : `#${id}`;
  };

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
      onNotify(
        'Usuário criado com sucesso! No primeiro acesso ele escolherá a própria senha.',
        'ok'
      );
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
      onNotify(`Link de nova senha enviado para ${res.email}.`, 'ok');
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
      onNotify(ativo ? 'Acesso desativado.' : 'Acesso reativado.', 'ok');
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
          ? `Conta de ${nomeUsuario} excluída. Os registros antigos permanecem salvos.`
          : `Conta de ${nomeUsuario} excluída permanentemente.`,
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir conta.';
      setUserError(msg);
      onNotify(msg, 'err');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDeleteTurno(id: number) {
    setDeletingTurnoId(id);
    try {
      await apiRequest(`/api/admin/turnos/${id}`, { method: 'DELETE' });
      setConfirmDeleteTurnoId(null);
      await onRefresh();
      onNotify(`Turno #${id} e todos os dados ligados a ele foram excluídos permanentemente.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir turno.', 'err');
    } finally {
      setDeletingTurnoId(null);
    }
  }

  async function handleDeletePassagem(id: number) {
    setDeletingPassId(id);
    try {
      await apiRequest(`/api/admin/passagens/${id}`, { method: 'DELETE' });
      setConfirmDeletePassId(null);
      await onRefresh();
      onNotify(`Passagem #${id} excluída permanentemente.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir passagem.', 'err');
    } finally {
      setDeletingPassId(null);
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
      onNotify('Horário de turno adicionado.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar turno.', 'err');
    }
  }

  function startEditTurnoCfg(cfg: { id: number; nome: string; entrada: string; saida: string }) {
    setConfirmDeleteCfgId(null);
    setEditingTurnoCfgId(cfg.id);
    setEditCfgNome(cfg.nome);
    setEditCfgEntrada(cfg.entrada);
    setEditCfgSaida(cfg.saida);
  }

  async function handleSaveEditTurnoCfg(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTurnoCfgId) return;
    const nomeTrim = editCfgNome.trim();
    if (nomeTrim.length < 2) {
      onNotify('Informe um nome com pelo menos 2 letras.', 'err');
      return;
    }
    setSavingCfgId(editingTurnoCfgId);
    try {
      await apiRequest(`/api/admin/config-turnos/${editingTurnoCfgId}`, {
        method: 'PATCH',
        body: {
          nome: nomeTrim,
          entrada: editCfgEntrada,
          saida: editCfgSaida,
        },
      });
      setEditingTurnoCfgId(null);
      await onRefresh();
      onNotify('Horário de turno atualizado.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atualizar horário de turno.', 'err');
    } finally {
      setSavingCfgId(null);
    }
  }

  async function handleDeleteTurnoCfg(id: number, nomeCfg: string) {
    setDeletingCfgId(id);
    try {
      await apiRequest(`/api/admin/config-turnos/${id}`, { method: 'DELETE' });
      setConfirmDeleteCfgId(null);
      if (editingTurnoCfgId === id) setEditingTurnoCfgId(null);
      await onRefresh();
      onNotify(`Horário "${nomeCfg}" excluído.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir horário de turno.', 'err');
    } finally {
      setDeletingCfgId(null);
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

  async function handleDeleteChecklistItem(id: number, nomeItem: string) {
    setDeletingItemId(id);
    try {
      await apiRequest(`/api/admin/itens-checklist/${id}`, { method: 'DELETE' });
      setConfirmDeleteItemId(null);
      await onRefresh();
      onNotify(`Item "${nomeItem}" excluído permanentemente.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir item.', 'err');
    } finally {
      setDeletingItemId(null);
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
        onNotify('Informe um valor válido (ex.: 149,90) ou deixe em branco.', 'err');
        return;
      }
      valorCentavos = parsed;
    }
    setBusyPlano(true);
    try {
      await apiRequest('/api/admin/planos', {
        method: 'POST',
        body: { nome: nomeTrim, valor_padrao: valorCentavos },
      });
      setNovoPlanoNome('');
      setNovoPlanoValor('');
      await onRefresh();
      onNotify('Plano adicionado à lista do Caixa.', 'ok');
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
      onNotify('Plano removido da lista.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir plano.', 'err');
    } finally {
      setDeletingPlanoId(null);
    }
  }

  async function handleSaveAcademyName(e: React.FormEvent) {
    e.preventDefault();
    if (estabelecimento.trim().length < 2) return;
    setSavingName(true);
    try {
      await apiRequest('/api/admin/config-sistema', {
        method: 'PATCH',
        body: { estabelecimento: estabelecimento.trim() },
      });
      await onRefresh();
      onNotify('Nome atualizado com sucesso.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar nome.', 'err');
    } finally {
      setSavingName(false);
    }
  }

  async function handleSavePersonalizacoes(e: React.FormEvent) {
    e.preventDefault();
    const valorInicial = persValorInicial.trim() ? parseBRLToCentavos(persValorInicial) : 0;
    if (valorInicial === null || valorInicial < 0) {
      onNotify('Informe um valor inicial padrão válido (ex.: 200,00).', 'err');
      return;
    }
    const valorMinAlerta = persValorMinAlerta.trim()
      ? parseBRLToCentavos(persValorMinAlerta)
      : 0;
    if (valorMinAlerta === null || valorMinAlerta < 0) {
      onNotify('Informe um valor mínimo de alerta válido (ex.: 20,00 ou 0,00).', 'err');
      return;
    }
    setSavingPers(true);
    try {
      await apiRequest('/api/admin/personalizacoes', {
        method: 'PATCH',
        body: {
          valor_inicial_padrao: valorInicial,
          valor_minimo_alerta_caixa: valorMinAlerta,
          mensagem_boas_vindas: persMensagemBoasVindas.trim(),
          lembrete_fechamento: persLembreteFechamento.trim(),
          habilitar_achados_perdidos: persAchados,
          permitir_comentarios_passagem: persComentarios,
          aviso_checklist_antes_fechar: persAvisoChecklist,
          alertar_abertura_diferenca: persAlertarAbertura,
          alertar_checklist_recorrente: persAlertarRecorrente,
        },
      });
      await onRefresh();
      onNotify('Personalizações salvas com sucesso.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar personalizações.', 'err');
    } finally {
      setSavingPers(false);
    }
  }

  async function handleWipeAllRecords() {
    setWipeError(null);
    if (wipeInput.trim().toUpperCase() !== 'LIMPAR') {
      setWipeError('Digite a palavra LIMPAR em letras maiúsculas para confirmar.');
      return;
    }
    setWiping(true);
    try {
      await apiRequest('/api/admin/limpar-registros', {
        method: 'POST',
        body: { confirmacao: 'LIMPAR' },
      });
      setWipeModalOpen(false);
      setWipeInput('');
      await onRefresh();
      onNotify(
        'Registros antigos apagados e numeração # dos turnos reiniciada para #1. Contas, checklist, horários e planos foram mantidos.',
        'ok'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível limpar os registros.';
      setWipeError(msg);
      onNotify(msg, 'err');
    } finally {
      setWiping(false);
    }
  }

  const usuariosAtivos = state.usuarios.filter((u) => !u.excluido);
  const turnosAbertosCount = state.turnos.filter((t) => t.status !== 'ENCERRADO').length;
  const totalRegistros =
    state.turnos.length +
    state.passagens_servico.length +
    state.movimentacoes_financeiras.length +
    state.ocorrencias.length +
    state.pendencias.length +
    state.registros_checklist.length;

  return (
    <div className="space-y-6">
      {/* Quick Overview Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onNavigate?.('turno')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] hover:border-[#4E3596] dark:hover:border-[#E4FE43] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Turnos</span>
            <Clock className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
          </div>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1">
            {state.turnos.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {turnosAbertosCount} aberto(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('passagem')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] hover:border-[#4E3596] dark:hover:border-[#E4FE43] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Passagens</span>
            <ArrowLeftRight className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
          </div>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1">
            {state.passagens_servico.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Clique para gerenciar
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('financeiro')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] hover:border-[#4E3596] dark:hover:border-[#E4FE43] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Lanç. Caixa</span>
            <Wallet className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
          </div>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1">
            {state.movimentacoes_financeiras.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Clique para gerenciar
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('ocorrencias')}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] hover:border-[#4E3596] dark:hover:border-[#E4FE43] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ocorrências</span>
            <AlertTriangle className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
          </div>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1">
            {state.ocorrencias.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Clique para gerenciar
          </div>
        </button>

        <div className="p-4 rounded-xl bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Contas</span>
            <Users className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
          </div>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1">
            {usuariosAtivos.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Sempre preservadas
          </div>
        </div>
      </section>

      {/* Users Management */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            1. Contas de usuários e acessos
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Crie, desative, envie link de nova senha ou exclua contas de funcionários. No primeiro
            acesso, cada pessoa escolhe a própria senha.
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
            placeholder="E-mail de acesso"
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
                <th className="text-left font-medium py-2 pr-4">Tipo</th>
                <th className="text-left font-medium py-2 pr-4">Status</th>
                <th className="text-right font-medium py-2">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
              {usuariosAtivos.map((u) => {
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
                            Excluir conta permanentemente?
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

      {/* Direct Deletion of Shifts and Handovers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                2. Excluir turnos (abertos ou fechados)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                A exclusão apaga o turno e tudo o que foi lançado dentro dele, sem volta.
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('turno')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline whitespace-nowrap cursor-pointer"
              >
                <span>Ver todos</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] text-xs max-h-64 overflow-y-auto border-t border-[#EEEBF6] dark:border-[#281E4A]">
            {state.turnos.length === 0 ? (
              <div className="py-6 text-center text-slate-500 dark:text-slate-400">
                Nenhum turno registrado.
              </div>
            ) : (
              state.turnos.slice(0, 20).map((t) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      #{t.id} · {getCfgName(t.configuracao_id)} · {formatDateBR(t.data_operacao)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {getUserName(t.usuario_id)} ·{' '}
                      <span
                        className={
                          t.status === 'ENCERRADO'
                            ? 'text-slate-500'
                            : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        }
                      >
                        {labelStatusTurno(t.status)}
                      </span>
                    </div>
                  </div>
                  {confirmDeleteTurnoId === t.id ? (
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={deletingTurnoId === t.id}
                        onClick={() => void handleDeleteTurno(t.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        {deletingTurnoId === t.id ? '...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTurnoId(null)}
                        className="px-2 py-1 text-[11px] rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTurnoId(t.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 cursor-pointer"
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

        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                3. Excluir passagens de serviço
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Remova definitivamente qualquer passagem registrada (aguardando ou confirmada).
              </p>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('passagem')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4E3596] dark:text-[#E4FE43] hover:underline whitespace-nowrap cursor-pointer"
              >
                <span>Ver todas</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="divide-y divide-[#EEEBF6] dark:divide-[#281E4A] text-xs max-h-64 overflow-y-auto border-t border-[#EEEBF6] dark:border-[#281E4A]">
            {state.passagens_servico.length === 0 ? (
              <div className="py-6 text-center text-slate-500 dark:text-slate-400">
                Nenhuma passagem registrada.
              </div>
            ) : (
              state.passagens_servico.slice(0, 20).map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      Passagem #{p.id} · Turno #{p.turno_id}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {getUserName(p.entregue_por)} · {labelStatusPassagem(p.status)}
                    </div>
                  </div>
                  {confirmDeletePassId === p.id ? (
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={deletingPassId === p.id}
                        onClick={() => void handleDeletePassagem(p.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        {deletingPassId === p.id ? '...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePassId(null)}
                        className="px-2 py-1 text-[11px] rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePassId(p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0 cursor-pointer"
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

      {/* Plans Management */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            4. Planos padrão da academia (Caixa)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Cadastre os planos que aparecem na lista ao registrar uma venda no Caixa. Se informar um
            valor sugerido, ele já é preenchido automaticamente.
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
              Nenhum plano cadastrado. Adicione um plano acima.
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

      {/* Shifts Config & Checklist Items */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              5. Horários de turnos
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Adicione, edite o nome e os horários ou exclua modelos que ainda não têm turnos
              lançados.
            </p>
          </div>
          <form onSubmit={handleAddTurnoConfig} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
            {state.configuracoes_turnos.map((c) => {
              const isEditing = editingTurnoCfgId === c.id;
              const isConfirmingDel = confirmDeleteCfgId === c.id;
              const turnosVinculados = state.turnos.filter((t) => t.configuracao_id === c.id).length;

              if (isEditing) {
                return (
                  <form
                    key={c.id}
                    onSubmit={handleSaveEditTurnoCfg}
                    className="py-2.5 flex flex-col gap-2 bg-[#F7F5FC] dark:bg-[#140E2A] -mx-2 px-2 rounded-lg"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={editCfgNome}
                        onChange={(e) => setEditCfgNome(e.target.value)}
                        placeholder="Nome do turno"
                        className="px-2.5 py-1.5 text-xs rounded-md border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          required
                          value={editCfgEntrada}
                          onChange={(e) => setEditCfgEntrada(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs rounded-md border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                        />
                        <span className="text-slate-400">–</span>
                        <input
                          type="time"
                          required
                          value={editCfgSaida}
                          onChange={(e) => setEditCfgSaida(e.target.value)}
                          className="w-full px-2 py-1.5 text-xs rounded-md border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#1B1336]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="submit"
                        disabled={savingCfgId === c.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="w-3 h-3" />
                        <span>{savingCfgId === c.id ? 'Salvando...' : 'Salvar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTurnoCfgId(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-md border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancelar</span>
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{c.nome}</div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {c.entrada} – {c.saida}
                      {turnosVinculados > 0 && (
                        <span className="font-sans ml-2 text-slate-400">
                          · {turnosVinculados} turno(s) registrado(s)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {isConfirmingDel ? (
                      <>
                        <button
                          type="button"
                          disabled={deletingCfgId === c.id}
                          onClick={() => void handleDeleteTurnoCfg(c.id, c.nome)}
                          className="px-2 py-0.5 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                        >
                          {deletingCfgId === c.id ? '...' : 'Confirmar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCfgId(null)}
                          className="px-2 py-0.5 text-[11px] rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEditTurnoCfg(c)}
                          className="inline-flex items-center gap-1 text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (turnosVinculados > 0) {
                              onNotify(
                                `Este horário já foi usado em ${turnosVinculados} turno(s). Você pode editá-lo ou excluir os turnos vinculados antes.`,
                                'err'
                              );
                              return;
                            }
                            setConfirmDeleteCfgId(c.id);
                          }}
                          className={`inline-flex items-center gap-1 hover:underline cursor-pointer ${
                            turnosVinculados > 0
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Excluir</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            6. Itens do checklist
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
              <div key={i.id} className="py-2 flex justify-between items-center gap-2">
                <span className={i.ativo ? 'font-medium truncate' : 'text-slate-400 line-through truncate'}>
                  {i.nome}
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  {confirmDeleteItemId === i.id ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingItemId === i.id}
                        onClick={() => void handleDeleteChecklistItem(i.id, i.nome)}
                        className="px-2 py-0.5 text-[11px] font-semibold rounded bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
                      >
                        {deletingItemId === i.id ? '...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItemId(null)}
                        className="px-2 py-0.5 text-[11px] rounded border border-[#DFDCEB] dark:border-[#372866] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void toggleChecklistItem(i.id, i.nome, i.ordem, i.ativo)}
                        className="text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                      >
                        {i.ativo ? 'Desativar' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItemId(i.id)}
                        className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Excluir</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Simple Academy Name */}
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
          7. Nome exibido no sistema
        </h3>
        <form onSubmit={handleSaveAcademyName} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            minLength={2}
            value={estabelecimento}
            onChange={(e) => setEstabelecimento(e.target.value)}
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
          />
          <button
            type="submit"
            disabled={savingName}
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
          >
            {savingName ? 'Salvando...' : 'Salvar nome'}
          </button>
        </form>
      </section>

      {/* Discreet / Hidden Customizations Panel */}
      <section>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setPersOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-[#4E3596] dark:text-slate-500 dark:hover:text-[#E4FE43] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              {persOpen ? 'Ocultar opções de personalização' : 'Mais opções de personalização'}
            </span>
          </button>
        </div>

        {persOpen && (
          <form
            onSubmit={handleSavePersonalizacoes}
            className="mt-3 bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Personalizações do dia a dia
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Ajuste como o sistema se comporta para a equipe sem precisar mexer em nada técnico.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Valor inicial padrão do caixa (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={persValorInicial}
                  onChange={(e) => setPersValorInicial(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Usado quando não houver turno anterior para puxar automaticamente.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Valor mínimo de diferença para alertar no sino (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={persValorMinAlerta}
                  onChange={(e) => setPersValorMinAlerta(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Deixe 0,00 para receber alerta de qualquer diferença de caixa.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Recado na tela inicial (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  placeholder="Ex.: Confira as chaves dos armários antes de sair."
                  value={persMensagemBoasVindas}
                  onChange={(e) => setPersMensagemBoasVindas(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Lembrete ao fechar o turno (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  placeholder="Ex.: Conferiu o troco, o celular da recepção e desligou o ar?"
                  value={persLembreteFechamento}
                  onChange={(e) => setPersLembreteFechamento(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A]"
                />
              </div>
            </div>

            <div className="border-t border-[#EEEBF6] dark:border-[#281E4A] pt-4 space-y-2.5 text-xs">
              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-2">
                Recursos e alertas
              </p>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={persAchados}
                  onChange={(e) => setPersAchados(e.target.checked)}
                  className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569] dark:accent-[#E4FE43]"
                />
                <span>
                  Mostrar a aba <strong>Achados e perdidos</strong> no menu lateral
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={persComentarios}
                  onChange={(e) => setPersComentarios(e.target.checked)}
                  className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569] dark:accent-[#E4FE43]"
                />
                <span>
                  Permitir que a equipe escreva <strong>comentários e contestações</strong> nas
                  passagens
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={persAvisoChecklist}
                  onChange={(e) => setPersAvisoChecklist(e.target.checked)}
                  className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569] dark:accent-[#E4FE43]"
                />
                <span>
                  Mostrar aviso no início quando houver <strong>itens do checklist pendentes</strong>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={persAlertarAbertura}
                  onChange={(e) => setPersAlertarAbertura(e.target.checked)}
                  className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569] dark:accent-[#E4FE43]"
                />
                <span>
                  Avisar no sino de urgências quando a <strong>abertura do turno</strong> tiver
                  diferença de valor
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={persAlertarRecorrente}
                  onChange={(e) => setPersAlertarRecorrente(e.target.checked)}
                  className="mt-0.5 rounded border-[#DFDCEB] accent-[#362569] dark:accent-[#E4FE43]"
                />
                <span>
                  Avisar no sino de urgências sobre <strong>problemas repetidos no checklist</strong>
                </span>
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingPers}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPers ? 'Salvando...' : 'Salvar personalizações'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Danger Zone: Clear all records keeping users */}
      <section className="bg-red-50/70 dark:bg-red-950/25 border-2 border-red-300 dark:border-red-900/70 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
            Zerar todos os registros (mantendo as contas de usuários)
          </h3>
          <p className="text-xs text-red-700/90 dark:text-red-200/80 max-w-2xl">
            Apaga somente os lançamentos antigos (turnos, passagens, caixa, vendas, marcações de
            checklist, ocorrências, fotos, pendências e atividades — {totalRegistros} registro(s) no
            momento) e <strong>reinicia o número # dos turnos para #1</strong>. Contas de usuários,
            itens do checklist, horários predefinidos, planos e nome da academia são mantidos intactos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setWipeError(null);
            setWipeInput('');
            setWipeModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>Limpar tudo</span>
        </button>
      </section>

      {wipeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-[#1B1336] border border-red-300 dark:border-red-900 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-red-700 dark:text-red-400">
              Confirmar limpeza total dos registros
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Esta ação <strong>não pode ser desfeita</strong>. Apenas os lançamentos anteriores
              (turnos, passagens, movimentações de caixa, ocorrências, fotos, pendências e
              atividades) serão apagados e o <strong>próximo turno voltará a ser #1</strong>. Contas
              de usuários, itens do checklist, horários de turno e planos continuam intactos.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                Para confirmar, digite <strong>LIMPAR</strong> abaixo:
              </label>
              <input
                type="text"
                autoFocus
                value={wipeInput}
                onChange={(e) => setWipeInput(e.target.value)}
                placeholder="LIMPAR"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-red-500/30"
              />
            </div>
            {wipeError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                {wipeError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={wiping}
                onClick={() => {
                  setWipeModalOpen(false);
                  setWipeError(null);
                  setWipeInput('');
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#DFDCEB] dark:border-[#372866] hover:bg-[#F7F5FC] dark:hover:bg-[#261B4B] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={wiping || wipeInput.trim().toUpperCase() !== 'LIMPAR'}
                onClick={() => void handleWipeAllRecords()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-red-700 hover:bg-red-800 text-white disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{wiping ? 'Apagando tudo...' : 'Apagar todos os registros'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
