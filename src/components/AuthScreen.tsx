import { ArrowLeft, CheckCircle2, Database, Lock, Mail, Monitor, Moon, Sun } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest, setAuthToken, setCurrentTerminal } from '../lib/api';
import { getSavedTerminal, saveTerminal } from '../lib/drafts';
import { isSupabaseClientConfigured, supabase } from '../lib/supabase';
import type { UsuarioPublico } from '../types/domain';

interface AuthScreenProps {
  dark: boolean;
  onToggleDark: () => void;
  onAuthenticated: (payload: { token: string; usuario: UsuarioPublico; terminal: string }) => void;
}

export function AuthScreen({ dark, onToggleDark, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [terminal, setTerminal] = useState(getSavedTerminal);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ supabaseConfigured: boolean }>('/api/status')
      .then((res) => {
        if (active) setServerReady(res.supabaseConfigured);
      })
      .catch(() => {
        if (active) setServerReady(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!supabase) {
      setError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ambiente.');
      return;
    }

    const cleanTerminal = terminal.trim() || 'RECEPÇÃO 01';
    saveTerminal(cleanTerminal);
    setCurrentTerminal(cleanTerminal);
    setSubmitting(true);

    try {
      const { data, error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: senha,
      });
      if (authErr || !data.session) {
        setError(authErr?.message || 'E-mail ou senha inválidos.');
        return;
      }

      setAuthToken(data.session.access_token);
      const me = await apiRequest<{ usuario: UsuarioPublico; terminal: string }>('/api/auth/me');
      onAuthenticated({
        token: data.session.access_token,
        usuario: me.usuario,
        terminal: me.terminal || cleanTerminal,
      });
    } catch (err) {
      await supabase.auth.signOut().catch(() => undefined);
      setAuthToken(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Usuário autenticado, mas não vinculado ou inativo na tabela usuarios.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!supabase) {
      setError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ambiente.');
      return;
    }
    const targetEmail = resetEmail.trim();
    if (!targetEmail) {
      setError('Informe o e-mail cadastrado.');
      return;
    }
    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}/redefinir-senha`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo,
      });
      if (resetErr) {
        throw new Error(resetErr.message || 'Não foi possível enviar o link de redefinição.');
      }
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao solicitar redefinição de senha.');
    } finally {
      setSubmitting(false);
    }
  }

  const configured = isSupabaseClientConfigured && serverReady !== false;

  return (
    <div className="min-h-screen flex bg-[#F6F5FA] dark:bg-[#120C26] text-slate-900 dark:text-slate-100">
      {/* Desktop 349 CT Brand Hero Panel */}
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

        <div className="relative z-10 flex items-end justify-between gap-6">
          <div className="max-w-md space-y-2">
            <div className="w-10 h-0.5 bg-[#E4FE43]" />
            <h1 className="text-2xl font-semibold tracking-tight leading-snug text-white text-balance">
              Livro Digital de Passagem de Serviço
            </h1>
            <p className="text-xs leading-relaxed text-white/75">
              Turnos, conferência de caixa, checklist de materiais e registro de ocorrências da recepção em um só lugar.
            </p>
          </div>
          <div className="text-right text-[11px] font-medium tracking-wider uppercase text-white/60 whitespace-nowrap">
            Recepção &amp; Gestão
          </div>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#362569] dark:bg-[#E4FE43]" />
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#362569] dark:text-[#E4FE43]">
              349 CT Academia
            </span>
          </div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E4E1F0] dark:border-[#302458] bg-white dark:bg-[#1B1336] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#241A47] transition-colors cursor-pointer"
          >
            {dark ? <Sun className="w-3.5 h-3.5 text-[#E4FE43]" /> : <Moon className="w-3.5 h-3.5 text-[#362569]" />}
            <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-8 space-y-5">
          {/* Mobile Hero Banner */}
          <div className="lg:hidden relative h-32 rounded-2xl overflow-hidden bg-[#362569] border border-[#493485]/40">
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
                {configured
                  ? mode === 'forgot'
                    ? 'Recuperação de acesso'
                    : 'Acesso restrito · Equipe 349 CT'
                  : 'Conexão pendente'}
              </div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {!configured
                  ? 'Configure o servidor'
                  : mode === 'forgot'
                    ? 'Recuperar senha'
                    : 'Bem-vindo de volta'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-300/75 mt-1.5 leading-relaxed">
                {!configured
                  ? 'Defina as variáveis de ambiente na hospedagem e execute a migração SQL antes de iniciar o uso.'
                  : mode === 'forgot'
                    ? 'Informe seu e-mail cadastrado para receber um link seguro de redefinição de senha.'
                    : 'Entre com seu e-mail e senha para registrar ou acompanhar o turno atual.'}
              </p>
            </div>

            {!configured ? (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Database className="w-4 h-4 text-[#4E3596] dark:text-[#E4FE43]" />
                    <span>Variáveis necessárias (.env / Secrets)</span>
                  </div>
                  <ul className="space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <li>SUPABASE_URL</li>
                    <li>SUPABASE_SERVICE_ROLE_KEY</li>
                    <li>VITE_SUPABASE_URL</li>
                    <li>VITE_SUPABASE_ANON_KEY</li>
                  </ul>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Passos no painel do Supabase
                  </div>
                  <div>1. Execute <code className="font-mono">supabase/migrations/0001_initial_schema.sql</code> no SQL Editor.</div>
                  <div>2. Crie seu usuário em Authentication → Users.</div>
                  <div>3. Execute <code className="font-mono">supabase/seed_first_admin.sql</code> com seu e-mail.</div>
                </div>
              </div>
            ) : mode === 'forgot' ? (
              <div className="space-y-4">
                {error && (
                  <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                {resetSent ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5 leading-relaxed">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Se o e-mail <strong className="font-semibold">{resetEmail.trim()}</strong> estiver
                        cadastrado, enviamos um link de redefinição de senha. Verifique sua caixa de
                        entrada e também o spam.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setResetSent(false);
                        setError(null);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Voltar para o login</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleResetRequest} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        E-mail cadastrado
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="seu.nome@349ct.com"
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Mail className="w-4 h-4" />
                      <span>{submitting ? 'Enviando link...' : 'Enviar link de redefinição'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#362569] dark:hover:text-[#E4FE43] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Voltar ao login</span>
                    </button>
                  </form>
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
                      E-mail de acesso
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu.nome@349ct.com"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                        Senha
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(email);
                          setResetSent(false);
                          setError(null);
                          setMode('forgot');
                        }}
                        className="text-xs font-medium text-[#4E3596] dark:text-[#E4FE43] hover:underline cursor-pointer"
                      >
                        Esqueci minha senha
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      placeholder="Digite sua senha"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                      <Monitor className="w-3.5 h-3.5 text-[#6D55B0] dark:text-[#E4FE43]/80" />
                      <span>Terminal de acesso</span>
                    </label>
                    <input
                      type="text"
                      value={terminal}
                      onChange={(e) => setTerminal(e.target.value)}
                      placeholder="Ex.: RECEPÇÃO 01"
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-[#FAF9FD] dark:bg-[#140E2A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#362569]/25 focus:border-[#4E3596] dark:focus:ring-[#E4FE43]/25 dark:focus:border-[#E4FE43]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#362569] hover:bg-[#2A1C54] dark:bg-[#E4FE43] dark:hover:bg-[#d5f132] text-white dark:text-[#1D123D] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{submitting ? 'Entrando...' : 'Entrar no sistema'}</span>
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
