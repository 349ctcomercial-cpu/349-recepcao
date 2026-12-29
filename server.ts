import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createApiApp,
  resolveSupabaseAuth,
  type ConnectedTerminalInfo,
  type Perfil,
} from './server/app.ts';

interface WsClientMeta {
  ws: WebSocket;
  userId: number;
  usuarioLogin: string;
  usuarioNome: string;
  perfil: Perfil;
  terminal: string;
  conectadoEm: string;
}

const PORT = Number(process.env.PORT || 3000);
const wsClients = new Map<WebSocket, WsClientMeta>();

function getConnectedTerminals(): ConnectedTerminalInfo[] {
  const list: ConnectedTerminalInfo[] = [];
  for (const meta of wsClients.values()) {
    list.push({
      terminal: meta.terminal,
      usuario_login: meta.usuarioLogin,
      usuario_nome: meta.usuarioNome,
      perfil: meta.perfil,
      conectado_em: meta.conectadoEm,
    });
  }
  return list;
}

function broadcastEvent(type: string, payload?: Record<string, unknown>) {
  const message = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    ...payload,
  });
  for (const [socket] of wsClients) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(message);
    }
  }
}

async function startServer() {
  const app = createApiApp({
    getConnectedTerminals,
    onSyncBroadcast: (reason, extra) => broadcastEvent('sync', { reason, ...extra }),
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let authenticated = false;
    const authTimeout = setTimeout(() => {
      if (!authenticated && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Não autenticado');
      }
    }, 10_000);

    ws.on('message', (raw) => {
      void (async () => {
        try {
          const msg = JSON.parse(raw.toString('utf-8')) as {
            type?: string;
            token?: string;
            terminal?: string;
          };
          if (msg.type === 'auth' && typeof msg.token === 'string') {
            const result = await resolveSupabaseAuth(msg.token, msg.terminal);
            if (!result.ok) {
              ws.close(4001, 'Sessão inválida');
              return;
            }
            const resolved = result.auth;
            authenticated = true;
            clearTimeout(authTimeout);
            wsClients.set(ws, {
              ws,
              userId: resolved.usuario.id,
              usuarioLogin: resolved.usuario.login,
              usuarioNome: resolved.funcionarioNome,
              perfil: resolved.usuario.perfil,
              terminal: resolved.terminal,
              conectadoEm: new Date().toISOString(),
            });
            ws.send(JSON.stringify({ type: 'auth:ok', terminais: getConnectedTerminals() }));
            broadcastEvent('presence', { terminais: getConnectedTerminals() });
            return;
          }
          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        } catch {
          // ignore malformed messages
        }
      })();
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (wsClients.delete(ws)) {
        broadcastEvent('presence', { terminais: getConnectedTerminals() });
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Livro Digital (Supabase) rodando em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
