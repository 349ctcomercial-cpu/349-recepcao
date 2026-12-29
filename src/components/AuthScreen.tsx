import { ArrowLeft, BookOpenCheck, CheckCircle2, Database, Lock, Mail, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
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
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <div className="hidden lg:flex lg:w-[46%] flex-col justify-between bg-[#0F172A] text-white p-12 border-r border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center">
            <BookOpenCheck className="w-5 h-5 text-white" />
          </div>
          <span className="text-base font-semibold tracking-tight">
            Livro Digital de Passagem de Serviço
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-semibold tracking-tight leading-tight text-balance">
            Infraestrutura em nuvem conectada ao Supabase.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Autenticação via Supabase Auth, persistência em PostgreSQL com RLS ativado, Storage
            privado para anexos e sincronização em tempo real entre desktop Windows e web.
          </p>

          <div className="pt-6 border-t border-slate-800 grid grid-cols-2 gap-6 text-xs text-slate-300">
            <div>
              <div className="font-semibold text-white mb-1">Chave protegida</div>
              <div className="text-slate-400">
                A chave service_role permanece exclusivamente no backend Node.js.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white mb-1">Caixa transacional</div>
              <div className="text-slate-400">
                Validação no servidor, idempotência por UUID e triggers imutáveis no PostgreSQL.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-slate-300 shrink-0" />
          <span>Supabase Auth · PostgreSQL RLS · Realtime</span>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex lg:hidden items-center gap-2.5">
            <BookOpenCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <span className="text-sm font-semibold">Livro Digital</span>
          </div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={onToggleDark}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{dark ? 'Modo claro' : 'Modo escuro'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-8">
            <div className="mb-6">
              <div className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">
                {configured
                  ? mode === 'forgot'
                    ? 'Recuperação de acesso'
                    : 'Supabase Auth'
                  : 'Conexão pendente'}
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {!configured
                  ? 'Configure as variáveis do Supabase'
                  : mode === 'forgot'
                    ? 'Recuperar senha'
                    : 'Entrar no Livro Digital'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                {!configured
                  ? 'Defina as variáveis de ambiente na hospedagem e execute a migração SQL antes de iniciar o uso.'
                  : mode === 'forgot'
                    ? 'Informe o e-mail cadastrado para receber um link seguro de redefinição de senha.'
                    : 'Acesse com o e-mail e senha cadastrados no Supabase Auth.'}
              </p>
            </div>

            {!configured ? (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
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
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Voltar para o login</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleResetRequest} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        E-mail cadastrado
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="voce@empresa.com"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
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
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
                  <div className="mb-5 p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      E-mail
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="voce@empresa.com"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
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
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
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
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      <Monitor className="w-3.5 h-3.5 text-slate-400" />
                      <span>Identificação deste terminal</span>
                    </label>
                    <input
                      type="text"
                      value={terminal}
                      onChange={(e) => setTerminal(e.target.value)}
                      placeholder="Ex.: RECEPÇÃO 01"
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F172A] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{submitting ? 'Autenticando...' : 'Entrar com Supabase'}</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        <div className="text-center text-xs text-slate-500 dark:text-slate-400">
          Autenticação centralizada no Supabase · Padrão DD/MM/AAAA · Moeda R$
        </div>
      </div>
    </div>
  );
}
