import { BookOpenCheck, CheckCircle2, KeyRound, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { apiRequest } from '../lib/api';
import { supabase } from '../lib/supabase';

interface ResetPasswordScreenProps {
  mode: 'recovery' | 'first-login';
  userEmail?: string;
  userName?: string;
  dark: boolean;
  onToggleDark: () => void;
  onCompleted: () => void;
  onCancel?: () => void;
}

export function ResetPasswordScreen({
  mode,
  userEmail,
  userName,
  dark,
  onToggleDark,
  onCompleted,
  onCancel,
}: ResetPasswordScreenProps) {
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (novaSenha.length < 6) {
      setError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setError('As senhas digitadas não coincidem.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'first-login') {
        // Updates password in Supabase Auth via server + clears primeiro_acesso flag + logs audit
        await apiRequest('/api/auth/concluir-primeiro-acesso', {
          method: 'POST',
          body: { nova_senha: novaSenha },
        });
        setSuccess(true);
        window.setTimeout(() => {
          onCompleted();
        }, 1200);
      } else {
        if (!supabase) {
          throw new Error('Supabase não configurado neste ambiente.');
        }
        const { error: upErr } = await supabase.auth.updateUser({ password: novaSenha });
        if (upErr) {
          throw new Error(upErr.message || 'Não foi possível redefinir a senha. Solicite um novo link.');
        }
        // Best-effort clear first-login flag if user came via recovery link
        try {
          await apiRequest('/api/auth/limpar-primeiro-acesso', { method: 'POST' });
        } catch {
          // ignore if unlinked or skipped
        }
        setSuccess(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar a senha.');
    } finally {
      setSubmitting(false);
    }
  }

  const isFirstLogin = mode === 'first-login';

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <div className="hidden lg:flex lg:w-[44%] flex-col justify-between bg-[#0F172A] text-white p-12 border-r border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center">
            <BookOpenCheck className="w-5 h-5 text-white" />
          </div>
          <span className="text-base font-semibold tracking-tight">
            Livro Digital de Passagem de Serviço
          </span>
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="text-3xl font-semibold tracking-tight leading-tight text-balance">
            {isFirstLogin
              ? 'Defina sua senha pessoal de acesso.'
              : 'Redefinição segura de senha.'}
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            {isFirstLogin
              ? 'Sua conta foi criada com uma senha provisória pelo administrador. Por segurança, escolha agora uma senha pessoal e intransferível para continuar usando o sistema.'
              : 'Crie uma nova senha forte para voltar a acessar o Livro Digital em qualquer terminal ou navegador.'}
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-slate-300 shrink-0" />
          <span>Atualização criptografada no Supabase Auth · Registrada em auditoria</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <BookOpenCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <span className="text-sm font-semibold">Livro Digital</span>
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8">
            <div className="mb-6">
              <div className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">
                {isFirstLogin ? 'Primeiro acesso identificado' : 'Recuperação de acesso'}
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {isFirstLogin ? 'Criar sua senha definitiva' : 'Redefinir senha'}
              </h2>
              {(userName || userEmail) && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  Conta: <span className="font-medium text-slate-700 dark:text-slate-200">{userName || userEmail}</span>
                  {userName && userEmail ? ` · ${userEmail}` : ''}
                </p>
              )}
            </div>

            {success ? (
              <div className="space-y-4">
                <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {isFirstLogin
                      ? 'Senha pessoal definida com sucesso! Liberando seu acesso ao painel...'
                      : 'Senha redefinida com sucesso! Você já pode entrar no sistema com a nova senha.'}
                  </span>
                </div>
                {!isFirstLogin && (
                  <button
                    type="button"
                    onClick={onCompleted}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Ir para o login
                  </button>
                )}
              </div>
            ) : (
              <>
                {error && (
                  <div className="mb-5 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Nova senha
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={novaSenha}
                      onChange={(e) => setNovaSenha(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirmar nova senha
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmarSenha}
                      onChange={(e) => setConfirmarSenha(e.target.value)}
                      placeholder="Repita a nova senha"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Salvando nova senha...'
                        : isFirstLogin
                          ? 'Salvar minha senha e entrar'
                          : 'Redefinir senha'}
                    </span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        <div className="text-center text-xs text-slate-500 dark:text-slate-400">
          Uso individual e intransferível · Livro Digital de Passagem de Serviço
        </div>
      </div>
    </div>
  );
}
