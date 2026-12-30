import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { randomUUID, webcrypto } from 'crypto';
import { log, logError } from './utils/logger';
import { isLocalHost, refusal, serverUrl, type Refusal } from './utils/access';
import { ToolRegistry } from './tool-registry';

// Free-tier tool modules
import { registerFileTools } from './tools/file-tools';
import { registerEditTools } from './tools/edit-tools';
import { registerTerminalTools } from './tools/terminal-tools';
import { registerEditorTools } from './tools/editor-tools';
import { registerDebugTools } from './tools/debug-tools';
import { registerUtilityTools } from './tools/utility-tools';
import { registerGitTools } from './tools/git-tools';
import { registerSelectionTools } from './tools/selection-tools';
import { registerDiffTools } from './tools/diff-tools';
import { registerTaskTools } from './tools/task-tools';
import { registerNotificationTools } from './tools/notification-tools';
import { registerSettingsTools } from './tools/settings-tools';
import { registerRefactorTools } from './tools/refactor-tools';
import { registerSnippetTools } from './tools/snippet-tools';
import { registerTestTools } from './tools/test-tools';
import { registerWebviewTools } from './tools/webview-tools';

// Premium tool modules
import { registerCompletionTools } from './tools/completion-tools';
import { registerHoverTools } from './tools/hover-tools';
import { registerSignatureTools } from './tools/signature-tools';
import { registerCodeActionTools } from './tools/code-action-tools';
import { registerNavigationTools } from './tools/navigation-tools';
import { registerSymbolTools } from './tools/symbol-tools';
import { registerFormattingTools } from './tools/formatting-tools';
import { registerSemanticTools } from './tools/semantic-tools';
import { registerDocumentTools } from './tools/document-tools';

import type http from 'http';

// The SDK expects it. Older versions of VS Code run extensions without it.
(globalThis as { crypto?: unknown }).crypto ??= webcrypto;

function rpcError(res: express.Response, status: number, code: number, message: string): void {
  res.status(status).json({ jsonrpc: '2.0', error: { code, message }, id: null });
}

interface Session {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  /** Requests that are being answered, an open event stream included. */
  open: number;
  lastUsed: number;
}

/** Clients often go away without a word. Above this number the one that was quiet longest is closed. */
const MAX_SESSIONS = 50;

export class MCPServer {
  private app: express.Application;
  private httpServer: http.Server | null = null;
  private sessions = new Map<string, Session>();

  constructor(
    private port: number,
    private host: string,
    private getKey: () => string | undefined,
    private onRefused: (why: Refusal) => void = () => {},
  ) {
    this.app = express();
    this.app.disable('x-powered-by');
    this.app.set('query parser', false);
    // Before anything of the request is read
    this.app.use((req, res, next) => {
      const why = refusal(req, this.actualPort(), this.getKey());
      if (!why) return next();
      log(`[MCPServer] Refused a request (${why.reason})`);
      res.setHeader('Connection', 'close');
      rpcError(res, why.status, -32001, why.message);
      this.onRefused(why);
    });
    this.app.use(express.json());
    this.setupRoutes();
  }

  private actualPort(): number {
    const address = this.httpServer?.address();
    return address && typeof address === 'object' ? address.port : this.port;
  }

  /** Every connection has a server of its own, so that an answer can only go to who asked. */
  private createMcpServer(): McpServer {
    const mcpServer = new McpServer(
      { name: 'vscode-maestro-mcp', version: '0.2.0' },
      { capabilities: { logging: {}, tools: { listChanged: true } } },
    );
    this.setupTools(mcpServer);
    return mcpServer;
  }

  private setupTools(mcpServer: McpServer): void {
    const registry = new ToolRegistry(mcpServer);

    // ── Always-on: category management ──
    registry.registerMetaTool();

    // ── Free-tier categories (enabled by default) ──

    registry.registerCategory(
      'files',
      'File operations: list, find, search, read, create, copy, move, delete',
      true,
      registerFileTools,
    );

    registry.registerCategory(
      'editing',
      'Text editing: replace lines, insert text, undo',
      true,
      registerEditTools,
    );

    registry.registerCategory(
      'terminal',
      'Terminal: execute commands, read output, list terminals',
      true,
      registerTerminalTools,
    );

    registry.registerCategory(
      'editor',
      'Editor & workspace: focus, workspace info, output channels, VS Code commands',
      true,
      registerEditorTools,
    );

    registry.registerCategory(
      'diagnostics',
      'Diagnostics, document open, and editor state',
      true,
      registerUtilityTools,
    );

    registry.registerCategory(
      'debug',
      'Debug sessions: list, start, stop, restart',
      false,
      registerDebugTools,
    );

    registry.registerCategory(
      'git',
      'Git: status, diff, log, show, blame, commit, branch, checkout, stash',
      false,
      registerGitTools,
    );

    registry.registerCategory(
      'selection',
      'Selection & cursor: get/replace selection, set cursor, select range, clipboard',
      false,
      registerSelectionTools,
    );

    registry.registerCategory(
      'diff',
      'Diff: compare files side by side, get unsaved changes',
      false,
      registerDiffTools,
    );

    registry.registerCategory(
      'tasks',
      'VS Code tasks: list and run configured tasks',
      false,
      registerTaskTools,
    );

    registry.registerCategory(
      'notifications',
      'User interaction: messages, input boxes, quick picks, progress',
      false,
      registerNotificationTools,
    );

    registry.registerCategory(
      'settings',
      'VS Code settings, extensions, and keybindings',
      false,
      registerSettingsTools,
    );

    registry.registerCategory(
      'refactor',
      'Multi-file edits and find & replace across workspace',
      false,
      registerRefactorTools,
    );

    registry.registerCategory(
      'snippets',
      'Snippet insertion and surround-with-snippet',
      false,
      registerSnippetTools,
    );

    registry.registerCategory(
      'testing',
      'Test Explorer: list tests, run/debug tests, coverage, view results',
      false,
      registerTestTools,
    );

    registry.registerCategory(
      'tabs-layout',
      'Tabs, editor layout, panels, markdown preview, URL browser',
      false,
      registerWebviewTools,
    );

    // ── Premium categories (disabled by default, require license) ──

    registry.registerCategory(
      'completion',
      'Code completion provider [Premium]',
      false,
      registerCompletionTools,
      true,
    );

    registry.registerCategory(
      'hover',
      'Hover information provider [Premium]',
      false,
      registerHoverTools,
      true,
    );

    registry.registerCategory(
      'signature',
      'Signature help provider [Premium]',
      false,
      registerSignatureTools,
      true,
    );

    registry.registerCategory(
      'code-actions',
      'Code actions and CodeLens providers [Premium]',
      false,
      registerCodeActionTools,
      true,
    );

    registry.registerCategory(
      'navigation',
      'Go to definition, find references, call hierarchy [Premium]',
      false,
      registerNavigationTools,
      true,
    );

    registry.registerCategory(
      'symbols',
      'Document symbols and workspace symbol search [Premium]',
      false,
      registerSymbolTools,
      true,
    );

    registry.registerCategory(
      'formatting',
      'Document formatting and rename [Premium]',
      false,
      registerFormattingTools,
      true,
    );

    registry.registerCategory(
      'semantic',
      'Semantic tokens and inlay hints [Premium]',
      false,
      registerSemanticTools,
      true,
    );

    registry.registerCategory(
      'document-features',
      'Document links, colors, and folding ranges [Premium]',
      false,
      registerDocumentTools,
      true,
    );
  }

