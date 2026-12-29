import { CheckCircle2, KeyRound, LogOut, Moon, Sun } from 'lucide-react';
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
    <div className="min-h-screen flex bg-[#F6F5FA] dark:bg-[#120C26] text-slate-900 dark:text-slate-100">
      <div className="hidden lg:flex lg:w-[54%] relative overflow-hidden flex-col justify-between bg-[#362569] text-white p-12 border-r border-[#493485]/50">
        <img
          src="/assets/349ct-hero.webp"
          alt="349 CT Academia"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover object-center select-none"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#1E133D]/55 via-transparent to-[#1A1036]/80 pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#E4FE43] shrink-0" />
            <span className="text-sm font-bold uppercase tracking-[0.18em] text-white">
              349 CT Academia
            </span>
          </div>
          <span className="text-xs font-medium tracking-wide text-white/75">
            Livro Digital
          </span>
        </div>

        <div className="relative z-10 max-w-md space-y-2">
          <div className="w-10 h-0.5 bg-[#E4FE43]" />
          <h1 className="text-2xl font-semibold tracking-tight leading-snug text-white text-balance">
            {isFirstLogin
              ? 'Defina sua senha pessoal de acesso.'
              : 'Redefinição segura de senha.'}
          </h1>
          <p className="text-xs leading-relaxed text-white/75">
            {isFirstLogin
              ? 'Sua conta foi criada com uma senha provisória pelo administrador. Escolha agora sua senha definitiva para continuar.'
              : 'Crie uma nova senha para voltar a acessar o Livro Digital da 349 CT Academia.'}
          </p>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#362569] dark:bg-[#E4FE43]" />
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#362569] dark:text-[#E4FE43]">
              349 CT Academia
            </span>
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleDark}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E4E1F0] dark:border-[#302458] bg-white dark:bg-[#1B1336] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#241A47] transition-colors cursor-pointer"
            >
              {dark ? <Sun className="w-3.5 h-3.5 text-[#E4FE43]" /> : <Moon className="w-3.5 h-3.5 text-[#362569]" />}
              <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E4E1F0] dark:border-[#302458] bg-white dark:bg-[#1B1336] hover:bg-slate-50 dark:hover:bg-[#241A47] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            )}
          </div>
        </div>

        <div className="w-full max-w-md mx-auto my-8 space-y-5">
          <div className="lg:hidden relative h-28 rounded-2xl overflow-hidden bg-[#362569] border border-[#493485]/40">
            <img
              src="/assets/349ct-logo.webp"
              alt="349 CT Academia"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-full h-full object-cover object-center"
            />
          </div>

          <div className="bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#302458] rounded-2xl p-8 shadow-sm shadow-[#362569]/5">
            <div className="mb-6">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#4E3596] dark:text-[#E4FE43] mb-1.5">
                {isFirstLogin ? 'Primeiro acesso identificado' : 'Recuperação de acesso'}
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {isFirstLogin ? 'Criar sua senha definitiva' : 'Redefinir senha'}
              </h2>
              {(userName || userEmail) && (
                <p className="text-xs text-slate-500 dark:text-slate-300/75 mt-1.5">
                  Conta: <span className="font-medium text-slate-800 dark:text-white">{userName || userEmail}</span>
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
                    className="w-full py-3 px-4 rounded-xl bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Ir para o login
                  </button>
                )}
              </div>
            ) : (
              <>
                {error && (
                  <div className="mb-5 p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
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
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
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
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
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

        <div className="text-center text-xs text-slate-500 dark:text-slate-400/80">
          349 CT Academia · Livro Digital de Passagem de Serviço
        </div>
      </div>
    </div>
  );
}
