import { AlertCircle, CheckCircle2, KeyRound, Mail, Save, User } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { labelPerfil } from '../../lib/format';
import type { UsuarioPublico } from '../../types/domain';

interface PerfilViewProps {
  usuario: UsuarioPublico;
  onUpdatedUsuario: (u: UsuarioPublico) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'ok' | 'err') => void;
}

export function PerfilView({
  usuario,
  onUpdatedUsuario,
  onRefresh,
  onNotify,
}: PerfilViewProps) {
  const [nome, setNome] = useState(usuario.funcionario_nome);
  const [email, setEmail] = useState(usuario.email || (usuario.login.includes('@') ? usuario.login : ''));
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setNome(usuario.funcionario_nome);
    setEmail(usuario.email || (usuario.login.includes('@') ? usuario.login : ''));
  }, [usuario.funcionario_nome, usuario.email, usuario.login]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const nomeTrim = nome.trim();
    const emailTrim = email.trim().toLowerCase();

    if (nomeTrim.length < 2) {
      setError('Informe um nome com pelo menos 2 letras.');
      return;
    }
    if (!emailTrim || !emailTrim.includes('@')) {
      setError('Informe um e-mail de login válido.');
      return;
    }
    if (novaSenha || confirmarSenha) {
      if (novaSenha.length < 6) {
        setError('A nova senha precisa ter no mínimo 6 caracteres.');
        return;
      }
      if (novaSenha !== confirmarSenha) {
        setError('A confirmação da nova senha não confere.');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; usuario: UsuarioPublico; mensagem?: string }>(
        '/api/auth/perfil',
        {
          method: 'PATCH',
          body: {
            nome: nomeTrim,
            email: emailTrim,
            ...(novaSenha ? { nova_senha: novaSenha } : {}),
          },
        }
      );
      onUpdatedUsuario(res.usuario);
      setNovaSenha('');
      setConfirmarSenha('');
      await onRefresh();
      const msg = res.mensagem || 'Seus dados foram atualizados com sucesso!';
      setSuccess(msg);
      onNotify(msg, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível salvar suas alterações.';
      setError(msg);
      onNotify(msg, 'err');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3 pb-4 border-b border-[#EEEBF6] dark:border-[#281E4A]">
          <div className="w-11 h-11 rounded-xl bg-[#362569] dark:bg-[#E4FE43] text-white dark:text-[#1D123D] flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {usuario.funcionario_nome}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Perfil: <strong className="text-[#362569] dark:text-[#E4FE43]">{labelPerfil(usuario.perfil)}</strong>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Atualize seu nome, seu e-mail usado para entrar no sistema e, se quiser, altere sua senha.
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Nome completo
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Seu nome"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <Mail className="w-3.5 h-3.5" />
              <span>E-mail de login</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@academia.com"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Ao alterar o e-mail, use o novo endereço na próxima vez que entrar no sistema.
            </p>
          </div>

          <div className="pt-3 border-t border-[#EEEBF6] dark:border-[#281E4A] space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#362569] dark:text-[#E4FE43]">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Trocar senha (opcional)</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Deixe em branco caso não queira mudar sua senha atual.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Nova senha
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirmar nova senha
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] focus:outline-none focus:ring-2 focus:ring-[#4E3596]/30"
                />
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Salvando...' : 'Salvar alterações'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
