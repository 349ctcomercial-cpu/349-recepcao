import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ResetPasswordScreen } from './components/ResetPasswordScreen';
import { AchadosPerdidosView } from './components/views/AchadosPerdidosView';
import { AdminView } from './components/views/AdminView';
import { AuditoriaView } from './components/views/AuditoriaView';
import { ChecklistView } from './components/views/ChecklistView';
import { CustomPageView } from './components/views/CustomPageView';
import { DashboardView } from './components/views/DashboardView';
import { FinanceiroView } from './components/views/FinanceiroView';
import { HistoricoView } from './components/views/HistoricoView';
import { OcorrenciasView } from './components/views/OcorrenciasView';
import { PassagemView } from './components/views/PassagemView';
import { PerfilView } from './components/views/PerfilView';
import { RelatoriosView } from './components/views/RelatoriosView';
import { TurnoView } from './components/views/TurnoView';
import { apiRequest, getAuthToken, setAuthToken, setCurrentTerminal } from './lib/api';
import { getSavedTerminal } from './lib/drafts';
import { formatBRL, formatDateBR } from './lib/format';
import { hasPerm } from './lib/permissions';
import { supabase } from './lib/supabase';
import type {
  AppStatePayload,
  FocusTarget,
  NotificacaoUrgente,
  UsuarioPublico,
  ViewRoute,
} from './types/domain';

function isRecoveryUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const { pathname, hash, search } = window.location;
  if (pathname === '/redefinir-senha') return true;
  if (hash.includes('type=recovery')) return true;
  if (new URLSearchParams(search).get('type') === 'recovery') return true;
  return false;
}

