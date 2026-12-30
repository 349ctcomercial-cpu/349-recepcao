import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import {
  STORAGE_BUCKET,
  getSupabaseAdmin,
  isSupabaseAdminConfigured,
} from './supabase.ts';

export type Perfil = 'ADMINISTRADOR' | 'GERENCIA' | 'FUNCIONARIO';

export interface UsuarioDb {
  id: number;
  funcionario_id: number;
  auth_id: string | null;
  login: string;
  perfil: Perfil;
  ativo: boolean;
  primeiro_acesso?: boolean;
  excluido_em?: string | null;
}

export interface AuthContext {
  usuario: UsuarioDb;
  funcionarioNome: string;
  email?: string;
  primeiroAcesso: boolean;
  terminal: string;
  token: string;
}

interface AuthRequest extends express.Request {
  auth?: AuthContext;
}

export interface ConnectedTerminalInfo {
  terminal: string;
  usuario_login: string;
  usuario_nome: string;
  perfil: Perfil;
  conectado_em: string;
}

const MAX_IMAGE_UPLOAD_BYTES = 350 * 1024;
const MAX_PDF_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_UPLOAD_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

/**
 * Strips extra whitespace, repeated blank lines, and zero-width characters
 * so every text stored in Supabase stays clean and minimal on free-tier storage.
 */
function compactText(raw: string | null | undefined, maxLen: number): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function compactNullableText(raw: string | null | undefined, maxLen: number): string | null {
  const cleaned = compactText(raw, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Compacts audit JSONB payloads by removing null/empty fields and truncating
 * verbose strings so the auditoria table does not bloat the free database.
 */
function compactAuditPayload(
  obj: Record<string, unknown> | null,
  depth = 0
): Record<string, unknown> | null {
  if (!obj || depth > 2) return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === null || val === undefined || val === '') continue;
    if (typeof val === 'string') {
      const cleaned = compactText(val, 220);
      if (cleaned) out[key] = cleaned;
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      out[key] = val;
    } else if (Array.isArray(val)) {
      if (val.length > 0) {
        out[key] = val.slice(0, 12).map((item) =>
          typeof item === 'string'
            ? compactText(item, 80)
            : typeof item === 'number' || typeof item === 'boolean'
              ? item
              : '[obj]'
        );
      }
    } else if (typeof val === 'object') {
      const nested = compactAuditPayload(val as Record<string, unknown>, depth + 1);
      if (nested && Object.keys(nested).length > 0) out[key] = nested;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function sanitizeTerminal(raw: unknown): string {
  if (typeof raw !== 'string') return 'WEB';
  return compactText(raw, 60) || 'WEB';
}

function isMissingColumn(
  err: { code?: string; message?: string } | null | undefined,
  colName: string
): boolean {
  if (!err) return false;
  const regex = new RegExp(`\\b${colName}\\b`, 'i');
  return (
    regex.test(err.message || '') &&
    (err.code === '42703' || err.code === 'PGRST204' || /column|schema cache/i.test(err.message || ''))
  );
}

function isMissingPrimeiroAcessoCol(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /primeiro_acesso/i.test(err.message || '')
  );
}

function isMissingExcluidoCol(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /excluido_em/i.test(err.message || '')
  );
}

export type ResolveAuthResult =
  | { ok: true; auth: AuthContext }
  | { ok: false; status: number; error: string };

export async function resolveSupabaseAuth(
  token: string,
  terminalHeader: unknown
): Promise<ResolveAuthResult> {
  if (!token || !isSupabaseAdminConfigured) {
    return { ok: false, status: 401, error: 'Sessão ausente ou Supabase não configurado no servidor.' };
  }
  const sb = getSupabaseAdmin();
  const { data: userData, error: userErr } = await sb.auth.getUser(token);
  if (userErr || !userData?.user) {
    console.error('[Auth] getUser falhou:', userErr?.message);
    return {
      ok: false,
      status: 401,
      error: `Sessão não validada pelo servidor (${userErr?.message || 'token inválido'}). Verifique se SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY pertencem ao mesmo projeto do frontend.`,
    };
  }

  let usuario: UsuarioDb | null = null;
  let uErr: { code?: string; message?: string } | null = null;

  const firstQuery = await sb
    .from('usuarios')
    .select('id, funcionario_id, auth_id, login, perfil, ativo, primeiro_acesso')
    .eq('auth_id', userData.user.id)
    .maybeSingle();

  if (isMissingPrimeiroAcessoCol(firstQuery.error)) {
    const fallbackQuery = await sb
      .from('usuarios')
      .select('id, funcionario_id, auth_id, login, perfil, ativo')
      .eq('auth_id', userData.user.id)
      .maybeSingle();
    usuario = fallbackQuery.data as UsuarioDb | null;
    uErr = fallbackQuery.error;
  } else {
    usuario = firstQuery.data as UsuarioDb | null;
    uErr = firstQuery.error;
  }

  if (uErr) {
    console.error('[Auth] Consulta usuarios falhou:', uErr.code, uErr.message);
    if (uErr.code === '42501') {
      return {
        ok: false,
        status: 500,
        error: `Permissão negada no PostgreSQL para service_role (${uErr.message}). Execute no SQL Editor do Supabase: GRANT USAGE ON SCHEMA public TO service_role; GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role; GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;`,
      };
    }
    return {
      ok: false,
      status: 500,
      error: `Erro ao consultar tabela usuarios no Supabase: ${uErr.message}.`,
    };
  }

  if (!usuario) {
    return {
      ok: false,
      status: 403,
      error: `Conta autenticada (${userData.user.email || userData.user.id}), mas ainda não vinculada na tabela usuarios. Execute supabase/seed_first_admin.sql no SQL Editor do Supabase.`,
    };
  }

  if (!usuario.ativo) {
    return {
      ok: false,
      status: 403,
      error: 'Usuário vinculado, porém está marcado como inativo na tabela usuarios.',
    };
  }

  const { data: func } = await sb
    .from('funcionarios')
    .select('nome')
    .eq('id', usuario.funcionario_id)
    .maybeSingle();

  const metaFirstLogin = Boolean(userData.user.user_metadata?.deve_trocar_senha);
  const primeiroAcesso = Boolean(metaFirstLogin || usuario.primeiro_acesso);

  return {
    ok: true,
    auth: {
      usuario,
      funcionarioNome: func?.nome || usuario.login,
      email: userData.user.email || undefined,
      primeiroAcesso,
      terminal: sanitizeTerminal(terminalHeader),
      token,
    },
  };
}

async function appendAudit(params: {
  tabela: string;
  operacao: string;
  anterior: Record<string, unknown> | null;
  novo: Record<string, unknown> | null;
  usuario_id: number | null;
  usuario_login: string | null;
  terminal: string | null;
}) {
  try {
    const sb = getSupabaseAdmin();
    await sb.from('auditoria').insert({
      tabela: params.tabela,
      operacao: params.operacao,
      anterior: compactAuditPayload(params.anterior),
      novo: compactAuditPayload(params.novo),
      usuario_id: params.usuario_id,
      usuario_login: params.usuario_login,
      terminal: params.terminal,
    });
  } catch (err) {
    console.error('[Audit Insert Error]', err);
  }
}

async function calcularResumoTurno(turnoId: number) {
  const sb = getSupabaseAdmin();
  const { data: turno, error: tErr } = await sb
    .from('turnos')
    .select('id, valor_inicial, status')
    .eq('id', turnoId)
    .single();
  if (tErr || !turno) return null;

  const { data: movs, error: mErr } = await sb
    .from('movimentacoes_financeiras')
    .select('tipo, valor')
    .eq('turno_id', turnoId);
  if (mErr) throw new Error('Erro ao calcular saldo do turno.');

  let entradas = 0;
  let vendas_planos = 0;
  let retiradas = 0;
  let ajustes = 0;
  for (const m of movs || []) {
    const val = Number(m.valor);
    if (m.tipo === 'ENTRADA') entradas += val;
    else if (m.tipo === 'VENDA_PLANO') vendas_planos += val;
    else if (m.tipo === 'RETIRADA') retiradas += val;
    else if (m.tipo === 'AJUSTE') ajustes += val;
  }
  const valor_inicial = Number(turno.valor_inicial);
  const saldo_esperado = valor_inicial + entradas + vendas_planos - retiradas + ajustes;
  return {
    turnoStatus: turno.status as string,
    valor_inicial,
    entradas,
    vendas_planos,
    retiradas,
    ajustes,
    saldo_esperado,
  };
}

function handleError(res: express.Response, err: unknown): void {
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: err.issues[0]?.message || 'Dados inválidos.' });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Erro interno do servidor.';
  if (msg.startsWith('CONFLICT:')) {
    res.status(409).json({ error: msg.slice(9).trim() });
    return;
  }
  if (msg.startsWith('BAD_REQUEST:')) {
    res.status(400).json({ error: msg.slice(12).trim() });
    return;
  }
  if (msg.startsWith('FORBIDDEN:')) {
    res.status(403).json({ error: msg.slice(10).trim() });
    return;
  }
  if (msg.startsWith('NOT_FOUND:')) {
    res.status(404).json({ error: msg.slice(10).trim() });
    return;
  }
  console.error('[API Error]', err);
  res.status(500).json({ error: msg });
}

function mapPgError(error: { code?: string; message?: string }, fallback: string): Error {
  if (error?.code === '23505') return new Error(`CONFLICT: ${fallback} (registro duplicado).`);
  if (error?.code === '23514') return new Error(`BAD_REQUEST: ${error.message || fallback}`);
  if (error?.code === '42501') {
    return new Error(
      `Permissão negada no PostgreSQL para service_role (${error.message || fallback}). Execute os comandos GRANT para service_role no SQL Editor do Supabase.`
    );
  }
  if (error?.code === 'P0001') return new Error(`CONFLICT: ${error.message || fallback}`);
  return new Error(error?.message || fallback);
}

