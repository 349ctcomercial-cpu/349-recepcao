import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CheckSquare,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileBarChart2,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackageSearch,
  Settings,
  ShieldAlert,
  Sun,
  User,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { labelPerfil } from '../lib/format';
import { getTabLabel, hasPerm, isModuleEnabled } from '../lib/permissions';
import { PWAInstallButton } from './PWAInstallButton';
import type {
  ModuloOpcionalKey,
  NotificacaoUrgente,
  PersonalizacoesAdmin,
  UsuarioPublico,
  ViewRoute,
} from '../types/domain';

interface AppShellProps {
  estabelecimento: string;
  usuario: UsuarioPublico;
  terminal: string;
  route: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  dark: boolean;
  onToggleDark: () => void;
  wsConnected: boolean;
  online: boolean;
  onLogout: () => void;
  openPendingCount: number;
  activeShiftLabel: string | null;
  notificacoes?: NotificacaoUrgente[];
  onSelectNotificacao?: (n: NotificacaoUrgente) => void;
  personalizacoes?: PersonalizacoesAdmin | null;
  children: React.ReactNode;
}

interface NavEntry {
  id: ViewRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'operacao' | 'apoio' | 'custom' | 'sistema';
  roles?: Array<'ADMINISTRADOR' | 'GERENCIA' | 'FUNCIONARIO'>;
  modulo?: ModuloOpcionalKey;
}

const BASE_NAV: NavEntry[] = [
  { id: 'dashboard', label: 'Painel principal', icon: LayoutDashboard, group: 'operacao' },
  { id: 'turno', label: 'Identificação do turno', icon: Clock, group: 'operacao' },
  { id: 'checklist', label: 'Checklist de materiais', icon: ClipboardCheck, group: 'operacao', modulo: 'checklist' },
  { id: 'financeiro', label: 'Controle financeiro', icon: Wallet, group: 'operacao', modulo: 'financeiro' },
  { id: 'ocorrencias', label: 'Ocorrências', icon: AlertTriangle, group: 'operacao', modulo: 'ocorrencias' },
  { id: 'passagem', label: 'Passagem de serviço', icon: ArrowLeftRight, group: 'operacao', modulo: 'passagem' },
  { id: 'historico', label: 'Histórico e pesquisa', icon: History, group: 'apoio', modulo: 'historico' },
  { id: 'achados', label: 'Achados e perdidos', icon: PackageSearch, group: 'apoio', modulo: 'achados' },
  { id: 'relatorios', label: 'Relatórios', icon: FileBarChart2, group: 'apoio', modulo: 'relatorios' },
  { id: 'auditoria', label: 'Atividades', icon: ShieldAlert, group: 'sistema' },
  { id: 'admin', label: 'Administração', icon: Settings, group: 'sistema', roles: ['ADMINISTRADOR'] },
  { id: 'perfil', label: 'Meu perfil', icon: User, group: 'sistema' },
];

const DEFAULT_TITLES: Record<string, string> = {
  dashboard: 'Painel principal',
  turno: 'Identificação do turno',
  checklist: 'Checklist de materiais',
  financeiro: 'Controle financeiro',
  ocorrencias: 'Registro de ocorrências',
  passagem: 'Passagem de serviço',
  achados: 'Achados e perdidos',
  historico: 'Histórico e pesquisa',
  relatorios: 'Relatórios e documentos',
  auditoria: 'Histórico de atividades',
  admin: 'Administração',
  perfil: 'Meu perfil',
};