  private setupRoutes(): void {
    // POST /mcp — client-to-server messages
    this.app.post('/mcp', async (req, res) => {
      const sessionId = req.headers['mcp-session-id'];
      if (sessionId !== undefined) return this.answer(req, res);
      if (!isInitializeRequest(req.body)) {
        return rpcError(res, 400, -32000, 'No session. Send an initialize request first');
      }
      if (!(await this.makeRoom())) {
        return rpcError(res, 503, -32000, 'Too many connections');
      }

      const server = this.createMcpServer();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          const session: Session = { server, transport, open: 0, lastUsed: Date.now() };
          this.sessions.set(id, session);
          this.track(session, res);
          log(`[MCPServer] Session created (${this.sessions.size} open)`);
        },
      });
      transport.onclose = () => {
        if (transport.sessionId && this.sessions.delete(transport.sessionId)) {
          log(`[MCPServer] Session closed (${this.sessions.size} open)`);
        }
      };
      await this.handle(transport, req, res, () => server.connect(transport));
    });

    // GET /mcp — SSE stream for server-to-client notifications; DELETE /mcp — close session
    this.app.get('/mcp', (req, res) => this.answer(req, res));
    this.app.delete('/mcp', (req, res) => this.answer(req, res));

    // A body that cannot be read, and anything else that goes wrong before a session answers
    this.app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (res.headersSent) return next(err);
      logError('Bad request', err);
      rpcError(res, err?.status ?? 500, -32700, err?.status === 413 ? 'Request too large' : 'Bad request');
    });
  }

  private async answer(req: express.Request, res: express.Response): Promise<void> {
    const session = this.sessions.get(String(req.headers['mcp-session-id']));
    // 404 tells the client to start a new session
    if (!session) return rpcError(res, 404, -32001, 'Session not found');
    this.track(session, res);
    await this.handle(session.transport, req, res);
  }

  private async handle(
    transport: StreamableHTTPServerTransport,
    req: express.Request,
    res: express.Response,
    before?: () => Promise<void>,
  ): Promise<void> {
    try {
      await before?.();
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logError(`Error handling ${req.method} /mcp`, error);
      if (!res.headersSent) rpcError(res, 500, -32603, 'Internal server error');
    }
  }

  private track(session: Session, res: express.Response): void {
    session.open++;
    session.lastUsed = Date.now();
    res.once('close', () => {
      session.open--;
      session.lastUsed = Date.now();
    });
  }

  private async makeRoom(): Promise<boolean> {
    if (this.sessions.size < MAX_SESSIONS) return true;
    const idle = [...this.sessions.entries()].filter(([, s]) => s.open === 0).sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
    if (!idle) return false;
    this.sessions.delete(idle[0]);
    await idle[1].server.close().catch(() => { /* ignore */ });
    return true;
  }

  async start(): Promise<void> {
    if (!isLocalHost(this.host)) {
      throw new Error(`maestroMcp.host must be 127.0.0.1, localhost or ::1, not "${this.host}"`);
    }
    return new Promise((resolve, reject) => {
      this.httpServer = this.app.listen(this.port, this.host, () => {
        log(`MCP server started on ${serverUrl(this.host, this.actualPort())} (session mode)`);
        resolve();
      });
      this.httpServer.on('error', (err) => {
        logError('Server error', err);
        reject(err);
      });
    });
  }

  async stop(): Promise<void> {
    for (const [id, session] of [...this.sessions]) {
      this.sessions.delete(id);
      try { await session.server.close(); } catch { /* ignore */ }
    }

    return new Promise((resolve) => {
      if (this.httpServer) {
        this.httpServer.close(() => {
          log('MCP server stopped');
          resolve();
        });
        this.httpServer.closeAllConnections?.();
      } else {
        resolve();
      }
    });
  }
}