export default function App() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('livro_digital_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [session, setSession] = useState<{
    token: string;
    usuario: UsuarioPublico;
    terminal: string;
  } | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isRecoveryFlow, setIsRecoveryFlow] = useState<boolean>(isRecoveryUrl);
  const [recoveryEmail, setRecoveryEmail] = useState<string | undefined>(undefined);
  const isRecoveryRef = useRef<boolean>(isRecoveryFlow);
  isRecoveryRef.current = isRecoveryFlow;

  const [state, setState] = useState<AppStatePayload | null>(null);
  const [route, setRoute] = useState<ViewRoute>('dashboard');
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [selectedTurnoId, setSelectedTurnoId] = useState<number | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const refreshingRef = useRef(false);
  const refreshPendingRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('livro_digital_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  // Apply Admin-configured accent palette & compact layout cleanly
  useEffect(() => {
    const root = document.documentElement;
    const accent = state?.personalizacoes?.tema_destaque || 'roxo349';
    if (accent === 'roxo349') root.removeAttribute('data-accent');
    else root.setAttribute('data-accent', accent);
    if (state?.personalizacoes?.compactar_layout) {
      root.setAttribute('data-compact', 'true');
    } else {
      root.removeAttribute('data-compact');
    }
  }, [state?.personalizacoes?.tema_destaque, state?.personalizacoes?.compactar_layout]);

  // Restore Supabase session & subscribe to token refreshes
  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false);
      return;
    }
    let mounted = true;
    const savedTerminal = getSavedTerminal();
    setCurrentTerminal(savedTerminal);

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted || !data.session) return;
        setAuthToken(data.session.access_token);
        if (isRecoveryRef.current) {
          setRecoveryEmail(data.session.user?.email || undefined);
          return;
        }
        try {
          const me = await apiRequest<{ usuario: UsuarioPublico; terminal: string }>(
            '/api/auth/me'
          );
          if (mounted && !isRecoveryRef.current) {
            setSession({
              token: data.session.access_token,
              usuario: me.usuario,
              terminal: me.terminal || savedTerminal,
            });
          }
        } catch {
          setAuthToken(null);
        }
      })
      .finally(() => {
        if (mounted) setCheckingSession(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        isRecoveryRef.current = true;
        setIsRecoveryFlow(true);
        setRecoveryEmail(newSession?.user?.email || undefined);
        setAuthToken(newSession?.access_token || null);
        setCheckingSession(false);
        return;
      }
      if (event === 'SIGNED_IN' && isRecoveryRef.current) {
        setRecoveryEmail(newSession?.user?.email || undefined);
        setAuthToken(newSession?.access_token || null);
        setCheckingSession(false);
        return;
      }
      if (event === 'SIGNED_OUT' || !newSession) {
        setAuthToken(null);
        setSession(null);
        setState(null);
        return;
      }
      if (event === 'TOKEN_REFRESHED') {
        setAuthToken(newSession.access_token);
        setSession((prev) => (prev ? { ...prev, token: newSession.access_token } : prev));
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const refreshState = useCallback(async () => {
    if (!getAuthToken()) return;
    if (refreshingRef.current) {
      refreshPendingRef.current = true;
      return;
    }
    refreshingRef.current = true;
    try {
      const data = await apiRequest<AppStatePayload>('/api/state');
      setState(data);
      setSelectedTurnoId((prev) => {
        if (prev && data.turnos.some((t) => t.id === prev)) return prev;
        const openShift = data.turnos.find((t) => t.status !== 'ENCERRADO');
        return openShift?.id ?? null;
      });
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'status' in err &&
        (err as { status: number }).status === 401
      ) {
        await supabase?.auth.signOut().catch(() => undefined);
        setAuthToken(null);
        setSession(null);
        setState(null);
      }
    } finally {
      refreshingRef.current = false;
      if (refreshPendingRef.current) {
        refreshPendingRef.current = false;
        void refreshState();
      }
    }
  }, []);

  // Live sync via both Supabase Realtime broadcast channel and optional WebSocket (/ws)
  useEffect(() => {
    if (!session) return;
    void refreshState();

    // 1. Supabase Realtime Broadcast (works seamlessly on Vercel)
    const rtChannel = supabase
      ? supabase
          .channel('livro-digital-sync')
          .on('broadcast', { event: 'sync' }, () => {
            void refreshState();
          })
          .subscribe((status) => {
            setRealtimeConnected(status === 'SUBSCRIBED');
          })
      : null;

    // 2. WebSocket presence + instant sync (active when running Node server.ts; gracefully caps retries on serverless hosts)
    let ws: WebSocket | null = null;
    let closedByEffect = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (closedByEffect || attempt >= 3) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onopen = () => {
        attempt = 0;
        ws?.send(
          JSON.stringify({
            type: 'auth',
            token: session.token,
            terminal: session.terminal,
          })
        );
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            terminais?: AppStatePayload['terminais_conectados'];
          };
          if (msg.type === 'auth:ok') {
            setWsConnected(true);
            if (msg.terminais) {
              setState((prev) => (prev ? { ...prev, terminais_conectados: msg.terminais! } : prev));
            }
          } else if (msg.type === 'presence' && msg.terminais) {
            setState((prev) => (prev ? { ...prev, terminais_conectados: msg.terminais! } : prev));
          } else if (msg.type === 'sync') {
            void refreshState();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (closedByEffect || attempt >= 3) return;
        const delay = Math.min(15_000, 1500 * Math.pow(1.8, attempt));
        attempt++;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    // 3. Keep-alive gentle ping every 10 minutes while logged in
    const keepAliveTimer = window.setInterval(() => {
      void fetch('/api/ping').catch(() => undefined);
    }, 10 * 60 * 1000);

    return () => {
      closedByEffect = true;
      setWsConnected(false);
      setRealtimeConnected(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      window.clearInterval(keepAliveTimer);
      ws?.close();
      if (rtChannel && supabase) {
        void supabase.removeChannel(rtChannel);
      }
    };
  }, [session, refreshState]);

  const handleLogout = useCallback(async () => {
    await supabase?.auth.signOut().catch(() => undefined);
    setAuthToken(null);
    setSession(null);
    setState(null);
    setRoute('dashboard');
  }, []);

  const finishRecoveryFlow = useCallback(async () => {
    await supabase?.auth.signOut().catch(() => undefined);
    setAuthToken(null);
    setSession(null);
    setState(null);
    setRecoveryEmail(undefined);
    isRecoveryRef.current = false;
    setIsRecoveryFlow(false);
    if (window.location.pathname === '/redefinir-senha' || window.location.hash || window.location.search) {
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const turnoAtivo = useMemo(() => {
    if (!state) return null;
    if (selectedTurnoId) {
      const found = state.turnos.find((t) => t.id === selectedTurnoId);
      if (found && found.status !== 'ENCERRADO') return found;
    }
    return state.turnos.find((t) => t.status !== 'ENCERRADO') || null;
  }, [state, selectedTurnoId]);

  const activeShiftLabel = useMemo(() => {
    if (!state || !turnoAtivo) return 'Nenhum turno em andamento';
    const cfg = state.configuracoes_turnos.find((c) => c.id === turnoAtivo.configuracao_id);
    return `Turno ativo: #${turnoAtivo.id} · ${cfg?.nome || ''} · ${formatDateBR(turnoAtivo.data_operacao)}`;
  }, [state, turnoAtivo]);

  const openPendingCount = useMemo(() => {
    if (!state) return 0;
    return state.ocorrencias.filter((o) => o.situacao !== 'RESOLVIDA').length;
  }, [state]);

  const handleOpenFocus = useCallback((target: Omit<FocusTarget, 'nonce'>) => {
    setRoute(target.route);
    setFocusTarget({ ...target, nonce: Date.now() });
  }, []);

  const notificacoesUrgentes = useMemo<NotificacaoUrgente[]>(() => {
    if (!state || !session || session.usuario.perfil !== 'ADMINISTRADOR') return [];
    const list: NotificacaoUrgente[] = [];
    const getNome = (uid: number) =>
      state.usuarios.find((u) => u.id === uid)?.funcionario_nome || `#${uid}`;
    const hasPass = (turnoId: number) =>
      state.passagens_servico.some((p) => p.turno_id === turnoId);

    // 1. CRITICA: Ocorrências críticas em aberto
    for (const o of state.ocorrencias) {
      if (o.gravidade === 'CRITICA' && o.situacao !== 'RESOLVIDA') {
        list.push({
          id: `oc-crit-${o.id}`,
          severidade: 'CRITICA',
          titulo: `Ocorrência crítica: ${o.titulo}`,
          resumo: `${o.categoria} · Turno #${o.turno_id} (ainda em aberto)`,
          route: 'ocorrencias',
          targetTipo: 'ocorrencia',
          targetId: o.id,
        });
      }
    }

    const pers = state.personalizacoes;
    const minCaixaDiff = pers?.valor_minimo_alerta_caixa ?? 0;

    // 2. CRITICA: Turnos encerrados com divergência de caixa relevante
    for (const t of state.turnos) {
      const dif = t.diferenca ?? 0;
      if (t.status === 'ENCERRADO' && dif !== 0 && Math.abs(dif) >= minCaixaDiff) {
        const emPass = hasPass(t.id);
        list.push({
          id: `turno-div-${t.id}`,
          severidade: 'CRITICA',
          titulo: `Divergência de caixa no Turno #${t.id}`,
          resumo: `Diferença de ${formatBRL(dif)} em ${formatDateBR(t.data_operacao)}`,
          route: emPass ? 'passagem' : 'turno',
          targetTipo: emPass ? 'passagem' : 'turno',
          targetId: t.id,
        });
      }
    }

    // 3. CRITICA: Objeções de participantes em fechamentos (apenas não resolvidas)
    for (const [tIdStr, parts] of Object.entries(state.turnos_participantes || {})) {
      const tId = Number(tIdStr);
      const t = state.turnos.find((x) => x.id === tId);
      if (!t) continue;
      for (const pt of parts) {
        if (pt.objecao && !pt.objecao_resolvida_em) {
          const emPass = hasPass(tId);
          list.push({
            id: `part-obj-${tId}-${pt.usuario_id}`,
            severidade: 'CRITICA',
            titulo: `Objeção no fechamento do Turno #${tId}`,
            resumo: `${getNome(pt.usuario_id)}: “${pt.objecao.slice(0, 90)}${pt.objecao.length > 90 ? '...' : ''}”`,
            route: emPass ? 'passagem' : 'turno',
            targetTipo: emPass ? 'passagem' : 'turno',
            targetId: tId,
          });
        }
      }
    }

    // 3b. CRITICA: Contestações / reclamações nos cards de passagem (apenas não resolvidas)
    for (const [tIdStr, interacoes] of Object.entries(state.passagens_interacoes || {})) {
      const tId = Number(tIdStr);
      for (const it of interacoes) {
        if (it.tipo === 'CONTESTACAO' && !it.resolvida_em) {
          list.push({
            id: `pass-contest-${tId}-${it.id}`,
            severidade: 'CRITICA',
            titulo: `Contestação na Passagem do Turno #${tId}`,
            resumo: `${getNome(it.usuario_id)}: “${it.texto.slice(0, 90)}${it.texto.length > 90 ? '...' : ''}”`,
            route: 'passagem',
            targetTipo: 'passagem',
            targetId: tId,
          });
        }
      }
    }

    // 4. ALTA: Ocorrências de alta gravidade em aberto
    for (const o of state.ocorrencias) {
      if (o.gravidade === 'ALTA' && o.situacao !== 'RESOLVIDA') {
        list.push({
          id: `oc-alta-${o.id}`,
          severidade: 'ALTA',
          titulo: `Ocorrência urgente: ${o.titulo}`,
          resumo: `${o.categoria} · Turno #${o.turno_id} (aguardando solução)`,
          route: 'ocorrencias',
          targetTipo: 'ocorrencia',
          targetId: o.id,
        });
      }
    }

    // 5. ALTA: Passagens recebidas com ressalvas (apenas não resolvidas)
    for (const p of state.passagens_servico) {
      const ressResolvida = Boolean(state.ressalvas_resolvidas?.[String(p.turno_id)]);
      if (p.status === 'RECEBIDA_COM_RESSALVAS' && !ressResolvida) {
        list.push({
          id: `pass-ress-${p.id}`,
          severidade: 'ALTA',
          titulo: `Passagem do Turno #${p.turno_id} com ressalvas`,
          resumo: p.ressalvas ? p.ressalvas.slice(0, 100) : 'Conferir observações registradas.',
          route: 'passagem',
          targetTipo: 'passagem',
          targetId: p.turno_id,
        });
      }
    }

    // Optional ATENCAO alerts controlled by Admin Personalizações (OFF by default to keep bell focused)
    if (pers?.alertar_abertura_diferenca) {
      for (const t of state.turnos) {
        if (t.observacoes?.includes('[Abertura com diferença]')) {
          list.push({
            id: `turno-ab-div-${t.id}`,
            severidade: 'ATENCAO',
            titulo: `Abertura com valor diferente (Turno #${t.id})`,
            resumo: `${formatDateBR(t.data_operacao)} · Recebido ${formatBRL(t.valor_inicial)}`,
            route: 'turno',
            targetTipo: 'turno',
            targetId: t.id,
          });
        }
      }
    }

    if (pers?.alertar_checklist_recorrente) {
      const recentTurnos = state.turnos.slice(0, 5).map((t) => t.id);
      const recCounts = new Map<number, number>();
      for (const tId of recentTurnos) {
        const itens = new Set(
          state.registros_checklist
            .filter((r) => r.turno_id === tId && r.status === 'COM_NOVIDADE')
            .map((r) => r.item_id)
        );
        for (const itemId of itens) {
          recCounts.set(itemId, (recCounts.get(itemId) || 0) + 1);
        }
      }
      for (const [itemId, count] of recCounts.entries()) {
        if (count >= 2) {
          const nomeItem = state.itens_checklist.find((i) => i.id === itemId)?.nome || `#${itemId}`;
          list.push({
            id: `chk-rec-${itemId}`,
            severidade: 'ATENCAO',
            titulo: `Item recorrente: ${nomeItem}`,
            resumo: `Com novidade em ${count} dos últimos ${recentTurnos.length} turnos`,
            route: 'checklist',
            targetTipo: 'checklist',
            targetId: itemId,
          });
        }
      }
    }

    const rank: Record<NotificacaoUrgente['severidade'], number> = {
      CRITICA: 0,
      ALTA: 1,
      ATENCAO: 2,
    };
    return list.sort((a, b) => rank[a.severidade] - rank[b.severidade]);
  }, [state, session]);

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F5FA] dark:bg-[#120C26] text-sm text-[#4E3596] dark:text-[#E4FE43] font-medium">
        Carregando 349 CT Academia...
      </div>
    );
  }

  if (isRecoveryFlow) {
    return (
      <ResetPasswordScreen
        mode="recovery"
        userEmail={recoveryEmail}
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
        onCompleted={() => void finishRecoveryFlow()}
        onCancel={() => void finishRecoveryFlow()}
      />
    );
  }

  if (!session) {
    return (
      <AuthScreen
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
        onAuthenticated={(payload) => setSession(payload)}
      />
    );
  }

  if (session.usuario.primeiro_acesso) {
    return (
      <ResetPasswordScreen
        mode="first-login"
        userName={session.usuario.funcionario_nome}
        userEmail={session.usuario.email}
        dark={dark}
        onToggleDark={() => setDark((d) => !d)}
        onCompleted={() => {
          setSession((prev) =>
            prev ? { ...prev, usuario: { ...prev.usuario, primeiro_acesso: false } } : prev
          );
          notify('Senha pessoal definida com sucesso!', 'ok');
        }}
        onCancel={() => void handleLogout()}
      />
    );
  }

  return (
    <AppShell
      estabelecimento={state?.estabelecimento || 'Livro Digital de Passagem de Serviço'}
      usuario={session.usuario}
      terminal={session.terminal}
      route={route}
      onNavigate={setRoute}
      dark={dark}
      onToggleDark={() => setDark((d) => !d)}
      wsConnected={wsConnected || realtimeConnected}
      online={online}
      onLogout={() => void handleLogout()}
      openPendingCount={openPendingCount}
      activeShiftLabel={activeShiftLabel}
      notificacoes={notificacoesUrgentes}
      personalizacoes={state?.personalizacoes}
      onSelectNotificacao={(n) =>
        handleOpenFocus({ route: n.route, tipo: n.targetTipo, id: n.targetId })
      }
    >
      {!state ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Carregando informações da academia...
        </div>
      ) : (
        <>
          {route === 'dashboard' && (
            <DashboardView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onNavigate={setRoute}
              onOpenFocus={handleOpenFocus}
            />
          )}
          {route === 'turno' && (
            <TurnoView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onSelectTurno={setSelectedTurnoId}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
              focusTarget={focusTarget}
              onOpenFocus={handleOpenFocus}
            />
          )}
          {route === 'checklist' && (
            <ChecklistView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
              focusTarget={focusTarget}
            />
          )}
          {route === 'financeiro' && (
            <FinanceiroView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
            />
          )}
          {route === 'ocorrencias' && (
            <OcorrenciasView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
              focusTarget={focusTarget}
            />
          )}
          {route === 'passagem' && (
            <PassagemView
              state={state}
              usuario={session.usuario}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
              focusTarget={focusTarget}
            />
          )}
          {route === 'achados' && (
            <AchadosPerdidosView
              state={state}
              usuario={session.usuario}
              turnoAtivo={turnoAtivo}
              onRefresh={refreshState}
              onNotify={notify}
            />
          )}
          {route === 'historico' && hasPerm(session.usuario, state.personalizacoes, 'ver_historico') && (
            <HistoricoView state={state} />
          )}
          {route === 'relatorios' && hasPerm(session.usuario, state.personalizacoes, 'ver_relatorios') && (
            <RelatoriosView
              state={state}
              emitidoPor={session.usuario.funcionario_nome}
              onNotify={notify}
            />
          )}
          {route === 'auditoria' && hasPerm(session.usuario, state.personalizacoes, 'ver_auditoria') && (
            <AuditoriaView state={state} />
          )}
          {route === 'admin' && session.usuario.perfil === 'ADMINISTRADOR' && (
            <AdminView
              state={state}
              currentUserId={session.usuario.id}
              onRefresh={refreshState}
              onNotify={notify}
              onNavigate={setRoute}
            />
          )}
          {route === 'perfil' && (
            <PerfilView
              usuario={session.usuario}
              onUpdatedUsuario={(updated) =>
                setSession((prev) => (prev ? { ...prev, usuario: updated } : prev))
              }
              onRefresh={refreshState}
              onNotify={notify}
            />
          )}
          {route.startsWith('custom:') && (() => {
            const pageId = route.slice('custom:'.length);
            const pg = state.personalizacoes?.paginas_customizadas?.find((p) => p.id === pageId);
            if (!pg) {
              return (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Esta página foi removida ou não está mais disponível.
                </div>
              );
            }
            return <CustomPageView pagina={pg} onRefresh={refreshState} onNotify={notify} />;
          })()}
        </>
      )}

      {toast && (
        <div
          className={`no-print fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border text-xs font-medium shadow-lg transition-opacity ${
            toast.type === 'ok'
              ? 'bg-[#362569] border-[#4E3596] text-white'
              : 'bg-red-800 border-red-700 text-white'
          }`}
          role="status"
        >
          {toast.msg}
        </div>
      )}
    </AppShell>
  );
}