export function AppShell({
  estabelecimento,
  usuario,
  terminal,
  route,
  onNavigate,
  dark,
  onToggleDark,
  wsConnected,
  online,
  onLogout,
  openPendingCount,
  activeShiftLabel,
  notificacoes = [],
  onSelectNotificacao,
  personalizacoes,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const isAdmin = usuario.perfil === 'ADMINISTRADOR';
  const criticasCount = useMemo(
    () => notificacoes.filter((n) => n.severidade === 'CRITICA').length,
    [notificacoes]
  );

  const visibleNav = useMemo(() => {
    const items: NavEntry[] = [];
    for (const item of BASE_NAV) {
      if (item.roles && !item.roles.includes(usuario.perfil)) continue;
      if (item.modulo && !isModuleEnabled(usuario, personalizacoes, item.modulo)) continue;
      if (item.id === 'historico' && !hasPerm(usuario, personalizacoes, 'ver_historico')) continue;
      if (item.id === 'relatorios' && !hasPerm(usuario, personalizacoes, 'ver_relatorios')) continue;
      if (item.id === 'auditoria' && !hasPerm(usuario, personalizacoes, 'ver_auditoria')) continue;
      const label =
        item.id === 'dashboard' || item.id === 'turno' || item.modulo
          ? getTabLabel(
              personalizacoes,
              (item.modulo || item.id) as ModuloOpcionalKey | 'dashboard' | 'turno',
              item.label
            )
          : item.label;
      items.push({ ...item, label });
    }
    const customPages = (personalizacoes?.paginas_customizadas || []).filter(
      (pg) => isAdmin || pg.visivel_para.includes(usuario.perfil)
    );
    for (const pg of customPages) {
      items.push({
        id: `custom:${pg.id}`,
        label: pg.titulo,
        icon:
          pg.tipo === 'LISTA_TAREFAS'
            ? CheckSquare
            : pg.tipo === 'LINK'
              ? ExternalLink
              : FileText,
        group: 'custom',
      });
    }
    return items;
  }, [usuario, personalizacoes, isAdmin]);

  const groupedNav = useMemo(() => {
    const groups: Array<{ key: NavEntry['group']; title: string; entries: NavEntry[] }> = [
      { key: 'operacao', title: 'Operação', entries: [] },
      { key: 'apoio', title: 'Consulta e apoio', entries: [] },
      { key: 'custom', title: 'Páginas da equipe', entries: [] },
      { key: 'sistema', title: 'Conta e sistema', entries: [] },
    ];
    for (const entry of visibleNav) {
      groups.find((g) => g.key === entry.group)?.entries.push(entry);
    }
    return groups.filter((g) => g.entries.length > 0);
  }, [visibleNav]);

  const currentTitle = useMemo(() => {
    if (route.startsWith('custom:')) {
      const id = route.slice('custom:'.length);
      const found = personalizacoes?.paginas_customizadas?.find((p) => p.id === id);
      return found?.titulo || 'Página';
    }
    if (route === 'dashboard' || route === 'turno') {
      return getTabLabel(personalizacoes, route, DEFAULT_TITLES[route]);
    }
    if (
      route === 'checklist' ||
      route === 'financeiro' ||
      route === 'ocorrencias' ||
      route === 'passagem' ||
      route === 'achados' ||
      route === 'historico' ||
      route === 'relatorios'
    ) {
      return getTabLabel(personalizacoes, route, DEFAULT_TITLES[route]);
    }
    return DEFAULT_TITLES[route] || 'Painel';
  }, [route, personalizacoes]);

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center gap-3 border-b border-[#E4E1F0] dark:border-[#2F2357] shrink-0">
        <div className="w-12 h-8 rounded-lg overflow-hidden bg-[#362569] shrink-0">
          <img
            src="/assets/349ct-logo.webp"
            alt="349 CT"
            loading="eager"
            decoding="sync"
            className="w-full h-full object-cover object-center scale-150"
          />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-[0.06em] text-brand truncate">
            349 CT Academia
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-300/75 truncate">
            {estabelecimento}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {groupedNav.map((group) => (
          <div key={group.key} className="space-y-0.5">
            <div className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {group.title}
            </div>
            {group.entries.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium cursor-pointer ${
                    active
                      ? 'nav-active-brand font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'ocorrencias' && openPendingCount > 0 && (
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        active ? 'opacity-90' : 'text-amber-700 dark:text-amber-400 font-semibold'
                      }`}
                    >
                      {openPendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-[#E4E1F0] dark:border-[#2F2357] shrink-0 space-y-2.5">
        <PWAInstallButton />
        <button
          type="button"
          onClick={() => {
            onNavigate('perfil');
            setMobileOpen(false);
          }}
          className="w-full text-left text-xs p-2 -mx-2 rounded-xl hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
          title="Editar nome, e-mail e senha"
        >
          <div className="font-semibold text-slate-900 dark:text-white truncate">
            {usuario.funcionario_nome}
          </div>
          <div className="text-slate-500 dark:text-slate-300/75 mt-0.5 flex items-center gap-1.5">
            <span>{labelPerfil(usuario.perfil)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{terminal}</span>
          </div>
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Encerrar sessão</span>
        </button>
      </div>
    </div>
  );

  const isConnected = online && wsConnected;

  return (
    <div className="min-h-screen flex bg-[#F6F5FA] dark:bg-[#120C26] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#1B1336] border-r border-[#E4E1F0] dark:border-[#2F2357] z-20">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#120C26]/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#1B1336] h-full border-r border-[#E4E1F0] dark:border-[#2F2357] z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-md text-slate-500 hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
              aria-label="Fechar menu"
            >
              <X className="w-4 h-4" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-10 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#1B1336]/95 backdrop-blur-md border-b border-[#E4E1F0] dark:border-[#2F2357] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                {currentTitle}
              </h1>
              {activeShiftLabel && (
                <div className="text-[11px] text-slate-500 dark:text-slate-300/75 truncate tabular-nums">
                  {activeShiftLabel}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`hidden sm:flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                isConnected
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
              title={
                isConnected
                  ? 'Sincronização em tempo real ativa'
                  : 'Reconectando ao servidor — dados digitados são preservados localmente'
              }
            >
              {isConnected ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span>{isConnected ? 'Sincronizado' : 'Sem conexão'}</span>
            </div>

            {isAdmin && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative p-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] text-brand hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
                  aria-label="Notificações urgentes"
                  title="Alertas e notificações urgentes (Admin)"
                >
                  <Bell className="w-4 h-4" />
                  {notificacoes.length > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white tabular-nums ${
                        criticasCount > 0 ? 'bg-red-600' : 'bg-amber-600'
                      }`}
                    >
                      {notificacoes.length > 99 ? '99+' : notificacoes.length}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-[340px] max-w-[90vw] bg-white dark:bg-[#1B1336] border border-[#E4E1F0] dark:border-[#2F2357] rounded-2xl shadow-xl overflow-hidden z-40">
                    <div className="px-4 py-3 border-b border-[#E4E1F0] dark:border-[#2F2357] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          Alertas urgentes ({notificacoes.length})
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Clique em um item para abrir direto
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="p-1 rounded-lg hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] text-slate-400 cursor-pointer"
                        aria-label="Fechar notificações"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-[#EEEBF6] dark:divide-[#281E4A]">
                      {notificacoes.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          Nenhum alerta urgente no momento. Tudo em ordem!
                        </div>
                      ) : (
                        notificacoes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onSelectNotificacao?.(n);
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-[#F7F5FC] dark:hover:bg-[#241A47] cursor-pointer space-y-1"
                          >
                            <div className="text-[11px] font-semibold">
                              <span
                                className={
                                  n.severidade === 'CRITICA'
                                    ? 'text-red-700 dark:text-red-400'
                                    : n.severidade === 'ALTA'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-brand'
                                }
                              >
                                {n.severidade === 'CRITICA'
                                  ? 'Crítico'
                                  : n.severidade === 'ALTA'
                                    ? 'Urgente'
                                    : 'Atenção'}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                              {n.titulo}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                              {n.resumo}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-xl border border-[#DFDCEB] dark:border-[#372866] bg-white dark:bg-[#140E2A] text-brand hover:bg-[#F2EFFB] dark:hover:bg-[#261B4B] cursor-pointer"
              aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={dark ? 'Modo claro' : 'Modo escuro'}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {!isConnected && (
          <div className="no-print px-4 sm:px-6 py-2.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Conexão em tempo real interrompida. Os rascunhos digitados permanecem salvos
              localmente, mas movimentações financeiras e encerramentos só são efetivados após
              confirmação do servidor.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