export function createApiApp(options?: {
  getConnectedTerminals?: () => ConnectedTerminalInfo[];
  onSyncBroadcast?: (reason: string, extra?: Record<string, unknown>) => void;
}) {
  const getTerminals = options?.getConnectedTerminals || (() => []);
  const onWsSync = options?.onSyncBroadcast;

  async function broadcastSync(reason: string, extra?: Record<string, unknown>) {
    if (onWsSync) onWsSync(reason, extra);
    if (isSupabaseAdminConfigured) {
      try {
        const sb = getSupabaseAdmin();
        const ch = sb.channel('livro-digital-sync');
        await ch.send({
          type: 'broadcast',
          event: 'sync',
          payload: { reason, timestamp: new Date().toISOString(), ...extra },
        });
        await sb.removeChannel(ch);
      } catch {
        // Best-effort realtime broadcast
      }
    }
  }

  async function requireAuth(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ): Promise<void> {
    if (!isSupabaseAdminConfigured) {
      res.status(503).json({
        error:
          'Servidor aguardando configuração das variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Sessão ausente. Faça login com sua conta Supabase.' });
      return;
    }
    const result = await resolveSupabaseAuth(token, req.headers['x-terminal']);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    req.auth = result.auth;
    next();
  }

  function requireRole(...allowed: Perfil[]) {
    return (req: AuthRequest, res: express.Response, next: express.NextFunction): void => {
      if (!req.auth) {
        res.status(401).json({ error: 'Não autenticado.' });
        return;
      }
      if (!allowed.includes(req.auth.usuario.perfil)) {
        res.status(403).json({ error: 'Permissão insuficiente para esta operação.' });
        return;
      }
      next();
    };
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/status', (_req, res) => {
    res.json({ supabaseConfigured: isSupabaseAdminConfigured });
  });

  app.get('/api/ping', async (_req, res) => {
    const timestamp = new Date().toISOString();
    if (!isSupabaseAdminConfigured) {
      res.json({ ok: true, status: 'ativo', db: 'nao_configurado', timestamp });
      return;
    }
    try {
      const sb = getSupabaseAdmin();
      const { error } = await sb.from('configuracoes_sistema').select('chave').limit(1);
      res.json({ ok: !error, status: 'ativo', db: error ? 'erro' : 'ok', timestamp });
    } catch {
      res.json({ ok: false, status: 'ativo', db: 'erro', timestamp });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const { usuario, funcionarioNome, email, primeiroAcesso, terminal } = req.auth!;
    res.json({
      usuario: {
        id: usuario.id,
        funcionario_id: usuario.funcionario_id,
        funcionario_nome: funcionarioNome,
        login: usuario.login,
        email,
        perfil: usuario.perfil,
        ativo: usuario.ativo,
        primeiro_acesso: primeiroAcesso,
      },
      terminal,
    });
  });

  app.patch('/api/auth/perfil', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        nome: z.string().trim().min(2, 'O nome deve ter pelo menos 2 caracteres.').max(120),
        email: z.string().trim().email('Informe um e-mail de login válido.').max(160),
        nova_senha: z.string().min(6, 'A nova senha deve ter no mínimo 6 caracteres.').max(128).optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, funcionarioNome, email: currentEmail, primeiroAcesso, terminal } = req.auth!;
      const sb = getSupabaseAdmin();
      const nextEmail = data.email.toLowerCase();
      const prevEmail = (currentEmail || usuario.login || '').toLowerCase();

      if (!usuario.auth_id) {
        throw new Error('BAD_REQUEST: Esta conta de acesso não está vinculada ao login.');
      }

      const authPatch: { email?: string; email_confirm?: boolean; password?: string } = {};
      const emailChanged = nextEmail !== prevEmail;
      if (emailChanged) {
        authPatch.email = nextEmail;
        authPatch.email_confirm = true;
      }
      if (data.nova_senha) {
        authPatch.password = data.nova_senha;
      }
      if (Object.keys(authPatch).length > 0) {
        const { error: authErr } = await sb.auth.admin.updateUserById(usuario.auth_id, authPatch);
        if (authErr) {
          throw new Error(
            `BAD_REQUEST: ${authErr.message || 'Não foi possível atualizar o e-mail ou senha.'}`
          );
        }
      }

      const { error: funcErr } = await sb
        .from('funcionarios')
        .update({ nome: data.nome })
        .eq('id', usuario.funcionario_id);
      if (funcErr) throw mapPgError(funcErr, 'Erro ao atualizar nome');

      let nextLogin = usuario.login;
      if (emailChanged || usuario.login.includes('@')) {
        const { error: usrErr } = await sb
          .from('usuarios')
          .update({ login: nextEmail })
          .eq('id', usuario.id);
        if (usrErr) throw mapPgError(usrErr, 'Erro ao atualizar e-mail de login');
        nextLogin = nextEmail;
      }

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'ATUALIZAR_PERFIL',
        anterior: { nome: funcionarioNome, login: usuario.login },
        novo: { nome: data.nome, login: nextLogin, senha_alterada: Boolean(data.nova_senha) },
        usuario_id: usuario.id,
        usuario_login: nextLogin,
        terminal,
      });

      await broadcastSync('perfil:atualizado', { usuario_id: usuario.id });
      res.json({
        ok: true,
        mensagem: data.nova_senha
          ? 'Nome, e-mail e senha atualizados com sucesso!'
          : emailChanged
            ? 'Dados atualizados! Use o novo e-mail no próximo acesso.'
            : 'Seus dados foram atualizados com sucesso!',
        usuario: {
          id: usuario.id,
          funcionario_id: usuario.funcionario_id,
          funcionario_nome: data.nome,
          login: nextLogin,
          email: nextEmail,
          perfil: usuario.perfil,
          ativo: usuario.ativo,
          primeiro_acesso: primeiroAcesso,
        },
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/concluir-primeiro-acesso', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        nova_senha: z.string().min(6, 'A nova senha deve ter no mínimo 6 caracteres.').max(128),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      if (!usuario.auth_id) {
        throw new Error('BAD_REQUEST: Esta conta de acesso já foi excluída.');
      }
      const { data: currentAuth } = await sb.auth.admin.getUserById(usuario.auth_id);
      const existingMeta = (currentAuth?.user?.user_metadata || {}) as Record<string, unknown>;

      const { error: upAuthErr } = await sb.auth.admin.updateUserById(usuario.auth_id, {
        password: data.nova_senha,
        user_metadata: { ...existingMeta, deve_trocar_senha: false },
      });
      if (upAuthErr) {
        throw new Error(`BAD_REQUEST: ${upAuthErr.message || 'Erro ao atualizar senha no Auth.'}`);
      }

      const { error: dbErr } = await sb
        .from('usuarios')
        .update({ primeiro_acesso: false })
        .eq('id', usuario.id);
      if (dbErr && !isMissingPrimeiroAcessoCol(dbErr)) {
        console.error('[Primeiro Acesso] Falha ao atualizar coluna usuarios.primeiro_acesso:', dbErr.message);
      }

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'PRIMEIRO_ACESSO_SENHA',
        anterior: { id: usuario.id, primeiro_acesso: true },
        novo: { id: usuario.id, primeiro_acesso: false },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/limpar-primeiro-acesso', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      if (!usuario.auth_id) {
        res.json({ ok: true });
        return;
      }
      const { data: currentAuth } = await sb.auth.admin.getUserById(usuario.auth_id);
      const existingMeta = (currentAuth?.user?.user_metadata || {}) as Record<string, unknown>;

      await sb.auth.admin.updateUserById(usuario.auth_id, {
        user_metadata: { ...existingMeta, deve_trocar_senha: false },
      });

      const { error: dbErr } = await sb
        .from('usuarios')
        .update({ primeiro_acesso: false })
        .eq('id', usuario.id);
      if (dbErr && !isMissingPrimeiroAcessoCol(dbErr)) {
        console.error('[Reset Senha] Falha ao limpar usuarios.primeiro_acesso:', dbErr.message);
      }

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'SENHA_REDEFINIDA',
        anterior: null,
        novo: { id: usuario.id, primeiro_acesso: false },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sb = getSupabaseAdmin();
      const [
        funcRes,
        usrRes,
        cfgTurnosRes,
        turnosRes,
        itensRes,
        regCheckRes,
        movsRes,
        vendasRes,
        ocsRes,
        anexosRes,
        passRes,
        pendRes,
        cfgSysRes,
      ] = await Promise.all([
        sb.from('funcionarios').select('id, nome, ativo').order('id'),
        sb.from('usuarios').select('id, funcionario_id, auth_id, login, perfil, ativo, primeiro_acesso').order('id'),
        sb.from('configuracoes_turnos').select('id, nome, entrada, saida').order('id'),
        sb.from('turnos').select('*').order('id', { ascending: false }).limit(200),
        sb.from('itens_checklist').select('id, nome, ordem, ativo').order('ordem'),
        sb.from('registros_checklist').select('*').order('id', { ascending: false }).limit(1000),
        sb.from('movimentacoes_financeiras').select('*').order('id', { ascending: false }).limit(1000),
        sb.from('vendas_planos').select('*'),
        sb.from('ocorrencias').select('*').order('id', { ascending: false }).limit(500),
        sb.from('anexos').select('*'),
        sb.from('passagens_servico').select('*').order('id', { ascending: false }).limit(200),
        sb.from('pendencias').select('*').order('id', { ascending: false }).limit(300),
        sb.from('configuracoes_sistema').select('chave, valor'),
      ]);

      let usuariosRows = (usrRes.data || []) as Array<{
        id: number;
        funcionario_id: number;
        auth_id: string | null;
        login: string;
        perfil: Perfil;
        ativo: boolean;
        primeiro_acesso?: boolean;
        excluido_em?: string | null;
      }>;
      let usuariosErr = usrRes.error;
      if (isMissingPrimeiroAcessoCol(usuariosErr)) {
        const fallbackUsr = await sb
          .from('usuarios')
          .select('id, funcionario_id, auth_id, login, perfil, ativo')
          .order('id');
        usuariosRows = (fallbackUsr.data || []) as typeof usuariosRows;
        usuariosErr = fallbackUsr.error;
      }

      const firstErr =
        funcRes.error ||
        usuariosErr ||
        cfgTurnosRes.error ||
        turnosRes.error ||
        itensRes.error ||
        regCheckRes.error ||
        movsRes.error ||
        vendasRes.error ||
        ocsRes.error ||
        anexosRes.error ||
        passRes.error ||
        pendRes.error ||
        cfgSysRes.error;
      if (firstErr) throw new Error(firstErr.message);

      const isPriv =
        req.auth!.usuario.perfil === 'ADMINISTRADOR' ||
        req.auth!.usuario.perfil === 'GERENCIA';

      let auditoria: unknown[] = [];
      if (isPriv) {
        const audRes = await sb
          .from('auditoria')
          .select('*')
          .order('id', { ascending: false })
          .limit(500);
        auditoria = audRes.data || [];
      }

      const funcMap = new Map((funcRes.data || []).map((f) => [f.id, f.nome]));
      const vendaByMov = new Map((vendasRes.data || []).map((v) => [v.movimentacao_id, v]));
      const anexosByOc = new Map<number, unknown[]>();
      for (const a of anexosRes.data || []) {
        const list = anexosByOc.get(a.ocorrencia_id) || [];
        list.push(a);
        anexosByOc.set(a.ocorrencia_id, list);
      }
      const configSistema: Record<string, string> = {};
      for (const row of cfgSysRes.data || []) {
        configSistema[row.chave] = row.valor;
      }

      const authMetaById = new Map<string, { email?: string; deveTrocarSenha: boolean }>();
      if (req.auth!.usuario.perfil === 'ADMINISTRADOR') {
        try {
          const { data: listed } = await sb.auth.admin.listUsers({ perPage: 200 });
          for (const au of listed?.users || []) {
            authMetaById.set(au.id, {
              email: au.email || undefined,
              deveTrocarSenha: Boolean(au.user_metadata?.deve_trocar_senha),
            });
          }
        } catch {
          // Best-effort enrichment for admin panel
        }
      }

      const parsePlanosConfig = (raw?: string) => {
        const defaults = [
          { id: 'plano_mensal', nome: 'Mensal', valor_padrao: null as number | null, ativo: true },
          { id: 'plano_trimestral', nome: 'Trimestral', valor_padrao: null as number | null, ativo: true },
          { id: 'plano_semestral', nome: 'Semestral', valor_padrao: null as number | null, ativo: true },
          { id: 'plano_anual', nome: 'Anual', valor_padrao: null as number | null, ativo: true },
          { id: 'plano_diaria', nome: 'Diária / Avulso', valor_padrao: null as number | null, ativo: true },
        ];
        if (!raw) return defaults;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        } catch {
          // ignore malformed JSON
        }
        return defaults;
      };

      const parseJsonObject = <T,>(raw?: string): Record<string, T> => {
        if (!raw) return {};
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, T>;
          }
        } catch {
          // ignore malformed JSON
        }
        return {};
      };

      const mappedUsuarios = usuariosRows.map((u) => {
        const meta = u.auth_id ? authMetaById.get(u.auth_id) : undefined;
        const excluido = Boolean(
          u.excluido_em ||
            (!u.ativo && !u.auth_id) ||
            String(u.login).startsWith('excluido_')
        );
        return {
          id: u.id,
          funcionario_id: u.funcionario_id,
          funcionario_nome: funcMap.get(u.funcionario_id) || u.login,
          login: u.login,
          email: excluido ? undefined : meta?.email,
          perfil: u.perfil,
          ativo: u.ativo,
          primeiro_acesso: excluido ? false : Boolean(u.primeiro_acesso || meta?.deveTrocarSenha),
          excluido,
        };
      });
      const activeFuncIds = new Set(
        mappedUsuarios.filter((u) => u.ativo && !u.excluido).map((u) => u.funcionario_id)
      );

      res.json({
        estabelecimento:
          configSistema.estabelecimento || 'Livro Digital de Passagem de Serviço',
        funcionarios: (funcRes.data || []).map((f) => ({
          ...f,
          ativo: Boolean(f.ativo && activeFuncIds.has(f.id)),
        })),
        usuarios: mappedUsuarios,
        configuracoes_turnos: (cfgTurnosRes.data || []).map((c) => ({
          ...c,
          entrada: String(c.entrada).slice(0, 5),
          saida: String(c.saida).slice(0, 5),
        })),
        turnos: (turnosRes.data || []).map((t) => ({
          ...t,
          valor_inicial: Number(t.valor_inicial),
          saldo_esperado: t.saldo_esperado !== null ? Number(t.saldo_esperado) : null,
          valor_entregue: t.valor_entregue !== null ? Number(t.valor_entregue) : null,
          diferenca: t.diferenca !== null ? Number(t.diferenca) : null,
        })),
        itens_checklist: itensRes.data || [],
        registros_checklist: regCheckRes.data || [],
        movimentacoes_financeiras: (movsRes.data || []).map((m) => {
          const vp = vendaByMov.get(m.id);
          return {
            ...m,
            valor: Number(m.valor),
            venda_plano: vp
              ? { cliente: vp.cliente, matricula: vp.matricula, plano: vp.plano }
              : null,
          };
        }),
        ocorrencias: (ocsRes.data || []).map((o) => ({
          ...o,
          anexos: anexosByOc.get(o.id) || [],
        })),
        passagens_servico: passRes.data || [],
        pendencias: pendRes.data || [],
        auditoria,
        backups: [],
        configuracoes_sistema: configSistema,
        planos: parsePlanosConfig(configSistema.planos_academia),
        turnos_participantes: parseJsonObject<ParticipanteTurnoRecord[]>(
          configSistema.turnos_participantes
        ),
        turnos_recebido_de: parseJsonObject<number[]>(configSistema.turnos_recebido_de),
        passagens_interacoes: parseJsonObject<InteracaoPassagemRecord[]>(
          configSistema.passagens_interacoes
        ),
        ressalvas_resolvidas: parseJsonObject<RessalvaResolvidaRecord>(
          configSistema.passagens_ressalvas_resolvidas
        ),
        achados_perdidos: parseAchadosConfig(configSistema.achados_perdidos),
        personalizacoes: parsePersonalizacoesConfig(configSistema.personalizacoes_admin),
        terminais_conectados: getTerminals(),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  type ParticipanteTurnoRecord = {
    usuario_id: number;
    confirmado_em: string | null;
    objecao: string | null;
    objecao_resolvida_em?: string | null;
    objecao_resolvida_por?: number | null;
    objecao_resolucao_nota?: string | null;
    adicionado_por: number;
    adicionado_em: string;
  };

  type InteracaoPassagemRecord = {
    id: string;
    tipo: 'COMENTARIO' | 'CONTESTACAO';
    usuario_id: number;
    texto: string;
    criado_em: string;
    resolvida_em?: string | null;
    resolvida_por?: number | null;
    resolucao_nota?: string | null;
  };

  type RessalvaResolvidaRecord = {
    resolvida_em: string;
    resolvida_por: number;
    nota: string | null;
  };

  type ItemAchadoPerdidoRecord = {
    id: number;
    titulo: string;
    descricao: string;
    local_encontrado: string;
    provavel_dono: string;
    data_perdido: string;
    turno_id: number | null;
    foto_caminho: string | null;
    status: 'PERDIDO' | 'DEVOLVIDO';
    registrado_por: number;
    registrado_em: string;
    encontrado_em: string | null;
    encontrado_por: number | null;
    entregue_para: string | null;
  };

  type PermissaoKey =
    | 'abrir_turno'
    | 'fechar_turno'
    | 'lancar_caixa'
    | 'lancar_retirada'
    | 'lancar_ajuste'
    | 'preencher_checklist'
    | 'registrar_ocorrencia'
    | 'resolver_ocorrencia'
    | 'confirmar_passagem'
    | 'comentar_passagem'
    | 'registrar_achados'
    | 'editar_achados'
    | 'devolver_achados'
    | 'ver_historico'
    | 'ver_relatorios'
    | 'ver_auditoria'
    | 'exportar_csv';

  type ModuloOpcionalKey =
    | 'checklist'
    | 'financeiro'
    | 'ocorrencias'
    | 'passagem'
    | 'achados'
    | 'historico'
    | 'relatorios';

  type ItemPaginaCustomizadaRecord = {
    id: string;
    texto: string;
    feito: boolean;
    atualizado_por?: number | null;
    atualizado_em?: string | null;
  };

  type PaginaCustomizadaRecord = {
    id: string;
    titulo: string;
    descricao: string;
    tipo: 'ANOTACOES' | 'LISTA_TAREFAS' | 'LINK';
    visivel_para: Array<'ADMINISTRADOR' | 'GERENCIA' | 'FUNCIONARIO'>;
    conteudo: string;
    url_externa: string;
    itens: ItemPaginaCustomizadaRecord[];
    criado_em: string;
  };

  type PersonalizacoesAdminRecord = {
    valor_inicial_padrao: number;
    mensagem_boas_vindas: string;
    lembrete_fechamento: string;
    habilitar_achados_perdidos: boolean;
    permitir_comentarios_passagem: boolean;
    aviso_checklist_antes_fechar: boolean;
    alertar_abertura_diferenca: boolean;
    alertar_checklist_recorrente: boolean;
    valor_minimo_alerta_caixa: number;
    tema_destaque: 'roxo349' | 'indigo' | 'grafite' | 'petroleo';
    compactar_layout: boolean;
    exigir_observacao_diferenca_caixa: boolean;
    exigir_checklist_para_fechar: boolean;
    permitir_multiplos_participantes: boolean;
    permitir_funcionario_data_passada: boolean;
    categorias_ocorrencia_custom: string[];
    modulos_ativos: Record<ModuloOpcionalKey, boolean>;
    nomes_abas: Partial<Record<ModuloOpcionalKey | 'dashboard' | 'turno', string>>;
    permissoes: {
      FUNCIONARIO: Record<PermissaoKey, boolean>;
      GERENCIA: Record<PermissaoKey, boolean>;
    };
    paginas_customizadas: PaginaCustomizadaRecord[];
  };

  const DEFAULT_PERMS_FUNC: Record<PermissaoKey, boolean> = {
    abrir_turno: true,
    fechar_turno: true,
    lancar_caixa: true,
    lancar_retirada: true,
    lancar_ajuste: true,
    preencher_checklist: true,
    registrar_ocorrencia: true,
    resolver_ocorrencia: true,
    confirmar_passagem: true,
    comentar_passagem: true,
    registrar_achados: true,
    editar_achados: true,
    devolver_achados: true,
    ver_historico: true,
    ver_relatorios: true,
    ver_auditoria: false,
    exportar_csv: true,
  };

  const DEFAULT_PERMS_GER: Record<PermissaoKey, boolean> = {
    abrir_turno: true,
    fechar_turno: true,
    lancar_caixa: true,
    lancar_retirada: true,
    lancar_ajuste: true,
    preencher_checklist: true,
    registrar_ocorrencia: true,
    resolver_ocorrencia: true,
    confirmar_passagem: true,
    comentar_passagem: true,
    registrar_achados: true,
    editar_achados: true,
    devolver_achados: true,
    ver_historico: true,
    ver_relatorios: true,
    ver_auditoria: true,
    exportar_csv: true,
  };

  const DEFAULT_MODULOS: Record<ModuloOpcionalKey, boolean> = {
    checklist: true,
    financeiro: true,
    ocorrencias: true,
    passagem: true,
    achados: true,
    historico: true,
    relatorios: true,
  };

  const DEFAULT_PERSONALIZACOES: PersonalizacoesAdminRecord = {
    valor_inicial_padrao: 15000,
    mensagem_boas_vindas: '',
    lembrete_fechamento: '',
    habilitar_achados_perdidos: true,
    permitir_comentarios_passagem: true,
    aviso_checklist_antes_fechar: true,
    alertar_abertura_diferenca: false,
    alertar_checklist_recorrente: false,
    valor_minimo_alerta_caixa: 0,
    tema_destaque: 'roxo349',
    compactar_layout: false,
    exigir_observacao_diferenca_caixa: true,
    exigir_checklist_para_fechar: false,
    permitir_multiplos_participantes: true,
    permitir_funcionario_data_passada: false,
    categorias_ocorrencia_custom: [],
    modulos_ativos: { ...DEFAULT_MODULOS },
    nomes_abas: {},
    permissoes: {
      FUNCIONARIO: { ...DEFAULT_PERMS_FUNC },
      GERENCIA: { ...DEFAULT_PERMS_GER },
    },
    paginas_customizadas: [],
  };

  const parseAchadosConfig = (raw?: string): ItemAchadoPerdidoRecord[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as ItemAchadoPerdidoRecord[];
    } catch {
      // ignore malformed JSON
    }
    return [];
  };

  const parsePersonalizacoesConfig = (raw?: string): PersonalizacoesAdminRecord => {
    if (!raw) {
      return {
        ...DEFAULT_PERSONALIZACOES,
        modulos_ativos: { ...DEFAULT_MODULOS },
        nomes_abas: {},
        permissoes: {
          FUNCIONARIO: { ...DEFAULT_PERMS_FUNC },
          GERENCIA: { ...DEFAULT_PERMS_GER },
        },
        paginas_customizadas: [],
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<PersonalizacoesAdminRecord>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          ...DEFAULT_PERSONALIZACOES,
          ...parsed,
          categorias_ocorrencia_custom: Array.isArray(parsed.categorias_ocorrencia_custom)
            ? parsed.categorias_ocorrencia_custom.filter((c) => typeof c === 'string')
            : [],
          modulos_ativos: {
            ...DEFAULT_MODULOS,
            ...(parsed.modulos_ativos || {}),
          },
          nomes_abas:
            parsed.nomes_abas && typeof parsed.nomes_abas === 'object' ? parsed.nomes_abas : {},
          permissoes: {
            FUNCIONARIO: {
              ...DEFAULT_PERMS_FUNC,
              ...(parsed.permissoes?.FUNCIONARIO || {}),
            },
            GERENCIA: {
              ...DEFAULT_PERMS_GER,
              ...(parsed.permissoes?.GERENCIA || {}),
            },
          },
          paginas_customizadas: Array.isArray(parsed.paginas_customizadas)
            ? parsed.paginas_customizadas
            : [],
        };
      }
    } catch {
      // ignore malformed JSON
    }
    return {
      ...DEFAULT_PERSONALIZACOES,
      modulos_ativos: { ...DEFAULT_MODULOS },
      nomes_abas: {},
      permissoes: {
        FUNCIONARIO: { ...DEFAULT_PERMS_FUNC },
        GERENCIA: { ...DEFAULT_PERMS_GER },
      },
      paginas_customizadas: [],
    };
  };

  function userHasPerm(
    perfil: 'ADMINISTRADOR' | 'GERENCIA' | 'FUNCIONARIO',
    pers: PersonalizacoesAdminRecord,
    key: PermissaoKey
  ): boolean {
    if (perfil === 'ADMINISTRADOR') return true;
    return pers.permissoes[perfil][key];
  }

  async function loadAchadosList(
    sb: ReturnType<typeof getSupabaseAdmin>
  ): Promise<ItemAchadoPerdidoRecord[]> {
    const { data: row } = await sb
      .from('configuracoes_sistema')
      .select('valor')
      .eq('chave', 'achados_perdidos')
      .maybeSingle();
    return parseAchadosConfig(row?.valor);
  }

  async function saveAchadosList(
    sb: ReturnType<typeof getSupabaseAdmin>,
    list: ItemAchadoPerdidoRecord[]
  ) {
    const { error } = await sb
      .from('configuracoes_sistema')
      .upsert({ chave: 'achados_perdidos', valor: JSON.stringify(list) });
    if (error) throw mapPgError(error, 'Erro ao salvar achados e perdidos');
  }

  async function loadPersonalizacoes(
    sb: ReturnType<typeof getSupabaseAdmin>
  ): Promise<PersonalizacoesAdminRecord> {
    const { data: row } = await sb
      .from('configuracoes_sistema')
      .select('valor')
      .eq('chave', 'personalizacoes_admin')
      .maybeSingle();
    return parsePersonalizacoesConfig(row?.valor);
  }

  async function loadJsonMap<T>(
    sb: ReturnType<typeof getSupabaseAdmin>,
    chave: string
  ): Promise<Record<string, T>> {
    const { data: row } = await sb
      .from('configuracoes_sistema')
      .select('valor')
      .eq('chave', chave)
      .maybeSingle();
    if (!row?.valor) return {};
    try {
      const parsed = JSON.parse(row.valor);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, T>;
      }
    } catch {
      // ignore malformed JSON
    }
    return {};
  }

  async function saveJsonMap<T>(
    sb: ReturnType<typeof getSupabaseAdmin>,
    chave: string,
    map: Record<string, T>,
    errLabel: string
  ) {
    const { error } = await sb
      .from('configuracoes_sistema')
      .upsert({ chave, valor: JSON.stringify(map) });
    if (error) throw mapPgError(error, errLabel);
  }

  const loadParticipantesMap = (sb: ReturnType<typeof getSupabaseAdmin>) =>
    loadJsonMap<ParticipanteTurnoRecord[]>(sb, 'turnos_participantes');

  const saveParticipantesMap = (
    sb: ReturnType<typeof getSupabaseAdmin>,
    map: Record<string, ParticipanteTurnoRecord[]>
  ) => saveJsonMap(sb, 'turnos_participantes', map, 'Erro ao salvar participantes do turno');

  const loadRecebidoDeMap = (sb: ReturnType<typeof getSupabaseAdmin>) =>
    loadJsonMap<number[]>(sb, 'turnos_recebido_de');

  const saveRecebidoDeMap = (
    sb: ReturnType<typeof getSupabaseAdmin>,
    map: Record<string, number[]>
  ) => saveJsonMap(sb, 'turnos_recebido_de', map, 'Erro ao salvar quem entregou o caixa');

  const loadInteracoesMap = (sb: ReturnType<typeof getSupabaseAdmin>) =>
    loadJsonMap<InteracaoPassagemRecord[]>(sb, 'passagens_interacoes');

  const saveInteracoesMap = (
    sb: ReturnType<typeof getSupabaseAdmin>,
    map: Record<string, InteracaoPassagemRecord[]>
  ) => saveJsonMap(sb, 'passagens_interacoes', map, 'Erro ao salvar interação na passagem');

  const loadRessalvasResolvidasMap = (sb: ReturnType<typeof getSupabaseAdmin>) =>
    loadJsonMap<RessalvaResolvidaRecord>(sb, 'passagens_ressalvas_resolvidas');

  const saveRessalvasResolvidasMap = (
    sb: ReturnType<typeof getSupabaseAdmin>,
    map: Record<string, RessalvaResolvidaRecord>
  ) =>
    saveJsonMap(
      sb,
      'passagens_ressalvas_resolvidas',
      map,
      'Erro ao salvar resolução de ressalva'
    );

  function decodeBase64Image(foto: {
    mime: 'image/png' | 'image/jpeg' | 'image/webp';
    base64: string;
  }): { buffer: Buffer; mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: string } {
    const raw = String(foto.base64 || '').trim();
    const match = raw.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s);
    const actualMime = (match ? match[1] : foto.mime) as 'image/png' | 'image/jpeg' | 'image/webp';
    const b64 = (match ? match[2] : raw.includes(',') ? raw.split(',').pop() || '' : raw).replace(/\s+/g, '');
    const buffer = Buffer.from(b64, 'base64');
    if (buffer.length === 0) {
      throw new Error('BAD_REQUEST: A imagem enviada está vazia ou corrompida.');
    }
    if (buffer.length > MAX_IMAGE_UPLOAD_BYTES) {
      throw new Error('BAD_REQUEST: A foto deve estar compactada (máximo 350 KB).');
    }
    const ext =
      actualMime === 'image/png'
        ? '.png'
        : actualMime === 'image/webp'
          ? '.webp'
          : '.jpg';
    return { buffer, mime: actualMime, ext };
  }

  async function uploadFileToStorage(
    sb: ReturnType<typeof getSupabaseAdmin>,
    storedName: string,
    buffer: Buffer,
    contentType: string
  ): Promise<void> {
    const allowedMimes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    const doUpload = () =>
      sb.storage.from(STORAGE_BUCKET).upload(storedName, buffer, {
        contentType,
        upsert: false,
        cacheControl: '31536000',
      });

    let { error: upErr } = await doUpload();
    if (!upErr) return;

    const msg = (upErr.message || '').toLowerCase();
    // Auto-create bucket if missing in Storage
    if (msg.includes('not found') || msg.includes('bucket')) {
      const { error: createErr } = await sb.storage.createBucket(STORAGE_BUCKET, {
        public: false,
        fileSizeLimit: MAX_PDF_UPLOAD_BYTES,
        allowedMimeTypes: allowedMimes,
      });
      if (!createErr || (createErr.message || '').toLowerCase().includes('already exists')) {
        const retry = await doUpload();
        upErr = retry.error;
        if (!upErr) return;
      }
    } else if (msg.includes('mime')) {
      // Expand allowed MIME types on existing bucket so WebP/JPG/PNG/PDF always work
      await sb.storage
        .updateBucket(STORAGE_BUCKET, {
          public: false,
          fileSizeLimit: MAX_PDF_UPLOAD_BYTES,
          allowedMimeTypes: allowedMimes,
        })
        .catch(() => undefined);
      const retry = await doUpload();
      upErr = retry.error;
      if (!upErr) return;
    }

    console.error('[Storage Upload Error]', { bucket: STORAGE_BUCKET, storedName, contentType, error: upErr });
    throw new Error(`Erro ao enviar foto para o armazenamento: ${upErr.message}`);
  }

  /**
   * When a new shift is opened (or a participant is added to it), checks the
   * immediately preceding closed shift: if its handover is still AGUARDANDO and
   * one of the incoming participants worked in that previous shift AND already
   * confirmed participation cleanly (without unresolved objection/contestation),
   * automatically links that confirmation to mark the previous handover RECEBIDA.
   */
  async function tryAutoLinkPreviousPassagem(
    sb: ReturnType<typeof getSupabaseAdmin>,
    currentTurnoId: number,
    candidateUserIds: number[],
    actor: { id: number; login: string },
    terminal: string
  ): Promise<{ turno_id: number; usuario_id: number; usuario_nome: string } | null> {
    const uniqueCandidates = Array.from(new Set(candidateUserIds.filter((id) => id > 0)));
    if (uniqueCandidates.length === 0) return null;

    const { data: prevTurnos } = await sb
      .from('turnos')
      .select('id, encerrado_em')
      .eq('status', 'ENCERRADO')
      .neq('id', currentTurnoId)
      .order('encerrado_em', { ascending: false })
      .order('id', { ascending: false })
      .limit(1);

    const prevTurno = prevTurnos?.[0];
    if (!prevTurno) return null;
    const prevTurnoId = Number(prevTurno.id);

    const { data: prevPass } = await sb
      .from('passagens_servico')
      .select('id, turno_id, status')
      .eq('turno_id', prevTurnoId)
      .maybeSingle();

    if (!prevPass || prevPass.status !== 'AGUARDANDO') return null;

    const [partMap, interacoesMap] = await Promise.all([
      loadParticipantesMap(sb),
      loadInteracoesMap(sb),
    ]);
    const prevPartList = partMap[String(prevTurnoId)] || [];
    const prevInteracoes = interacoesMap[String(prevTurnoId)] || [];

    const matchedPt = prevPartList.find((pt) => {
      if (!uniqueCandidates.includes(pt.usuario_id)) return false;
      if (!pt.confirmado_em) return false;
      if (pt.objecao && !pt.objecao_resolvida_em) return false;
      const hasOpenContest = prevInteracoes.some(
        (it) =>
          it.tipo === 'CONTESTACAO' &&
          it.usuario_id === pt.usuario_id &&
          !it.resolvida_em
      );
      if (hasOpenContest) return false;
      return true;
    });

    if (!matchedPt) return null;

    const { data: userRow } = await sb
      .from('usuarios')
      .select('id, perfil, ativo, funcionarios(nome)')
      .eq('id', matchedPt.usuario_id)
      .maybeSingle();
    if (!userRow || !userRow.ativo || userRow.perfil === 'ADMINISTRADOR') return null;

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      recebido_por: matchedPt.usuario_id,
      status: 'RECEBIDA',
      ressalvas: null,
      recebida_em: nowIso,
    };

    const attempt = (payload: Record<string, unknown>) =>
      sb
        .from('passagens_servico')
        .update(payload)
        .eq('turno_id', prevTurnoId)
        .eq('status', 'AGUARDANDO')
        .select('id')
        .maybeSingle();

    let { data: updatedPass, error: upErr } = await attempt(updatePayload);
    if (upErr && isMissingColumn(upErr, 'ressalvas')) {
      delete updatePayload.ressalvas;
      const retry = await attempt(updatePayload);
      updatedPass = retry.data;
      upErr = retry.error;
    }
    if (upErr && isMissingColumn(upErr, 'recebida_em')) {
      delete updatePayload.recebida_em;
      const retry = await attempt(updatePayload);
      updatedPass = retry.data;
      upErr = retry.error;
    }
    if (upErr || !updatedPass) return null;

    const funcRel = userRow.funcionarios as unknown as { nome?: string } | { nome?: string }[] | null;
    const usuarioNome = Array.isArray(funcRel)
      ? funcRel[0]?.nome || `#${matchedPt.usuario_id}`
      : funcRel?.nome || `#${matchedPt.usuario_id}`;

    await appendAudit({
      tabela: 'passagens_servico',
      operacao: 'CONFIRMACAO_VINCULADA_TURNO_ANTERIOR',
      anterior: { turno_id: prevTurnoId, status: 'AGUARDANDO' },
      novo: {
        turno_id: prevTurnoId,
        turno_novo_id: currentTurnoId,
        status: 'RECEBIDA',
        recebido_por: matchedPt.usuario_id,
        confirmado_em_anterior: matchedPt.confirmado_em,
      },
      usuario_id: actor.id,
      usuario_login: actor.login,
      terminal,
    });

    await broadcastSync('passagem:confirmada', { turno_id: prevTurnoId });
    return {
      turno_id: prevTurnoId,
      usuario_id: matchedPt.usuario_id,
      usuario_nome: usuarioNome,
    };
  }

  app.post('/api/turnos/abrir', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        data_operacao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.'),
        configuracao_id: z.number().int().positive(),
        valor_inicial: z.number().int().min(0),
        entregue_por: z.number().int().positive().nullable().optional(),
        recebido_de_ids: z.array(z.number().int().positive()).max(15).optional(),
        observacoes: z.string().max(1500).nullable().optional(),
        participantes_ids: z.array(z.number().int().positive()).max(15).optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'abrir_turno')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para abrir turnos.');
      }

      const hojeBrasilia = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      if (
        usuario.perfil !== 'ADMINISTRADOR' &&
        !pers.permitir_funcionario_data_passada &&
        data.data_operacao !== hojeBrasilia
      ) {
        const [y, m, d] = hojeBrasilia.split('-');
        throw new Error(
          `FORBIDDEN: Apenas administradores podem abrir turnos de dias anteriores ou futuros. Use a data de hoje (${d}/${m}/${y}).`
        );
      }

      let resolvedEntreguePor = data.entregue_por ?? null;
      const recebidoDeReq = Array.from(new Set(data.recebido_de_ids || []));
      let validRecebidoDeIds: number[] = [];
      if (recebidoDeReq.length > 0) {
        const { data: recUsers } = await sb
          .from('usuarios')
          .select('id, funcionario_id')
          .in('id', recebidoDeReq)
          .eq('ativo', true);
        validRecebidoDeIds = (recUsers || []).map((u) => Number(u.id));
        if (!resolvedEntreguePor && recUsers && recUsers.length > 0) {
          const ordered = recebidoDeReq
            .map((uid) => recUsers.find((r) => Number(r.id) === uid))
            .find(Boolean);
          if (ordered?.funcionario_id) resolvedEntreguePor = Number(ordered.funcionario_id);
        }
      }

      const { data: inserted, error } = await sb
        .from('turnos')
        .insert({
          data_operacao: data.data_operacao,
          configuracao_id: data.configuracao_id,
          usuario_id: usuario.id,
          status: 'ABERTO',
          valor_inicial: data.valor_inicial,
          entregue_por: resolvedEntreguePor,
          saldo_esperado: data.valor_inicial,
          observacoes: data.observacoes?.trim() || null,
          terminal,
        })
        .select('*')
        .single();

      if (error) throw mapPgError(error, 'Já existe um turno aberto para esta data e período');

      if (validRecebidoDeIds.length > 0) {
        try {
          const recMap = await loadRecebidoDeMap(sb);
          recMap[String(inserted.id)] = validRecebidoDeIds;
          await saveRecebidoDeMap(sb, recMap);
        } catch {
          // best-effort metadata save
        }
      }

      const extras = Array.from(new Set((data.participantes_ids || []).filter((id) => id !== usuario.id)));
      let validParticipantIds: number[] = [];
      if (extras.length > 0) {
        const { data: validUsers } = await sb
          .from('usuarios')
          .select('id')
          .in('id', extras)
          .eq('ativo', true);
        validParticipantIds = (validUsers || []).map((u) => Number(u.id));
        if (validParticipantIds.length > 0) {
          const map = await loadParticipantesMap(sb);
          const nowIso = new Date().toISOString();
          map[String(inserted.id)] = validParticipantIds.map((uid) => ({
            usuario_id: uid,
            confirmado_em: null,
            objecao: null,
            adicionado_por: usuario.id,
            adicionado_em: nowIso,
          }));
          await saveParticipantesMap(sb, map);
        }
      }

      const incomingCandidates = [
        ...(usuario.perfil !== 'ADMINISTRADOR' ? [usuario.id] : []),
        ...validParticipantIds,
      ];
      let passagemVinculada: { turno_id: number; usuario_id: number; usuario_nome: string } | null = null;
      try {
        passagemVinculada = await tryAutoLinkPreviousPassagem(
          sb,
          Number(inserted.id),
          incomingCandidates,
          usuario,
          terminal
        );
      } catch {
        // best-effort auto-link; never block shift opening
      }

      await appendAudit({
        tabela: 'turnos',
        operacao: 'INSERT',
        anterior: null,
        novo: inserted as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('turno:aberto', { turno_id: inserted.id });
      res.status(201).json({
        ...inserted,
        passagem_vinculada: passagemVinculada,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/turnos/:id/encerrar', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.id);
      if (!Number.isInteger(turnoId) || turnoId <= 0) {
        res.status(400).json({ error: 'ID de turno inválido.' });
        return;
      }
      const schema = z.object({
        valor_entregue: z.number().int().min(0),
        justificativa: z.string().max(1500).nullable().optional(),
        observacoes_finais: z.string().max(2000).nullable().optional(),
        pendencias_transmitidas: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'fechar_turno')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para encerrar turnos.');
      }

      const resumo = await calcularResumoTurno(turnoId);
      if (!resumo) throw new Error('NOT_FOUND: Turno não encontrado.');
      if (resumo.turnoStatus === 'ENCERRADO') {
        throw new Error('CONFLICT: Este turno já foi encerrado anteriormente.');
      }

      if (pers.exigir_checklist_para_fechar && usuario.perfil !== 'ADMINISTRADOR') {
        const [{ data: itensAtivos }, { data: regsTurno }] = await Promise.all([
          sb.from('itens_checklist').select('id').eq('ativo', true),
          sb.from('registros_checklist').select('item_id').eq('turno_id', turnoId),
        ]);
        const conferidos = new Set((regsTurno || []).map((r) => Number(r.item_id)));
        const faltam = (itensAtivos || []).filter((i) => !conferidos.has(Number(i.id))).length;
        if (faltam > 0) {
          throw new Error(
            `BAD_REQUEST: Confira os ${faltam} item(ns) pendente(s) do checklist antes de encerrar o turno.`
          );
        }
      }

      const diferenca = data.valor_entregue - resumo.saldo_esperado;
      const just = compactText(data.justificativa, 1200);
      if (diferenca !== 0 && pers.exigir_observacao_diferenca_caixa && !just) {
        throw new Error('BAD_REQUEST: Há divergência de caixa. Informe a justificativa obrigatória.');
      }

      const { data: atual, error: updateErr } = await sb
        .from('turnos')
        .update({
          status: 'ENCERRADO',
          encerrado_em: new Date().toISOString(),
          saldo_esperado: resumo.saldo_esperado,
          valor_entregue: data.valor_entregue,
          diferenca,
          justificativa: just || null,
        })
        .eq('id', turnoId)
        .neq('status', 'ENCERRADO')
        .select('*')
        .single();

      if (updateErr || !atual) {
        throw mapPgError(
          updateErr || { code: 'P0001', message: 'Turno já encerrado em outro terminal.' },
          'Erro ao encerrar turno'
        );
      }

      const { data: existingPass } = await sb
        .from('passagens_servico')
        .select('id')
        .eq('turno_id', turnoId)
        .maybeSingle();

      if (!existingPass) {
        const passPayload: Record<string, unknown> = {
          turno_id: turnoId,
          entregue_por: usuario.id,
          status: 'AGUARDANDO',
          observacoes: compactNullableText(data.observacoes_finais, 1500),
        };
        let { error: passInsertErr } = await sb.from('passagens_servico').insert(passPayload);
        if (passInsertErr && isMissingColumn(passInsertErr, 'observacoes')) {
          delete passPayload.observacoes;
          const retry = await sb.from('passagens_servico').insert(passPayload);
          passInsertErr = retry.error;
        }
        if (passInsertErr) {
          throw mapPgError(passInsertErr, 'Turno encerrado, mas houve erro ao gerar a passagem de serviço');
        }
      }

      if (data.pendencias_transmitidas && data.pendencias_transmitidas.length > 0) {
        const pendRows = data.pendencias_transmitidas
          .map((d) => compactText(d, 400))
          .filter(Boolean)
          .map((descricao) => ({
            turno_id: turnoId,
            descricao,
          }));
        if (pendRows.length > 0) {
          await sb.from('pendencias').insert(pendRows);
        }
      }

      await appendAudit({
        tabela: 'turnos',
        operacao: 'ENCERRAR',
        anterior: { id: turnoId, status: resumo.turnoStatus },
        novo: atual as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('turno:encerrado', { turno_id: turnoId });
      res.json(atual);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/turnos/:id/participantes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.id);
      if (!Number.isInteger(turnoId) || turnoId <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const schema = z.object({
        usuario_id: z.number().int().positive(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const { data: turno, error: tErr } = await sb
        .from('turnos')
        .select('id, usuario_id, status')
        .eq('id', turnoId)
        .maybeSingle();
      if (tErr || !turno) throw new Error('NOT_FOUND: Turno não encontrado.');

      const isPriv = usuario.perfil === 'ADMINISTRADOR' || usuario.perfil === 'GERENCIA';
      if (turno.usuario_id !== usuario.id && !isPriv) {
        throw new Error('FORBIDDEN: Apenas quem abriu o turno, gerência ou administrador pode adicionar participantes.');
      }
      if (turno.status === 'ENCERRADO' && usuario.perfil !== 'ADMINISTRADOR') {
        throw new Error('CONFLICT: Não é possível adicionar participantes depois que o turno foi encerrado.');
      }
      if (data.usuario_id === turno.usuario_id) {
        throw new Error('BAD_REQUEST: O responsável que abriu o turno já faz parte da equipe.');
      }

      const { data: targetUser } = await sb
        .from('usuarios')
        .select('id, login, ativo')
        .eq('id', data.usuario_id)
        .maybeSingle();
      if (!targetUser || !targetUser.ativo) {
        throw new Error('BAD_REQUEST: Usuário selecionado não existe ou está inativo.');
      }

      const map = await loadParticipantesMap(sb);
      const key = String(turnoId);
      const list = map[key] || [];
      if (list.some((p) => p.usuario_id === data.usuario_id)) {
        throw new Error('CONFLICT: Este usuário já está adicionado neste turno.');
      }

      const entry: ParticipanteTurnoRecord = {
        usuario_id: data.usuario_id,
        confirmado_em: null,
        objecao: null,
        adicionado_por: usuario.id,
        adicionado_em: new Date().toISOString(),
      };
      map[key] = [...list, entry];
      await saveParticipantesMap(sb, map);

      await appendAudit({
        tabela: 'turnos',
        operacao: 'ADICIONAR_PARTICIPANTE_TURNO',
        anterior: null,
        novo: { turno_id: turnoId, participante_id: data.usuario_id, participante_login: targetUser.login },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      let passagemVinculada: { turno_id: number; usuario_id: number; usuario_nome: string } | null = null;
      if (turno.status !== 'ENCERRADO') {
        try {
          passagemVinculada = await tryAutoLinkPreviousPassagem(
            sb,
            turnoId,
            [data.usuario_id],
            usuario,
            terminal
          );
        } catch {
          // best-effort auto-link
        }
      }

      await broadcastSync('turno:participantes', { turno_id: turnoId });
      res.status(201).json({ ...entry, passagem_vinculada: passagemVinculada });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/turnos/:id/participantes/:usuarioId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.id);
      const targetUsuarioId = Number(req.params.usuarioId);
      if (!Number.isInteger(turnoId) || turnoId <= 0 || !Number.isInteger(targetUsuarioId) || targetUsuarioId <= 0) {
        throw new Error('BAD_REQUEST: Identificadores inválidos.');
      }
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const { data: turno, error: tErr } = await sb
        .from('turnos')
        .select('id, usuario_id, status')
        .eq('id', turnoId)
        .maybeSingle();
      if (tErr || !turno) throw new Error('NOT_FOUND: Turno não encontrado.');

      const isPriv = usuario.perfil === 'ADMINISTRADOR' || usuario.perfil === 'GERENCIA';
      if (turno.usuario_id !== usuario.id && !isPriv) {
        throw new Error('FORBIDDEN: Apenas quem abriu o turno, gerência ou administrador pode remover participantes.');
      }
      if (turno.status === 'ENCERRADO' && usuario.perfil !== 'ADMINISTRADOR') {
        throw new Error('CONFLICT: Turno encerrado não permite remover participantes.');
      }

      const map = await loadParticipantesMap(sb);
      const key = String(turnoId);
      const list = map[key] || [];
      const removed = list.find((p) => p.usuario_id === targetUsuarioId);
      if (!removed) throw new Error('NOT_FOUND: Participante não encontrado neste turno.');

      const nextList = list.filter((p) => p.usuario_id !== targetUsuarioId);
      if (nextList.length > 0) map[key] = nextList;
      else delete map[key];
      await saveParticipantesMap(sb, map);

      await appendAudit({
        tabela: 'turnos',
        operacao: 'REMOVER_PARTICIPANTE_TURNO',
        anterior: { turno_id: turnoId, ...removed },
        novo: null,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('turno:participantes', { turno_id: turnoId });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/turnos/:id/confirmar-participacao', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.id);
      if (!Number.isInteger(turnoId) || turnoId <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const schema = z.object({
        objecao: z.string().max(1500).nullable().optional(),
      });
      const data = schema.parse(req.body || {});
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const { data: turno, error: tErr } = await sb
        .from('turnos')
        .select('id, status')
        .eq('id', turnoId)
        .maybeSingle();
      if (tErr || !turno) throw new Error('NOT_FOUND: Turno não encontrado.');
      if (turno.status !== 'ENCERRADO') {
        throw new Error('CONFLICT: A confirmação de participação só pode ser feita após o fechamento do turno.');
      }

      const map = await loadParticipantesMap(sb);
      const key = String(turnoId);
      const list = map[key] || [];
      const idx = list.findIndex((p) => p.usuario_id === usuario.id);
      if (idx === -1) {
        throw new Error('FORBIDDEN: Você não está listado como participante adicional deste turno.');
      }
      const novaObjecao = data.objecao?.trim() || null;
      const retirandoObjecao = Boolean(list[idx].confirmado_em && list[idx].objecao && !novaObjecao);

      if (list[idx].confirmado_em && !retirandoObjecao) {
        if (list[idx].objecao && novaObjecao) {
          throw new Error('CONFLICT: Você já registrou uma objeção. Para alterar, clique em aceitar novamente sem objeção.');
        }
        throw new Error('CONFLICT: Você já confirmou o fechamento deste turno.');
      }

      const previousEntry = list[idx];
      const updatedEntry: ParticipanteTurnoRecord = {
        ...previousEntry,
        confirmado_em: new Date().toISOString(),
        objecao: novaObjecao,
        ...(retirandoObjecao
          ? {
              objecao_resolvida_em: null,
              objecao_resolvida_por: null,
              objecao_resolucao_nota: null,
            }
          : {}),
      };
      const nextList = [...list];
      nextList[idx] = updatedEntry;
      map[key] = nextList;
      await saveParticipantesMap(sb, map);

      await appendAudit({
        tabela: 'turnos',
        operacao: retirandoObjecao ? 'RECONFIRMAR_PARTICIPACAO_TURNO' : 'CONFIRMAR_PARTICIPACAO_TURNO',
        anterior: { turno_id: turnoId, ...previousEntry },
        novo: { turno_id: turnoId, ...updatedEntry },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('turno:participacao-confirmada', { turno_id: turnoId });
      res.json(updatedEntry);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/checklist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        turno_id: z.number().int().positive(),
        momento: z.enum(['ABERTURA', 'ENCERRAMENTO']),
        itens: z
          .array(
            z.object({
              item_id: z.number().int().positive(),
              status: z.enum(['OK', 'COM_NOVIDADE', 'NAO_VERIFICADO', 'NAO_SE_APLICA']),
              descricao: z.string().max(1000).nullable().optional(),
            })
          )
          .min(1),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'preencher_checklist')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para alterar o checklist.');
      }

      const { data: turno } = await sb
        .from('turnos')
        .select('id, status')
        .eq('id', data.turno_id)
        .single();
      if (!turno) throw new Error('NOT_FOUND: Turno não encontrado.');
      if (turno.status === 'ENCERRADO') {
        throw new Error('CONFLICT: Turno encerrado não permite alterar checklist.');
      }

      const rows = data.itens.map((entry) => {
        const desc = compactText(entry.descricao, 800);
        if (entry.status === 'COM_NOVIDADE' && !desc) {
          throw new Error('BAD_REQUEST: Descreva a novidade para todos os itens marcados com novidade.');
        }
        return {
          turno_id: data.turno_id,
          item_id: entry.item_id,
          momento: data.momento,
          status: entry.status,
          descricao: desc || null,
          usuario_id: usuario.id,
        };
      });

      const { error } = await sb
        .from('registros_checklist')
        .upsert(rows, { onConflict: 'turno_id,item_id,momento' });
      if (error) throw mapPgError(error, 'Erro ao salvar checklist');

      if (turno.status === 'ABERTO') {
        await sb.from('turnos').update({ status: 'EM_ANDAMENTO' }).eq('id', data.turno_id);
      }

      await appendAudit({
        tabela: 'registros_checklist',
        operacao: 'SALVAR_CHECKLIST',
        anterior: null,
        novo: { turno_id: data.turno_id, momento: data.momento, itens: rows.length },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('checklist:atualizado', { turno_id: data.turno_id });
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/movimentacoes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        operacao_id: z.string().uuid(),
        turno_id: z.number().int().positive(),
        tipo: z.enum(['ENTRADA', 'RETIRADA', 'VENDA_PLANO', 'AJUSTE']),
        valor: z.number().int().refine((v) => v !== 0),
        descricao: z.string().trim().min(2).max(400),
        justificativa: z.string().max(1000).nullable().optional(),
        valor_recebido_cliente: z.number().int().min(0).max(100_000_000).nullable().optional(),
        venda_plano: z
          .object({
            cliente: z.string().trim().min(2).max(160),
            matricula: z.string().trim().min(1).max(60),
            plano: z.string().trim().min(2).max(120),
          })
          .optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      const requiredPerm: PermissaoKey =
        data.tipo === 'RETIRADA'
          ? 'lancar_retirada'
          : data.tipo === 'AJUSTE'
            ? 'lancar_ajuste'
            : 'lancar_caixa';
      if (!userHasPerm(usuario.perfil, pers, requiredPerm)) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para este tipo de lançamento no caixa.');
      }

      if (data.tipo !== 'AJUSTE' && data.valor <= 0) {
        throw new Error('BAD_REQUEST: O valor deve ser positivo.');
      }
      if (data.tipo === 'AJUSTE' && !(data.justificativa || '').trim()) {
        throw new Error('BAD_REQUEST: Ajuste financeiro exige justificativa.');
      }
      if (data.tipo === 'VENDA_PLANO' && !data.venda_plano) {
        throw new Error('BAD_REQUEST: Informe os dados da venda do plano.');
      }

      const formatBRLServer = (cents: number) =>
        (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

      let justificativaFinal = compactText(data.justificativa, 800);
      if (
        (data.tipo === 'ENTRADA' || data.tipo === 'VENDA_PLANO') &&
        typeof data.valor_recebido_cliente === 'number' &&
        data.valor_recebido_cliente > 0
      ) {
        if (data.valor_recebido_cliente < data.valor) {
          throw new Error(
            'BAD_REQUEST: O valor entregue pelo cliente não pode ser menor que o valor cobrado.'
          );
        }
        const trocoCents = data.valor_recebido_cliente - data.valor;
        const resumoTroco =
          trocoCents > 0
            ? `Dinheiro recebido: ${formatBRLServer(data.valor_recebido_cliente)} · Troco devolvido: ${formatBRLServer(trocoCents)}`
            : `Pago em dinheiro exato: ${formatBRLServer(data.valor_recebido_cliente)}`;
        justificativaFinal = justificativaFinal
          ? `${resumoTroco} · Obs.: ${justificativaFinal}`
          : resumoTroco;
      }

      const { data: dup } = await sb
        .from('movimentacoes_financeiras')
        .select('*')
        .eq('operacao_id', data.operacao_id)
        .maybeSingle();
      if (dup) {
        res.status(200).json({ movimentacao: dup, duplicate: true });
        return;
      }

      const resumo = await calcularResumoTurno(data.turno_id);
      if (!resumo) throw new Error('NOT_FOUND: Turno não encontrado.');
      if (resumo.turnoStatus === 'ENCERRADO') {
        throw new Error('CONFLICT: Turno encerrado não aceita movimentações.');
      }
      if (data.tipo === 'RETIRADA' && data.valor > resumo.saldo_esperado) {
        throw new Error('BAD_REQUEST: Valor de retirada superior ao saldo disponível em caixa.');
      }

      const { data: mov, error: movErr } = await sb
        .from('movimentacoes_financeiras')
        .insert({
          operacao_id: data.operacao_id,
          turno_id: data.turno_id,
          tipo: data.tipo,
          valor: data.valor,
          descricao: compactText(data.descricao, 300),
          justificativa: justificativaFinal || null,
          usuario_id: usuario.id,
          terminal,
        })
        .select('*')
        .single();
      if (movErr) throw mapPgError(movErr, 'Erro ao registrar movimentação');

      if (data.tipo === 'VENDA_PLANO' && data.venda_plano) {
        const { error: vpErr } = await sb.from('vendas_planos').insert({
          movimentacao_id: mov.id,
          cliente: compactText(data.venda_plano.cliente, 140),
          matricula: compactText(data.venda_plano.matricula, 50),
          plano: compactText(data.venda_plano.plano, 100),
        });
        if (vpErr) throw mapPgError(vpErr, 'Erro ao registrar venda de plano');
      }

      const novoSaldo =
        data.tipo === 'RETIRADA'
          ? resumo.saldo_esperado - data.valor
          : resumo.saldo_esperado + data.valor;

      await sb
        .from('turnos')
        .update({
          saldo_esperado: novoSaldo,
          status: resumo.turnoStatus === 'ABERTO' ? 'EM_ANDAMENTO' : resumo.turnoStatus,
        })
        .eq('id', data.turno_id)
        .neq('status', 'ENCERRADO');

      await appendAudit({
        tabela: 'movimentacoes_financeiras',
        operacao: 'INSERT',
        anterior: null,
        novo: { ...(mov as Record<string, unknown>), saldo_apos: novoSaldo },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('movimentacao:criada', { turno_id: data.turno_id });
      res.status(201).json({ movimentacao: mov, duplicate: false });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/ocorrencias', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        turno_id: z.number().int().positive(),
        titulo: z.string().trim().min(3).max(180),
        descricao: z.string().trim().min(5).max(4000),
        categoria: z.string().trim().min(2).max(80),
        gravidade: z.enum(['BAIXA', 'MEDIA', 'ALTA', 'CRITICA']),
        envolvidos: z.string().max(600).nullable().optional(),
        consequencias: z.string().max(1500).nullable().optional(),
        providencias: z.string().max(2000).nullable().optional(),
        responsavel_id: z.number().int().positive().nullable().optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'registrar_ocorrencia')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para registrar ocorrências.');
      }

      const { data: oc, error } = await sb
        .from('ocorrencias')
        .insert({
          turno_id: data.turno_id,
          titulo: compactText(data.titulo, 160),
          descricao: compactText(data.descricao, 3000),
          categoria: compactText(data.categoria, 60),
          gravidade: data.gravidade,
          envolvidos: compactNullableText(data.envolvidos, 500),
          consequencias: compactNullableText(data.consequencias, 1200),
          providencias: compactNullableText(data.providencias, 1500),
          situacao: 'PENDENTE',
          responsavel_id: data.responsavel_id ?? null,
          usuario_id: usuario.id,
          versao: 1,
        })
        .select('*')
        .single();
      if (error) throw mapPgError(error, 'Erro ao registrar ocorrência');

      await appendAudit({
        tabela: 'ocorrencias',
        operacao: 'INSERT',
        anterior: null,
        novo: oc as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('ocorrencia:criada', { ocorrencia_id: oc.id });
      res.status(201).json(oc);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/ocorrencias/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        versao: z.number().int().positive(),
        situacao: z.enum(['PENDENTE', 'EM_ANDAMENTO', 'RESOLVIDA']).optional(),
        providencias: z.string().max(2000).nullable().optional(),
        consequencias: z.string().max(1500).nullable().optional(),
        responsavel_id: z.number().int().positive().nullable().optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (data.situacao === 'RESOLVIDA' && !userHasPerm(usuario.perfil, pers, 'resolver_ocorrencia')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para marcar ocorrências como resolvidas.');
      }

      const updateFields: Record<string, unknown> = { versao: data.versao + 1 };
      if (data.situacao) updateFields.situacao = data.situacao;
      if (data.providencias !== undefined)
        updateFields.providencias = compactNullableText(data.providencias, 1500);
      if (data.consequencias !== undefined)
        updateFields.consequencias = compactNullableText(data.consequencias, 1200);
      if (data.responsavel_id !== undefined) updateFields.responsavel_id = data.responsavel_id;

      const { data: updated, error } = await sb
        .from('ocorrencias')
        .update(updateFields)
        .eq('id', id)
        .eq('versao', data.versao)
        .select('*')
        .maybeSingle();

      if (error) throw mapPgError(error, 'Erro ao atualizar ocorrência');
      if (!updated) {
        throw new Error('CONFLICT: Esta ocorrência foi modificada em outro terminal. Atualize a tela.');
      }

      await appendAudit({
        tabela: 'ocorrencias',
        operacao: 'UPDATE',
        anterior: { id, versao: data.versao },
        novo: updated as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('ocorrencia:atualizada', { ocorrencia_id: id });
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/ocorrencias/:id/anexos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        nome: z.string().trim().min(1).max(160),
        mime: z.string().trim(),
        base64: z.string().min(10),
      });
      const data = schema.parse(req.body);
      if (!ALLOWED_UPLOAD_MIMES.has(data.mime)) {
        throw new Error('BAD_REQUEST: Formato não permitido. Envie PNG, JPG, WEBP ou PDF.');
      }
      const buffer = Buffer.from(data.base64, 'base64');
      const maxAllowed = data.mime === 'application/pdf' ? MAX_PDF_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
      if (buffer.length > maxAllowed) {
        throw new Error(
          data.mime === 'application/pdf'
            ? 'BAD_REQUEST: O PDF deve ter no máximo 2 MB.'
            : 'BAD_REQUEST: A foto deve estar compactada (máximo 350 KB).'
        );
      }
      const ext =
        data.mime === 'image/png'
          ? '.png'
          : data.mime === 'image/webp'
            ? '.webp'
            : data.mime === 'application/pdf'
              ? '.pdf'
              : '.jpg';
      const storedName = `oc_${id}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
      const sb = getSupabaseAdmin();

      await uploadFileToStorage(sb, storedName, buffer, data.mime);

      const safeOriginal = path.basename(data.nome).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
      const { data: rec, error: insErr } = await sb
        .from('anexos')
        .insert({
          ocorrencia_id: id,
          nome: safeOriginal,
          caminho: storedName,
          mime: data.mime,
          tamanho: buffer.length,
        })
        .select('*')
        .single();
      if (insErr) throw mapPgError(insErr, 'Erro ao registrar anexo');

      await broadcastSync('ocorrencia:anexo', { ocorrencia_id: id });
      res.status(201).json(rec);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/anexos/:filename', requireAuth, async (req, res) => {
    try {
      const safeName = path.basename(String(req.params.filename || ''));
      const sb = getSupabaseAdmin();
      const { data: blob, error } = await sb.storage.from(STORAGE_BUCKET).download(safeName);
      if (error || !blob) {
        res.status(404).json({ error: 'Anexo não encontrado no Storage.' });
        return;
      }
      const { data: rec } = await sb.from('anexos').select('mime, nome').eq('caminho', safeName).maybeSingle();
      const ext = path.extname(safeName).toLowerCase();
      const fallbackMime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.pdf'
              ? 'application/pdf'
              : ext === '.jpg' || ext === '.jpeg'
                ? 'image/jpeg'
                : 'application/octet-stream';
      const contentType = rec?.mime || fallbackMime;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      const isInline = req.query.inline === '1' && contentType.startsWith('image/');
      res.setHeader(
        'Content-Disposition',
        `${isInline ? 'inline' : 'attachment'}; filename="${rec?.nome || safeName}"`
      );
      res.send(Buffer.from(await blob.arrayBuffer()));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/achados-perdidos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        titulo: z.string().trim().min(2, 'Informe o nome ou título do objeto.').max(120),
        descricao: z.string().trim().max(1500).optional().default(''),
        local_encontrado: z.string().trim().max(150).optional().default(''),
        provavel_dono: z.string().trim().max(150).optional().default(''),
        data_perdido: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.'),
        turno_id: z.number().int().positive().nullable().optional(),
        foto: z
          .object({
            mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
            base64: z.string().min(10),
          })
          .nullable()
          .optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'registrar_achados')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para cadastrar objetos perdidos.');
      }

      let fotoCaminho: string | null = null;
      if (data.foto) {
        const decoded = decodeBase64Image(data.foto);
        const storedName = `achado_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${decoded.ext}`;
        await uploadFileToStorage(sb, storedName, decoded.buffer, decoded.mime);
        fotoCaminho = storedName;
      }

      const list = await loadAchadosList(sb);
      const nextId = list.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      const novo: ItemAchadoPerdidoRecord = {
        id: nextId,
        titulo: compactText(data.titulo, 120),
        descricao: compactText(data.descricao, 1000),
        local_encontrado: compactText(data.local_encontrado, 120),
        provavel_dono: compactText(data.provavel_dono, 120),
        data_perdido: data.data_perdido,
        turno_id: data.turno_id ?? null,
        foto_caminho: fotoCaminho,
        status: 'PERDIDO',
        registrado_por: usuario.id,
        registrado_em: new Date().toISOString(),
        encontrado_em: null,
        encontrado_por: null,
        entregue_para: null,
      };
      await saveAchadosList(sb, [novo, ...list]);

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'REGISTRAR_ACHADO_PERDIDO',
        anterior: null,
        novo: { id: novo.id, titulo: novo.titulo, turno_id: novo.turno_id },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('achados:criado', { id: novo.id });
      res.status(201).json(novo);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/achados-perdidos/:id/devolver', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID inválido.');
      }
      const schema = z.object({
        entregue_para: z.string().trim().max(150).optional().default(''),
      });
      const data = schema.parse(req.body || {});
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'devolver_achados')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para marcar objetos como devolvidos.');
      }

      const list = await loadAchadosList(sb);
      const idx = list.findIndex((it) => it.id === id);
      if (idx === -1) throw new Error('NOT_FOUND: Objeto não encontrado.');
      const updated: ItemAchadoPerdidoRecord = {
        ...list[idx],
        status: 'DEVOLVIDO',
        encontrado_em: new Date().toISOString(),
        encontrado_por: usuario.id,
        entregue_para: compactNullableText(data.entregue_para, 120),
      };
      const next = [...list];
      next[idx] = updated;
      await saveAchadosList(sb, next);

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'DEVOLVER_ACHADO_PERDIDO',
        anterior: { id, status: list[idx].status },
        novo: { id, status: 'DEVOLVIDO', entregue_para: updated.entregue_para },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('achados:devolvido', { id });
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/achados-perdidos/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID inválido.');
      }
      const schema = z.object({
        titulo: z.string().trim().min(2, 'Informe o nome ou título do objeto.').max(120).optional(),
        descricao: z.string().trim().max(1500).optional(),
        local_encontrado: z.string().trim().max(150).optional(),
        provavel_dono: z.string().trim().max(150).optional(),
        data_perdido: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.').optional(),
        turno_id: z.number().int().positive().nullable().optional(),
        remover_foto: z.boolean().optional(),
        foto: z
          .object({
            mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
            base64: z.string().min(10),
          })
          .nullable()
          .optional(),
      });
      const data = schema.parse(req.body || {});
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'editar_achados')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para editar objetos perdidos.');
      }

      const list = await loadAchadosList(sb);
      const idx = list.findIndex((it) => it.id === id);
      if (idx === -1) throw new Error('NOT_FOUND: Objeto não encontrado.');
      const anterior = list[idx];

      let nextFoto = anterior.foto_caminho;
      if (data.foto) {
        const decoded = decodeBase64Image(data.foto);
        const storedName = `achado_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${decoded.ext}`;
        await uploadFileToStorage(sb, storedName, decoded.buffer, decoded.mime);
        if (anterior.foto_caminho) {
          await sb.storage
            .from(STORAGE_BUCKET)
            .remove([anterior.foto_caminho])
            .catch(() => undefined);
        }
        nextFoto = storedName;
      } else if (data.remover_foto && anterior.foto_caminho) {
        await sb.storage
          .from(STORAGE_BUCKET)
          .remove([anterior.foto_caminho])
          .catch(() => undefined);
        nextFoto = null;
      }

      const updated: ItemAchadoPerdidoRecord = {
        ...anterior,
        titulo: data.titulo !== undefined ? compactText(data.titulo, 120) : anterior.titulo,
        descricao: data.descricao !== undefined ? compactText(data.descricao, 1000) : anterior.descricao,
        local_encontrado:
          data.local_encontrado !== undefined
            ? compactText(data.local_encontrado, 120)
            : anterior.local_encontrado,
        provavel_dono:
          data.provavel_dono !== undefined
            ? compactText(data.provavel_dono, 120)
            : anterior.provavel_dono,
        data_perdido: data.data_perdido ?? anterior.data_perdido,
        turno_id: data.turno_id !== undefined ? data.turno_id : anterior.turno_id,
        foto_caminho: nextFoto,
      };
      const next = [...list];
      next[idx] = updated;
      await saveAchadosList(sb, next);

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'EDITAR_ACHADO_PERDIDO',
        anterior: { id: anterior.id, titulo: anterior.titulo },
        novo: { id: updated.id, titulo: updated.titulo },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('achados:editado', { id });
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete(
    '/api/admin/achados-perdidos/:id',
    requireAuth,
    requireRole('ADMINISTRADOR'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          throw new Error('BAD_REQUEST: ID inválido.');
        }
        const sb = getSupabaseAdmin();
        const list = await loadAchadosList(sb);
        const removed = list.find((it) => it.id === id);
        if (!removed) throw new Error('NOT_FOUND: Objeto não encontrado.');

        const next = list.filter((it) => it.id !== id);
        await saveAchadosList(sb, next);

        if (removed.foto_caminho) {
          await sb.storage
            .from(STORAGE_BUCKET)
            .remove([removed.foto_caminho])
            .catch(() => undefined);
        }

        await appendAudit({
          tabela: 'configuracoes_sistema',
          operacao: 'EXCLUIR_ACHADO_PERDIDO_ADMIN',
          anterior: { id: removed.id, titulo: removed.titulo },
          novo: null,
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('achados:excluido', { id });
        res.json({ ok: true, id });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post('/api/passagens/:turnoId/confirmar', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.turnoId);
      const schema = z.object({
        status: z.enum(['RECEBIDA', 'RECEBIDA_COM_RESSALVAS']),
        ressalvas: z.string().max(2000).nullable().optional(),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (!userHasPerm(usuario.perfil, pers, 'confirmar_passagem')) {
        throw new Error('FORBIDDEN: Seu tipo de conta não tem permissão para confirmar passagens.');
      }

      if (data.status === 'RECEBIDA_COM_RESSALVAS' && !(data.ressalvas || '').trim()) {
        throw new Error('BAD_REQUEST: Descreva as ressalvas ao confirmar.');
      }

      let { data: pass } = await sb
        .from('passagens_servico')
        .select('*')
        .eq('turno_id', turnoId)
        .maybeSingle();

      if (!pass) {
        const { data: closedTurno } = await sb
          .from('turnos')
          .select('id, usuario_id, status')
          .eq('id', turnoId)
          .maybeSingle();
        if (!closedTurno || closedTurno.status !== 'ENCERRADO') {
          throw new Error('NOT_FOUND: Passagem não encontrada. Encerre o turno antes de confirmar.');
        }
        const { data: createdPass, error: createPassErr } = await sb
          .from('passagens_servico')
          .insert({
            turno_id: turnoId,
            entregue_por: closedTurno.usuario_id,
            status: 'AGUARDANDO',
          })
          .select('*')
          .single();
        if (createPassErr) {
          throw mapPgError(createPassErr, 'Erro ao criar registro de passagem do turno');
        }
        pass = createdPass;
      }

      if (pass.status !== 'AGUARDANDO') {
        throw new Error('CONFLICT: Esta passagem já foi confirmada e está bloqueada.');
      }
      const { data: turnoDoCard } = await sb
        .from('turnos')
        .select('id, usuario_id')
        .eq('id', turnoId)
        .maybeSingle();
      const partMapCheck = await loadParticipantesMap(sb);
      const partListCheck = partMapCheck[String(turnoId)] || [];
      const isEquipeSaida =
        pass.entregue_por === usuario.id ||
        turnoDoCard?.usuario_id === usuario.id ||
        partListCheck.some((pt) => pt.usuario_id === usuario.id);
      if (isEquipeSaida) {
        throw new Error(
          'FORBIDDEN: Quem trabalhou neste turno não pode confirmar o recebimento. Apenas alguém do próximo turno deve confirmar.'
        );
      }

      const ressalvasClean = data.ressalvas?.trim() || null;
      const updatePayload: Record<string, unknown> = {
        recebido_por: usuario.id,
        status: data.status,
        ressalvas: ressalvasClean,
        recebida_em: new Date().toISOString(),
      };

      const attemptUpdate = async (payload: Record<string, unknown>) =>
        sb
          .from('passagens_servico')
          .update(payload)
          .eq('turno_id', turnoId)
          .eq('status', 'AGUARDANDO')
          .select('*')
          .single();

      let { data: updated, error } = await attemptUpdate(updatePayload);

      // PostgREST schema cache fallback: retry safely if optional columns are absent in live DB
      for (let attempt = 0; attempt < 3 && error; attempt++) {
        let changed = false;
        if ('ressalvas' in updatePayload && isMissingColumn(error, 'ressalvas')) {
          delete updatePayload.ressalvas;
          if (ressalvasClean && !('observacoes' in updatePayload)) {
            const baseObs =
              typeof pass.observacoes === 'string' && pass.observacoes.trim()
                ? `${pass.observacoes.trim()}\n`
                : '';
            updatePayload.observacoes = `${baseObs}[Ressalvas no recebimento]: ${ressalvasClean}`;
          }
          changed = true;
        }
        if ('recebida_em' in updatePayload && isMissingColumn(error, 'recebida_em')) {
          delete updatePayload.recebida_em;
          changed = true;
        }
        if ('observacoes' in updatePayload && isMissingColumn(error, 'observacoes')) {
          delete updatePayload.observacoes;
          changed = true;
        }
        if (!changed) break;
        const retry = await attemptUpdate(updatePayload);
        updated = retry.data;
        error = retry.error;
      }

      if (error) throw mapPgError(error, 'Erro ao confirmar passagem');

      await appendAudit({
        tabela: 'passagens_servico',
        operacao: 'CONFIRMAR_RECEBIMENTO',
        anterior: pass as Record<string, unknown>,
        novo: updated as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('passagem:confirmada', { turno_id: turnoId });
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/passagens/:turnoId/interacoes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const turnoId = Number(req.params.turnoId);
      if (!Number.isInteger(turnoId) || turnoId <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const schema = z.object({
        tipo: z.enum(['COMENTARIO', 'CONTESTACAO']),
        texto: z.string().trim().min(2, 'Escreva sua mensagem antes de enviar.').max(2000),
      });
      const data = schema.parse(req.body);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();

      const pers = await loadPersonalizacoes(sb);
      if (
        !pers.permitir_comentarios_passagem ||
        !userHasPerm(usuario.perfil, pers, 'comentar_passagem')
      ) {
        throw new Error('FORBIDDEN: Comentários e contestações nas passagens não estão permitidos para sua conta.');
      }

      const { data: pass } = await sb
        .from('passagens_servico')
        .select('id, turno_id')
        .eq('turno_id', turnoId)
        .maybeSingle();
      if (!pass) throw new Error('NOT_FOUND: Passagem não encontrada.');

      const map = await loadInteracoesMap(sb);
      const key = String(turnoId);
      const entry: InteracaoPassagemRecord = {
        id: `int_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        tipo: data.tipo,
        usuario_id: usuario.id,
        texto: compactText(data.texto, 1500),
        criado_em: new Date().toISOString(),
      };
      map[key] = [...(map[key] || []), entry];
      await saveInteracoesMap(sb, map);

      await appendAudit({
        tabela: 'passagens_servico',
        operacao: data.tipo === 'CONTESTACAO' ? 'CONTESTAR_PASSAGEM' : 'COMENTAR_PASSAGEM',
        anterior: null,
        novo: { turno_id: turnoId, tipo: data.tipo, texto: data.texto },
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('passagem:interacao', { turno_id: turnoId });
      res.status(201).json(entry);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete(
    '/api/passagens/:turnoId/interacoes/:interacaoId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const turnoId = Number(req.params.turnoId);
        const interacaoId = String(req.params.interacaoId || '').trim();
        if (!Number.isInteger(turnoId) || turnoId <= 0 || !interacaoId) {
          throw new Error('BAD_REQUEST: Identificador inválido.');
        }
        const { usuario, terminal } = req.auth!;
        const sb = getSupabaseAdmin();
        const map = await loadInteracoesMap(sb);
        const key = String(turnoId);
        const current = map[key] || [];
        const removed = current.find((it) => it.id === interacaoId);
        if (!removed) throw new Error('NOT_FOUND: Mensagem não encontrada.');
        if (removed.usuario_id !== usuario.id && usuario.perfil !== 'ADMINISTRADOR') {
          throw new Error('FORBIDDEN: Você só pode excluir seus próprios comentários ou contestações.');
        }
        const next = current.filter((it) => it.id !== interacaoId);
        if (next.length > 0) map[key] = next;
        else delete map[key];
        await saveInteracoesMap(sb, map);

        await appendAudit({
          tabela: 'passagens_servico',
          operacao:
            removed.usuario_id === usuario.id
              ? 'EXCLUIR_INTERACAO_PROPRIA'
              : 'EXCLUIR_INTERACAO_ADMIN',
          anterior: removed as unknown as Record<string, unknown>,
          novo: null,
          usuario_id: usuario.id,
          usuario_login: usuario.login,
          terminal,
        });

        await broadcastSync('passagem:interacao', { turno_id: turnoId });
        res.json({ ok: true, id: interacaoId });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.delete(
    '/api/admin/passagens/:turnoId/interacoes/:interacaoId',
    requireAuth,
    requireRole('ADMINISTRADOR'),
    async (req: AuthRequest, res) => {
      try {
        const turnoId = Number(req.params.turnoId);
        const interacaoId = String(req.params.interacaoId || '').trim();
        if (!Number.isInteger(turnoId) || turnoId <= 0 || !interacaoId) {
          throw new Error('BAD_REQUEST: Identificador inválido.');
        }
        const sb = getSupabaseAdmin();
        const map = await loadInteracoesMap(sb);
        const key = String(turnoId);
        const current = map[key] || [];
        const removed = current.find((it) => it.id === interacaoId);
        if (!removed) throw new Error('NOT_FOUND: Mensagem não encontrada.');
        const next = current.filter((it) => it.id !== interacaoId);
        if (next.length > 0) map[key] = next;
        else delete map[key];
        await saveInteracoesMap(sb, map);

        await appendAudit({
          tabela: 'passagens_servico',
          operacao: 'EXCLUIR_INTERACAO_ADMIN',
          anterior: removed as unknown as Record<string, unknown>,
          novo: null,
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('passagem:interacao', { turno_id: turnoId });
        res.json({ ok: true, id: interacaoId });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/turnos/:turnoId/participantes/:usuarioId/resolver-objecao',
    requireAuth,
    requireRole('ADMINISTRADOR'),
    async (req: AuthRequest, res) => {
      try {
        const turnoId = Number(req.params.turnoId);
        const usuarioId = Number(req.params.usuarioId);
        if (!Number.isInteger(turnoId) || turnoId <= 0 || !Number.isInteger(usuarioId) || usuarioId <= 0) {
          throw new Error('BAD_REQUEST: Identificador inválido.');
        }
        const schema = z.object({ nota: z.string().max(600).nullable().optional() });
        const data = schema.parse(req.body || {});
        const sb = getSupabaseAdmin();
        const map = await loadParticipantesMap(sb);
        const key = String(turnoId);
        const list = map[key] || [];
        const idx = list.findIndex((p) => p.usuario_id === usuarioId);
        if (idx === -1 || !list[idx].objecao) {
          throw new Error('NOT_FOUND: Objeção não encontrada neste turno.');
        }
        const updated: ParticipanteTurnoRecord = {
          ...list[idx],
          objecao_resolvida_em: new Date().toISOString(),
          objecao_resolvida_por: req.auth!.usuario.id,
          objecao_resolucao_nota: compactNullableText(data.nota, 500),
        };
        const nextList = [...list];
        nextList[idx] = updated;
        map[key] = nextList;
        await saveParticipantesMap(sb, map);

        await appendAudit({
          tabela: 'turnos',
          operacao: 'RESOLVER_OBJECAO_ADMIN',
          anterior: { turno_id: turnoId, usuario_id: usuarioId, objecao: list[idx].objecao },
          novo: { turno_id: turnoId, usuario_id: usuarioId, nota: updated.objecao_resolucao_nota },
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('turno:participacao-confirmada', { turno_id: turnoId });
        res.json(updated);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/passagens/:turnoId/interacoes/:interacaoId/resolver',
    requireAuth,
    requireRole('ADMINISTRADOR'),
    async (req: AuthRequest, res) => {
      try {
        const turnoId = Number(req.params.turnoId);
        const interacaoId = String(req.params.interacaoId || '').trim();
        if (!Number.isInteger(turnoId) || turnoId <= 0 || !interacaoId) {
          throw new Error('BAD_REQUEST: Identificador inválido.');
        }
        const schema = z.object({ nota: z.string().max(600).nullable().optional() });
        const data = schema.parse(req.body || {});
        const sb = getSupabaseAdmin();
        const map = await loadInteracoesMap(sb);
        const key = String(turnoId);
        const list = map[key] || [];
        const idx = list.findIndex((it) => it.id === interacaoId);
        if (idx === -1) {
          throw new Error('NOT_FOUND: Contestação não encontrada.');
        }
        const updated: InteracaoPassagemRecord = {
          ...list[idx],
          resolvida_em: new Date().toISOString(),
          resolvida_por: req.auth!.usuario.id,
          resolucao_nota: compactNullableText(data.nota, 500),
        };
        const nextList = [...list];
        nextList[idx] = updated;
        map[key] = nextList;
        await saveInteracoesMap(sb, map);

        await appendAudit({
          tabela: 'passagens_servico',
          operacao: 'RESOLVER_CONTESTACAO_ADMIN',
          anterior: { turno_id: turnoId, interacao_id: interacaoId },
          novo: { turno_id: turnoId, interacao_id: interacaoId, nota: updated.resolucao_nota },
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('passagem:interacao', { turno_id: turnoId });
        res.json(updated);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/passagens/:turnoId/resolver-ressalva',
    requireAuth,
    requireRole('ADMINISTRADOR'),
    async (req: AuthRequest, res) => {
      try {
        const turnoId = Number(req.params.turnoId);
        if (!Number.isInteger(turnoId) || turnoId <= 0) {
          throw new Error('BAD_REQUEST: ID de turno inválido.');
        }
        const schema = z.object({ nota: z.string().max(600).nullable().optional() });
        const data = schema.parse(req.body || {});
        const sb = getSupabaseAdmin();
        const map = await loadRessalvasResolvidasMap(sb);
        const rec: RessalvaResolvidaRecord = {
          resolvida_em: new Date().toISOString(),
          resolvida_por: req.auth!.usuario.id,
          nota: compactNullableText(data.nota, 500),
        };
        map[String(turnoId)] = rec;
        await saveRessalvasResolvidasMap(sb, map);

        await appendAudit({
          tabela: 'passagens_servico',
          operacao: 'RESOLVER_RESSALVA_ADMIN',
          anterior: { turno_id: turnoId },
          novo: { turno_id: turnoId, nota: rec.nota },
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('passagem:confirmada', { turno_id: turnoId });
        res.json(rec);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post('/api/pendencias/:id/resolver', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { usuario, terminal } = req.auth!;
      const sb = getSupabaseAdmin();
      const { data: updated, error } = await sb
        .from('pendencias')
        .update({
          resolvida_em: new Date().toISOString(),
          resolvida_por: usuario.id,
        })
        .eq('id', id)
        .is('resolvida_em', null)
        .select('*')
        .maybeSingle();
      if (error) throw mapPgError(error, 'Erro ao resolver pendência');
      if (!updated) throw new Error('CONFLICT: Pendência já resolvida ou não encontrada.');

      await appendAudit({
        tabela: 'pendencias',
        operacao: 'RESOLVER',
        anterior: { id, resolvida_em: null },
        novo: updated as Record<string, unknown>,
        usuario_id: usuario.id,
        usuario_login: usuario.login,
        terminal,
      });

      await broadcastSync('pendencia:resolvida', { pendencia_id: id });
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/usuarios', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    const sb = getSupabaseAdmin();
    let createdAuthId: string | null = null;
    let createdFuncId: number | null = null;

    try {
      const schema = z.object({
        nome: z.string().trim().min(2, 'Informe o nome completo (mínimo 2 caracteres).').max(120),
        email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(160),
        senha: z.string().min(6, 'A senha inicial deve ter no mínimo 6 caracteres.').max(128),
        perfil: z.enum(['ADMINISTRADOR', 'GERENCIA', 'FUNCIONARIO']),
      });
      const data = schema.parse(req.body);
      const email = data.email;

      const { data: existingLogin } = await sb
        .from('usuarios')
        .select('id')
        .eq('login', email)
        .maybeSingle();
      if (existingLogin) {
        throw new Error('CONFLICT: Já existe um usuário cadastrado com este e-mail.');
      }

      const { data: createdAuth, error: authErr } = await sb.auth.admin.createUser({
        email,
        password: data.senha,
        email_confirm: true,
        user_metadata: { deve_trocar_senha: true, nome: data.nome },
      });
      if (authErr || !createdAuth?.user) {
        const msg = authErr?.message || 'Erro ao criar conta no Supabase Auth.';
        if (/already.*registered|already.*exists/i.test(msg)) {
          throw new Error(
            'CONFLICT: Este e-mail já está registrado no Supabase Auth. Se ele não aparece na lista abaixo, exclua-o em Authentication → Users no Supabase ou use outro e-mail.'
          );
        }
        throw new Error(`BAD_REQUEST: ${msg}`);
      }
      createdAuthId = createdAuth.user.id;

      const { data: func, error: fErr } = await sb
        .from('funcionarios')
        .insert({ nome: data.nome, ativo: true })
        .select('*')
        .single();
      if (fErr || !func) throw mapPgError(fErr || {}, 'Erro ao criar funcionário');
      createdFuncId = func.id;

      let usrInsert = await sb
        .from('usuarios')
        .insert({
          funcionario_id: func.id,
          auth_id: createdAuth.user.id,
          login: email,
          perfil: data.perfil,
          ativo: true,
          primeiro_acesso: true,
        })
        .select('*')
        .single();
      if (isMissingPrimeiroAcessoCol(usrInsert.error)) {
        usrInsert = await sb
          .from('usuarios')
          .insert({
            funcionario_id: func.id,
            auth_id: createdAuth.user.id,
            login: email,
            perfil: data.perfil,
            ativo: true,
          })
          .select('*')
          .single();
      }
      if (usrInsert.error || !usrInsert.data) {
        throw mapPgError(usrInsert.error || {}, 'Erro ao vincular usuário');
      }
      const usr = usrInsert.data;

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'INSERT',
        anterior: null,
        novo: { id: usr.id, login: usr.login, perfil: usr.perfil, email, primeiro_acesso: true },
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:usuarios');
      res.status(201).json({ ...usr, funcionario_nome: func.nome, email, primeiro_acesso: true });
    } catch (err) {
      // Roll back partial writes so a failed attempt never leaves an orphan Auth/funcionario record
      if (createdFuncId !== null) {
        await sb.from('funcionarios').delete().eq('id', createdFuncId).then(undefined, () => undefined);
      }
      if (createdAuthId !== null) {
        await sb.auth.admin.deleteUser(createdAuthId).catch(() => undefined);
      }
      handleError(res, err);
    }
  });

  app.post('/api/admin/usuarios/:id/enviar-reset', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de usuário inválido.');
      }
      const schema = z.object({
        redirect_to: z.string().url().optional(),
      });
      const data = schema.parse(req.body || {});
      const sb = getSupabaseAdmin();

      const { data: usr, error: uErr } = await sb
        .from('usuarios')
        .select('id, auth_id, login, ativo')
        .eq('id', id)
        .maybeSingle();
      if (uErr || !usr) {
        throw new Error('NOT_FOUND: Usuário não encontrado.');
      }
      if (!usr.auth_id) {
        throw new Error('BAD_REQUEST: Esta conta de acesso já foi excluída.');
      }

      const { data: authUser, error: aErr } = await sb.auth.admin.getUserById(usr.auth_id);
      if (aErr || !authUser?.user?.email) {
        throw new Error('BAD_REQUEST: Não foi possível localizar o e-mail desta conta no Supabase Auth.');
      }
      const email = authUser.user.email.trim();
      if (email.endsWith('.local')) {
        throw new Error('BAD_REQUEST: Este usuário usa um e-mail interno (.local) que não recebe mensagens.');
      }

      let redirectTo = data.redirect_to;
      if (!redirectTo) {
        const origin = req.headers.origin || process.env.APP_URL || '';
        if (origin) {
          redirectTo = `${String(origin).replace(/\/+$/, '')}/redefinir-senha`;
        }
      }
      if (redirectTo) {
        const parsed = new URL(redirectTo);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new Error('BAD_REQUEST: URL de redirecionamento inválida.');
        }
        redirectTo = parsed.toString();
      }

      const { error: resetErr } = await sb.auth.resetPasswordForEmail(
        email,
        redirectTo ? { redirectTo } : undefined
      );
      if (resetErr) {
        throw new Error(`BAD_REQUEST: ${resetErr.message || 'Erro ao enviar e-mail de redefinição.'}`);
      }

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'ENVIAR_RESET_SENHA',
        anterior: null,
        novo: { id: usr.id, login: usr.login, email },
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      res.json({ ok: true, email });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/usuarios/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        perfil: z.enum(['ADMINISTRADOR', 'GERENCIA', 'FUNCIONARIO']).optional(),
        ativo: z.boolean().optional(),
      });
      const data = schema.parse(req.body);
      if (id === req.auth!.usuario.id && data.ativo === false) {
        throw new Error('BAD_REQUEST: Você não pode desativar seu próprio usuário.');
      }
      const sb = getSupabaseAdmin();
      const { data: updated, error } = await sb
        .from('usuarios')
        .update(data)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw mapPgError(error, 'Erro ao atualizar usuário');

      if (data.ativo !== undefined && updated?.funcionario_id) {
        await sb
          .from('funcionarios')
          .update({ ativo: data.ativo })
          .eq('id', updated.funcionario_id)
          .then(undefined, () => undefined);
      }

      await broadcastSync('admin:usuarios');
      res.json(updated);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/usuarios/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de usuário inválido.');
      }
      if (id === req.auth!.usuario.id) {
        throw new Error('BAD_REQUEST: Você não pode excluir sua própria conta.');
      }
      const sb = getSupabaseAdmin();

      const { data: usr, error: uErr } = await sb
        .from('usuarios')
        .select('id, funcionario_id, auth_id, login, perfil')
        .eq('id', id)
        .maybeSingle();
      if (uErr || !usr) {
        throw new Error('NOT_FOUND: Usuário não encontrado.');
      }

      const [tRes, cRes, mRes, oRes, psEntRes, psRecRes, pdRes] = await Promise.all([
        sb.from('turnos').select('id', { count: 'exact', head: true }).eq('usuario_id', id),
        sb.from('registros_checklist').select('id', { count: 'exact', head: true }).eq('usuario_id', id),
        sb.from('movimentacoes_financeiras').select('id', { count: 'exact', head: true }).eq('usuario_id', id),
        sb.from('ocorrencias').select('id', { count: 'exact', head: true }).eq('usuario_id', id),
        sb.from('passagens_servico').select('id', { count: 'exact', head: true }).eq('entregue_por', id),
        sb.from('passagens_servico').select('id', { count: 'exact', head: true }).eq('recebido_por', id),
        sb.from('pendencias').select('id', { count: 'exact', head: true }).eq('resolvida_por', id),
      ]);

      const totalRefs =
        (tRes.count || 0) +
        (cRes.count || 0) +
        (mRes.count || 0) +
        (oRes.count || 0) +
        (psEntRes.count || 0) +
        (psRecRes.count || 0) +
        (pdRes.count || 0);

      if (totalRefs === 0) {
        // Sem histórico vinculado: exclui por completo de usuarios, auth.users e funcionarios (se ocioso)
        const { error: delUsrErr } = await sb.from('usuarios').delete().eq('id', id);
        if (delUsrErr) throw mapPgError(delUsrErr, 'Erro ao excluir usuário');

        if (usr.auth_id) {
          await sb.auth.admin.deleteUser(usr.auth_id).catch((e) => {
            console.error('[Delete User] Falha ao remover auth.users:', e);
          });
        }

        const [fTurnos, fOc] = await Promise.all([
          sb.from('turnos').select('id', { count: 'exact', head: true }).eq('entregue_por', usr.funcionario_id),
          sb.from('ocorrencias').select('id', { count: 'exact', head: true }).eq('responsavel_id', usr.funcionario_id),
        ]);
        if ((fTurnos.count || 0) === 0 && (fOc.count || 0) === 0) {
          await sb.from('funcionarios').delete().eq('id', usr.funcionario_id).then(undefined, () => undefined);
        }

        await appendAudit({
          tabela: 'usuarios',
          operacao: 'EXCLUIR_CONTA',
          anterior: { id: usr.id, login: usr.login, perfil: usr.perfil },
          novo: { modo: 'COMPLETA' },
          usuario_id: req.auth!.usuario.id,
          usuario_login: req.auth!.usuario.login,
          terminal: req.auth!.terminal,
        });

        await broadcastSync('admin:usuarios');
        res.json({ ok: true, historico_preservado: false });
        return;
      }

      // Possui histórico operacional: preserva todos os registros/atividades e exclui o acesso e o login definitivamente
      const sentinelLogin = `excluido_${usr.id}_${Date.now()}@removido.local`;
      const basePatch: Record<string, unknown> = {
        auth_id: null,
        ativo: false,
        login: sentinelLogin,
        excluido_em: new Date().toISOString(),
      };
      let unlinkRes = await sb.from('usuarios').update(basePatch).eq('id', id);
      if (isMissingExcluidoCol(unlinkRes.error)) {
        unlinkRes = await sb
          .from('usuarios')
          .update({ auth_id: null, ativo: false, login: sentinelLogin })
          .eq('id', id);
      }

      if (unlinkRes.error) {
        if (unlinkRes.error.code === '23502' || unlinkRes.error.code === '23503') {
          throw new Error(
            'CONFLICT: Para excluir contas com histórico preservando os registros, execute uma única vez o SQL supabase/migrations/0003_exclusao_usuarios.sql no SQL Editor do Supabase.'
          );
        }
        throw mapPgError(unlinkRes.error, 'Erro ao desvincular login do usuário');
      }

      if (usr.auth_id) {
        const { error: delAuthErr } = await sb.auth.admin.deleteUser(usr.auth_id);
        if (delAuthErr) {
          console.error('[Delete User] Falha ao remover auth.users:', delAuthErr.message);
        }
      }

      await sb
        .from('funcionarios')
        .update({ ativo: false })
        .eq('id', usr.funcionario_id)
        .then(undefined, () => undefined);

      await appendAudit({
        tabela: 'usuarios',
        operacao: 'EXCLUIR_CONTA',
        anterior: { id: usr.id, login: usr.login, perfil: usr.perfil },
        novo: { modo: 'ACESSO_REMOVIDO_HISTORICO_PRESERVADO', registros_vinculados: totalRefs },
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:usuarios');
      res.json({ ok: true, historico_preservado: true, registros_vinculados: totalRefs });
    } catch (err) {
      handleError(res, err);
    }
  });

  const isMissingRpc = (err: { code?: string; message?: string } | null | undefined) =>
    Boolean(
      err &&
        (err.code === 'PGRST202' ||
          err.code === '42883' ||
          /could not find the function|does not exist/i.test(err.message || ''))
    );

  const isProtectedTriggerErr = (err: { message?: string } | null | undefined) =>
    Boolean(err && /registro protegido/i.test(err.message || ''));

  app.delete('/api/admin/turnos/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const sb = getSupabaseAdmin();

      const { data: turno, error: tErr } = await sb
        .from('turnos')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (tErr || !turno) {
        throw new Error('NOT_FOUND: Turno não encontrado.');
      }

      // Collect attachment storage paths before deleting DB rows
      const { data: ocs } = await sb.from('ocorrencias').select('id').eq('turno_id', id);
      const ocIds = (ocs || []).map((o) => o.id);
      let attachmentPaths: string[] = [];
      if (ocIds.length > 0) {
        const { data: anexos } = await sb.from('anexos').select('caminho').in('ocorrencia_id', ocIds);
        attachmentPaths = (anexos || []).map((a) => String(a.caminho)).filter(Boolean);
      }

      const rpcRes = await sb.rpc('admin_excluir_turno', { p_turno_id: id });
      if (rpcRes.error) {
        if (!isMissingRpc(rpcRes.error)) {
          throw mapPgError(rpcRes.error, 'Erro ao excluir turno');
        }
        // Fallback for open shifts when 0005 migration hasn't been executed yet
        if (ocIds.length > 0) {
          await sb.from('anexos').delete().in('ocorrencia_id', ocIds);
          const { error: oDelErr } = await sb.from('ocorrencias').delete().eq('turno_id', id);
          if (oDelErr) throw mapPgError(oDelErr, 'Erro ao remover ocorrências do turno');
        }
        const { data: movs } = await sb
          .from('movimentacoes_financeiras')
          .select('id')
          .eq('turno_id', id);
        if (movs && movs.length > 0) {
          throw new Error(
            'CONFLICT: Este turno possui movimentações financeiras protegidas. Execute supabase/migrations/0005_admin_exclusao_total.sql no SQL Editor do Supabase para liberar a exclusão total pelo admin.'
          );
        }
        await sb.from('registros_checklist').delete().eq('turno_id', id);
        await sb.from('pendencias').delete().eq('turno_id', id);
        const { error: pDelErr } = await sb.from('passagens_servico').delete().eq('turno_id', id);
        if (pDelErr && isProtectedTriggerErr(pDelErr)) {
          throw new Error(
            'CONFLICT: Este turno possui passagem confirmada protegida. Execute supabase/migrations/0005_admin_exclusao_total.sql no SQL Editor do Supabase para liberar a exclusão total pelo admin.'
          );
        }
        const { error: tDelErr } = await sb.from('turnos').delete().eq('id', id);
        if (tDelErr) {
          if (isProtectedTriggerErr(tDelErr)) {
            throw new Error(
              'CONFLICT: Este turno está encerrado e protegido. Execute supabase/migrations/0005_admin_exclusao_total.sql no SQL Editor do Supabase para liberar a exclusão total pelo admin.'
            );
          }
          throw mapPgError(tDelErr, 'Erro ao excluir turno');
        }
      }

      if (attachmentPaths.length > 0) {
        await sb.storage.from(STORAGE_BUCKET).remove(attachmentPaths).catch(() => undefined);
      }

      try {
        const partMap = await loadParticipantesMap(sb);
        if (partMap[String(id)]) {
          delete partMap[String(id)];
          await saveParticipantesMap(sb, partMap);
        }
        const recMap = await loadRecebidoDeMap(sb);
        if (recMap[String(id)]) {
          delete recMap[String(id)];
          await saveRecebidoDeMap(sb, recMap);
        }
        const intMap = await loadInteracoesMap(sb);
        if (intMap[String(id)]) {
          delete intMap[String(id)];
          await saveInteracoesMap(sb, intMap);
        }
      } catch {
        // best-effort cleanup
      }

      await appendAudit({
        tabela: 'turnos',
        operacao: 'EXCLUIR_TURNO_ADMIN',
        anterior: turno as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('turno:excluido', { turno_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/movimentacoes/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de movimentação inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: mov } = await sb
        .from('movimentacoes_financeiras')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!mov) {
        throw new Error('NOT_FOUND: Movimentação não encontrada.');
      }

      const rpcRes = await sb.rpc('admin_excluir_movimentacao', { p_mov_id: id });
      if (rpcRes.error) {
        if (isMissingRpc(rpcRes.error)) {
          throw new Error(
            'CONFLICT: Para excluir lançamentos do caixa pelo admin, execute supabase/migrations/0005_admin_exclusao_total.sql no SQL Editor do Supabase.'
          );
        }
        throw mapPgError(rpcRes.error, 'Erro ao excluir movimentação');
      }

      await appendAudit({
        tabela: 'movimentacoes_financeiras',
        operacao: 'EXCLUIR_MOVIMENTACAO_ADMIN',
        anterior: mov as Record<string, unknown>,
        novo: (rpcRes.data as Record<string, unknown>) || null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('movimentacao:excluida', { movimentacao_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/ocorrencias/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de ocorrência inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: oc } = await sb.from('ocorrencias').select('*').eq('id', id).maybeSingle();
      if (!oc) {
        throw new Error('NOT_FOUND: Ocorrência não encontrada.');
      }

      const { data: anexos } = await sb.from('anexos').select('caminho').eq('ocorrencia_id', id);
      const attachmentPaths = (anexos || []).map((a) => String(a.caminho)).filter(Boolean);

      const rpcRes = await sb.rpc('admin_excluir_ocorrencia', { p_oc_id: id });
      if (rpcRes.error) {
        if (!isMissingRpc(rpcRes.error)) {
          throw mapPgError(rpcRes.error, 'Erro ao excluir ocorrência');
        }
        await sb.from('anexos').delete().eq('ocorrencia_id', id);
        const { error: delErr } = await sb.from('ocorrencias').delete().eq('id', id);
        if (delErr) throw mapPgError(delErr, 'Erro ao excluir ocorrência');
      }

      if (attachmentPaths.length > 0) {
        await sb.storage.from(STORAGE_BUCKET).remove(attachmentPaths).catch(() => undefined);
      }

      await appendAudit({
        tabela: 'ocorrencias',
        operacao: 'EXCLUIR_OCORRENCIA_ADMIN',
        anterior: oc as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('ocorrencia:excluida', { ocorrencia_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/passagens/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de passagem inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: pass } = await sb
        .from('passagens_servico')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!pass) {
        throw new Error('NOT_FOUND: Passagem não encontrada.');
      }

      const rpcRes = await sb.rpc('admin_excluir_passagem', { p_pass_id: id });
      if (rpcRes.error) {
        if (!isMissingRpc(rpcRes.error)) {
          throw mapPgError(rpcRes.error, 'Erro ao excluir passagem');
        }
        const { error: delErr } = await sb.from('passagens_servico').delete().eq('id', id);
        if (delErr) {
          if (isProtectedTriggerErr(delErr)) {
            throw new Error(
              'CONFLICT: Esta passagem já foi confirmada. Execute supabase/migrations/0005_admin_exclusao_total.sql no SQL Editor do Supabase para liberar a exclusão pelo admin.'
            );
          }
          throw mapPgError(delErr, 'Erro ao excluir passagem');
        }
      }

      await appendAudit({
        tabela: 'passagens_servico',
        operacao: 'EXCLUIR_PASSAGEM_ADMIN',
        anterior: pass as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('passagem:excluida', { passagem_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/pendencias/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de pendência inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: pend } = await sb.from('pendencias').select('*').eq('id', id).maybeSingle();
      if (!pend) {
        throw new Error('NOT_FOUND: Pendência não encontrada.');
      }
      const { error: delErr } = await sb.from('pendencias').delete().eq('id', id);
      if (delErr) throw mapPgError(delErr, 'Erro ao excluir pendência');

      await appendAudit({
        tabela: 'pendencias',
        operacao: 'EXCLUIR_PENDENCIA_ADMIN',
        anterior: pend as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('pendencia:excluida', { pendencia_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/checklist/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de registro de checklist inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: reg } = await sb
        .from('registros_checklist')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!reg) {
        throw new Error('NOT_FOUND: Registro de checklist não encontrado.');
      }
      const { error: delErr } = await sb.from('registros_checklist').delete().eq('id', id);
      if (delErr) throw mapPgError(delErr, 'Erro ao excluir registro de checklist');

      await appendAudit({
        tabela: 'registros_checklist',
        operacao: 'EXCLUIR_CHECKLIST_ADMIN',
        anterior: reg as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('checklist:excluido', { registro_id: id });
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/config-turnos', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        nome: z.string().trim().min(2).max(80),
        entrada: z.string().regex(/^\d{2}:\d{2}$/),
        saida: z.string().regex(/^\d{2}:\d{2}$/),
      });
      const data = schema.parse(req.body);
      const sb = getSupabaseAdmin();
      const { data: rec, error } = await sb
        .from('configuracoes_turnos')
        .insert(data)
        .select('*')
        .single();
      if (error) throw mapPgError(error, 'Erro ao salvar turno');
      await broadcastSync('admin:config-turnos');
      res.json(rec);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/config-turnos/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const schema = z.object({
        nome: z.string().trim().min(2).max(80),
        entrada: z.string().regex(/^\d{2}:\d{2}$/),
        saida: z.string().regex(/^\d{2}:\d{2}$/),
      });
      const data = schema.parse(req.body);
      const sb = getSupabaseAdmin();
      const { data: rec, error } = await sb
        .from('configuracoes_turnos')
        .update(data)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw mapPgError(error, 'Erro ao atualizar horário do turno');

      await appendAudit({
        tabela: 'configuracoes_turnos',
        operacao: 'EDITAR_HORARIO_TURNO',
        anterior: { id },
        novo: rec as Record<string, unknown>,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:config-turnos');
      res.json(rec);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/config-turnos/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de turno inválido.');
      }
      const sb = getSupabaseAdmin();
      const { count } = await sb
        .from('turnos')
        .select('id', { count: 'exact', head: true })
        .eq('configuracao_id', id);
      if ((count || 0) > 0) {
        throw new Error(
          `CONFLICT: Este horário já foi usado em ${count} turno(s). Você pode editar o nome e os horários dele ou excluir os turnos vinculados antes.`
        );
      }
      const { error } = await sb.from('configuracoes_turnos').delete().eq('id', id);
      if (error) throw mapPgError(error, 'Erro ao excluir horário de turno');

      await appendAudit({
        tabela: 'configuracoes_turnos',
        operacao: 'EXCLUIR_HORARIO_TURNO',
        anterior: { id },
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:config-turnos');
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/personalizacoes', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const permKeysShape = z.object({
        abrir_turno: z.boolean(),
        fechar_turno: z.boolean(),
        lancar_caixa: z.boolean(),
        lancar_retirada: z.boolean(),
        lancar_ajuste: z.boolean(),
        preencher_checklist: z.boolean(),
        registrar_ocorrencia: z.boolean(),
        resolver_ocorrencia: z.boolean(),
        confirmar_passagem: z.boolean(),
        comentar_passagem: z.boolean(),
        registrar_achados: z.boolean(),
        editar_achados: z.boolean(),
        devolver_achados: z.boolean(),
        ver_historico: z.boolean(),
        ver_relatorios: z.boolean(),
        ver_auditoria: z.boolean(),
        exportar_csv: z.boolean(),
      });

      const paginaSchema = z.object({
        id: z.string().min(3).max(60),
        titulo: z.string().trim().min(2).max(50),
        descricao: z.string().trim().max(240).optional().default(''),
        tipo: z.enum(['ANOTACOES', 'LISTA_TAREFAS', 'LINK']),
        visivel_para: z.array(z.enum(['ADMINISTRADOR', 'GERENCIA', 'FUNCIONARIO'])).min(1),
        conteudo: z.string().max(8000).optional().default(''),
        url_externa: z
          .string()
          .trim()
          .max(500)
          .optional()
          .default('')
          .refine((val) => {
            if (!val) return true;
            try {
              const u = new URL(val);
              return u.protocol === 'https:' || u.protocol === 'http:';
            } catch {
              return false;
            }
          }, 'Informe um link válido começando com https:// ou http://'),
        itens: z
          .array(
            z.object({
              id: z.string().min(1).max(60),
              texto: z.string().trim().min(1).max(200),
              feito: z.boolean(),
              atualizado_por: z.number().int().positive().nullable().optional(),
              atualizado_em: z.string().nullable().optional(),
            })
          )
          .max(100)
          .optional()
          .default([]),
        criado_em: z.string(),
      });

      const schema = z.object({
        valor_inicial_padrao: z.number().int().min(0).max(100_000_000).optional(),
        mensagem_boas_vindas: z.string().trim().max(400).optional(),
        lembrete_fechamento: z.string().trim().max(400).optional(),
        habilitar_achados_perdidos: z.boolean().optional(),
        permitir_comentarios_passagem: z.boolean().optional(),
        aviso_checklist_antes_fechar: z.boolean().optional(),
        alertar_abertura_diferenca: z.boolean().optional(),
        alertar_checklist_recorrente: z.boolean().optional(),
        valor_minimo_alerta_caixa: z.number().int().min(0).max(100_000_000).optional(),
        tema_destaque: z.enum(['roxo349', 'indigo', 'grafite', 'petroleo']).optional(),
        compactar_layout: z.boolean().optional(),
        exigir_observacao_diferenca_caixa: z.boolean().optional(),
        exigir_checklist_para_fechar: z.boolean().optional(),
        permitir_multiplos_participantes: z.boolean().optional(),
        permitir_funcionario_data_passada: z.boolean().optional(),
        categorias_ocorrencia_custom: z.array(z.string().trim().min(2).max(50)).max(25).optional(),
        modulos_ativos: z
          .object({
            checklist: z.boolean(),
            financeiro: z.boolean(),
            ocorrencias: z.boolean(),
            passagem: z.boolean(),
            achados: z.boolean(),
            historico: z.boolean(),
            relatorios: z.boolean(),
          })
          .optional(),
        nomes_abas: z
          .object({
            dashboard: z.string().trim().max(40).optional(),
            turno: z.string().trim().max(40).optional(),
            checklist: z.string().trim().max(40).optional(),
            financeiro: z.string().trim().max(40).optional(),
            ocorrencias: z.string().trim().max(40).optional(),
            passagem: z.string().trim().max(40).optional(),
            achados: z.string().trim().max(40).optional(),
            historico: z.string().trim().max(40).optional(),
            relatorios: z.string().trim().max(40).optional(),
          })
          .optional(),
        permissoes: z
          .object({
            FUNCIONARIO: permKeysShape,
            GERENCIA: permKeysShape,
          })
          .optional(),
        paginas_customizadas: z.array(paginaSchema).max(15).optional(),
      });
      const patch = schema.parse(req.body || {});
      const sb = getSupabaseAdmin();
      const atual = await loadPersonalizacoes(sb);
      const next: PersonalizacoesAdminRecord = {
        ...atual,
        ...patch,
        modulos_ativos: patch.modulos_ativos
          ? { ...atual.modulos_ativos, ...patch.modulos_ativos }
          : atual.modulos_ativos,
        nomes_abas: patch.nomes_abas ?? atual.nomes_abas,
        permissoes: patch.permissoes ?? atual.permissoes,
        paginas_customizadas: patch.paginas_customizadas ?? atual.paginas_customizadas,
        habilitar_achados_perdidos:
          patch.modulos_ativos !== undefined
            ? patch.modulos_ativos.achados
            : (patch.habilitar_achados_perdidos ?? atual.habilitar_achados_perdidos),
      };
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'personalizacoes_admin', valor: JSON.stringify(next) });
      if (error) throw mapPgError(error, 'Erro ao salvar personalizações');

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'ATUALIZAR_PERSONALIZACOES',
        anterior: { tema_destaque: atual.tema_destaque },
        novo: {
          tema_destaque: next.tema_destaque,
          paginas_customizadas: next.paginas_customizadas.length,
        },
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:personalizacoes');
      res.json({ ok: true, personalizacoes: next });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Collaborative endpoints for Admin-created custom pages
  app.patch('/api/paginas-custom/:id/conteudo', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pageId = String(req.params.id || '');
      const schema = z.object({ conteudo: z.string().max(8000) });
      const { conteudo } = schema.parse(req.body || {});
      const { usuario } = req.auth!;
      const sb = getSupabaseAdmin();
      const pers = await loadPersonalizacoes(sb);
      const idx = pers.paginas_customizadas.findIndex((p) => p.id === pageId);
      if (idx === -1) throw new Error('NOT_FOUND: Página não encontrada.');
      const page = pers.paginas_customizadas[idx];
      if (usuario.perfil !== 'ADMINISTRADOR' && !page.visivel_para.includes(usuario.perfil)) {
        throw new Error('FORBIDDEN: Você não tem acesso a esta página.');
      }
      const nextPages = [...pers.paginas_customizadas];
      nextPages[idx] = { ...page, conteudo };
      const nextPers = { ...pers, paginas_customizadas: nextPages };
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'personalizacoes_admin', valor: JSON.stringify(nextPers) });
      if (error) throw mapPgError(error, 'Erro ao salvar anotações');
      await broadcastSync('pagina-custom:atualizada', { id: pageId });
      res.json({ ok: true, pagina: nextPages[idx] });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/paginas-custom/:id/itens', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pageId = String(req.params.id || '');
      const schema = z.object({ texto: z.string().trim().min(1).max(200) });
      const { texto } = schema.parse(req.body || {});
      const { usuario } = req.auth!;
      const sb = getSupabaseAdmin();
      const pers = await loadPersonalizacoes(sb);
      const idx = pers.paginas_customizadas.findIndex((p) => p.id === pageId);
      if (idx === -1) throw new Error('NOT_FOUND: Página não encontrada.');
      const page = pers.paginas_customizadas[idx];
      if (usuario.perfil !== 'ADMINISTRADOR' && !page.visivel_para.includes(usuario.perfil)) {
        throw new Error('FORBIDDEN: Você não tem acesso a esta página.');
      }
      const newItem: ItemPaginaCustomizadaRecord = {
        id: `it_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        texto,
        feito: false,
        atualizado_por: usuario.id,
        atualizado_em: new Date().toISOString(),
      };
      const nextPages = [...pers.paginas_customizadas];
      nextPages[idx] = { ...page, itens: [...(page.itens || []), newItem] };
      const nextPers = { ...pers, paginas_customizadas: nextPages };
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'personalizacoes_admin', valor: JSON.stringify(nextPers) });
      if (error) throw mapPgError(error, 'Erro ao adicionar item');
      await broadcastSync('pagina-custom:atualizada', { id: pageId });
      res.status(201).json({ ok: true, item: newItem, pagina: nextPages[idx] });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/paginas-custom/:id/itens/:itemId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pageId = String(req.params.id || '');
      const itemId = String(req.params.itemId || '');
      const schema = z.object({ feito: z.boolean() });
      const { feito } = schema.parse(req.body || {});
      const { usuario } = req.auth!;
      const sb = getSupabaseAdmin();
      const pers = await loadPersonalizacoes(sb);
      const idx = pers.paginas_customizadas.findIndex((p) => p.id === pageId);
      if (idx === -1) throw new Error('NOT_FOUND: Página não encontrada.');
      const page = pers.paginas_customizadas[idx];
      if (usuario.perfil !== 'ADMINISTRADOR' && !page.visivel_para.includes(usuario.perfil)) {
        throw new Error('FORBIDDEN: Você não tem acesso a esta página.');
      }
      const nextItens = (page.itens || []).map((it) =>
        it.id === itemId
          ? { ...it, feito, atualizado_por: usuario.id, atualizado_em: new Date().toISOString() }
          : it
      );
      const nextPages = [...pers.paginas_customizadas];
      nextPages[idx] = { ...page, itens: nextItens };
      const nextPers = { ...pers, paginas_customizadas: nextPages };
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'personalizacoes_admin', valor: JSON.stringify(nextPers) });
      if (error) throw mapPgError(error, 'Erro ao atualizar item');
      await broadcastSync('pagina-custom:atualizada', { id: pageId });
      res.json({ ok: true, pagina: nextPages[idx] });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/paginas-custom/:id/itens/:itemId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pageId = String(req.params.id || '');
      const itemId = String(req.params.itemId || '');
      const { usuario } = req.auth!;
      const sb = getSupabaseAdmin();
      const pers = await loadPersonalizacoes(sb);
      const idx = pers.paginas_customizadas.findIndex((p) => p.id === pageId);
      if (idx === -1) throw new Error('NOT_FOUND: Página não encontrada.');
      const page = pers.paginas_customizadas[idx];
      if (usuario.perfil !== 'ADMINISTRADOR' && !page.visivel_para.includes(usuario.perfil)) {
        throw new Error('FORBIDDEN: Você não tem acesso a esta página.');
      }
      const nextItens = (page.itens || []).filter((it) => it.id !== itemId);
      const nextPages = [...pers.paginas_customizadas];
      nextPages[idx] = { ...page, itens: nextItens };
      const nextPers = { ...pers, paginas_customizadas: nextPages };
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'personalizacoes_admin', valor: JSON.stringify(nextPers) });
      if (error) throw mapPgError(error, 'Erro ao remover item');
      await broadcastSync('pagina-custom:atualizada', { id: pageId });
      res.json({ ok: true, pagina: nextPages[idx] });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/itens-checklist', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        id: z.number().int().positive().optional(),
        nome: z.string().trim().min(2).max(100),
        ordem: z.number().int().min(0).max(999),
        ativo: z.boolean().optional(),
      });
      const data = schema.parse(req.body);
      const sb = getSupabaseAdmin();
      if (data.id) {
        const { data: rec, error } = await sb
          .from('itens_checklist')
          .update({ nome: data.nome, ordem: data.ordem, ativo: data.ativo ?? true })
          .eq('id', data.id)
          .select('*')
          .single();
        if (error) throw mapPgError(error, 'Erro ao atualizar item');
        await broadcastSync('admin:checklist');
        res.json(rec);
        return;
      }
      const { data: rec, error } = await sb
        .from('itens_checklist')
        .insert({ nome: data.nome, ordem: data.ordem, ativo: data.ativo ?? true })
        .select('*')
        .single();
      if (error) throw mapPgError(error, 'Erro ao adicionar item');
      await broadcastSync('admin:checklist');
      res.json(rec);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/itens-checklist/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('BAD_REQUEST: ID de item inválido.');
      }
      const sb = getSupabaseAdmin();
      const { data: item } = await sb
        .from('itens_checklist')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!item) {
        throw new Error('NOT_FOUND: Item do checklist não encontrado.');
      }

      const rpcRes = await sb.rpc('admin_excluir_item_checklist', { p_item_id: id });
      if (rpcRes.error) {
        if (!isMissingRpc(rpcRes.error)) {
          throw mapPgError(rpcRes.error, 'Erro ao excluir item do checklist');
        }
        const { error: delRegErr } = await sb.from('registros_checklist').delete().eq('item_id', id);
        if (delRegErr) {
          if (isProtectedTriggerErr(delRegErr)) {
            throw new Error(
              'CONFLICT: Este item possui marcações antigas protegidas. Execute supabase/migrations/0007_atualizacao_completa.sql no SQL Editor do Supabase para liberar a exclusão permanente.'
            );
          }
          throw mapPgError(delRegErr, 'Erro ao remover marcações do item');
        }
        const { error: delItemErr } = await sb.from('itens_checklist').delete().eq('id', id);
        if (delItemErr) throw mapPgError(delItemErr, 'Erro ao excluir item do checklist');
      }

      await appendAudit({
        tabela: 'itens_checklist',
        operacao: 'EXCLUIR_ITEM_CHECKLIST_ADMIN',
        anterior: item as Record<string, unknown>,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:checklist');
      res.json({ ok: true, id });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/admin/config-sistema', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        estabelecimento: z.string().trim().min(2).max(120).optional(),
      });
      const data = schema.parse(req.body);
      const sb = getSupabaseAdmin();
      const entries = Object.entries(data).filter(([, v]) => v !== undefined);
      if (entries.length > 0) {
        await sb
          .from('configuracoes_sistema')
          .upsert(entries.map(([chave, valor]) => ({ chave, valor: String(valor) })));
      }
      await broadcastSync('admin:config-sistema');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  const loadPlanosArray = async (sb: ReturnType<typeof getSupabaseAdmin>) => {
    const defaults = [
      { id: 'plano_mensal', nome: 'Mensal', valor_padrao: null as number | null, ativo: true },
      { id: 'plano_trimestral', nome: 'Trimestral', valor_padrao: null as number | null, ativo: true },
      { id: 'plano_semestral', nome: 'Semestral', valor_padrao: null as number | null, ativo: true },
      { id: 'plano_anual', nome: 'Anual', valor_padrao: null as number | null, ativo: true },
      { id: 'plano_diaria', nome: 'Diária / Avulso', valor_padrao: null as number | null, ativo: true },
    ];
    const { data: row } = await sb
      .from('configuracoes_sistema')
      .select('valor')
      .eq('chave', 'planos_academia')
      .maybeSingle();
    if (!row?.valor) return defaults;
    try {
      const parsed = JSON.parse(row.valor);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // ignore
    }
    return defaults;
  };

  app.post('/api/admin/planos', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        nome: z.string().trim().min(2).max(80),
        valor_padrao: z.number().int().min(0).nullable().optional(),
      });
      const data = schema.parse(req.body);
      const sb = getSupabaseAdmin();
      const atual = await loadPlanosArray(sb);
      const novo = {
        id: `plano_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        nome: data.nome,
        valor_padrao: data.valor_padrao ?? null,
        ativo: true,
      };
      const lista = [...atual, novo];
      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'planos_academia', valor: JSON.stringify(lista) });
      if (error) throw mapPgError(error, 'Erro ao salvar plano');

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'CRIAR_PLANO_ADMIN',
        anterior: null,
        novo,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:planos');
      res.status(201).json(novo);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/admin/planos/:id', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const planoId = String(req.params.id || '').trim();
      if (!planoId) throw new Error('BAD_REQUEST: ID de plano inválido.');
      const sb = getSupabaseAdmin();
      const atual = await loadPlanosArray(sb);
      const removido = atual.find((p: { id: string }) => p.id === planoId);
      if (!removido) throw new Error('NOT_FOUND: Plano não encontrado.');
      const lista = atual.filter((p: { id: string }) => p.id !== planoId);

      const { error } = await sb
        .from('configuracoes_sistema')
        .upsert({ chave: 'planos_academia', valor: JSON.stringify(lista) });
      if (error) throw mapPgError(error, 'Erro ao excluir plano');

      await appendAudit({
        tabela: 'configuracoes_sistema',
        operacao: 'EXCLUIR_PLANO_ADMIN',
        anterior: removido,
        novo: null,
        usuario_id: req.auth!.usuario.id,
        usuario_login: req.auth!.usuario.login,
        terminal: req.auth!.terminal,
      });

      await broadcastSync('admin:planos');
      res.json({ ok: true, id: planoId });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/admin/limpar-registros', requireAuth, requireRole('ADMINISTRADOR'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        confirmacao: z.string().trim(),
      });
      const data = schema.parse(req.body || {});
      if (data.confirmacao.toUpperCase() !== 'LIMPAR') {
        throw new Error('BAD_REQUEST: Digite LIMPAR para confirmar a exclusão total dos registros.');
      }

      const sb = getSupabaseAdmin();

      let anexoPaths: string[] = [];
      let backupPaths: string[] = [];
      try {
        const { data: anexos } = await sb.from('anexos').select('caminho');
        anexoPaths = (anexos || []).map((a) => String(a.caminho)).filter(Boolean);
      } catch {
        // best-effort lookup
      }
      try {
        const { data: oldBackups } = await sb.from('backups').select('arquivo');
        backupPaths = (oldBackups || []).map((b) => String(b.arquivo)).filter(Boolean);
      } catch {
        // best-effort lookup
      }

      let achadoPaths: string[] = [];
      try {
        const achados = await loadAchadosList(sb);
        achadoPaths = achados.map((a) => a.foto_caminho).filter((x): x is string => Boolean(x));
      } catch {
        // best-effort lookup
      }

      const rpcRes = await sb.rpc('admin_limpar_todos_registros');
      if (rpcRes.error) {
        if (!isMissingRpc(rpcRes.error)) {
          throw mapPgError(rpcRes.error, 'Erro ao limpar registros');
        }
        const deleteOrder = [
          'anexos',
          'ocorrencias',
          'vendas_planos',
          'movimentacoes_financeiras',
          'registros_checklist',
          'pendencias',
          'passagens_servico',
          'turnos',
          'backups',
          'auditoria',
        ];
        for (const tbl of deleteOrder) {
          const pkCol = tbl === 'vendas_planos' ? 'movimentacao_id' : 'id';
          const { error: delErr } = await sb.from(tbl).delete().neq(pkCol, -1);
          if (delErr) {
            if (isProtectedTriggerErr(delErr)) {
              throw new Error(
                'CONFLICT: Existem registros encerrados protegidos. Execute uma única vez o arquivo supabase/migrations/0007_atualizacao_completa.sql no SQL Editor do Supabase para liberar a limpeza e reiniciar a numeração #1 dos turnos.'
              );
            }
            if (delErr.code === '42P01' || delErr.code === 'PGRST205') {
              continue;
            }
            throw mapPgError(delErr, `Erro ao limpar ${tbl}`);
          }
        }
        await sb
          .from('configuracoes_sistema')
          .delete()
          .in('chave', [
            'turnos_participantes',
            'turnos_recebido_de',
            'passagens_interacoes',
            'passagens_ressalvas_resolvidas',
            'achados_perdidos',
          ]);
      }

      const allFiles = [...anexoPaths, ...backupPaths, ...achadoPaths];
      if (allFiles.length > 0) {
        await sb.storage.from(STORAGE_BUCKET).remove(allFiles).catch(() => undefined);
      }

      await broadcastSync('sistema:limpo');
      res.json({ ok: true, resultado: rpcRes.data || null });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  return app;
}
