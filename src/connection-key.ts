import * as vscode from 'vscode';
import { createKey, serverUrl } from './utils/access';

/**
 * The key that MCP clients send. There is one for each VS Code profile and it stays the same,
 * so that a client has to be set up only once. It is kept in the extension's own storage, which is
 * not part of the settings and is not synced.
 */
const STORAGE_KEY = 'maestroMcp.connectionKey';

let context: vscode.ExtensionContext | undefined;

/** Read each time: another window may have made a new one. */
export function getConnectionKey(): string | undefined {
  return context?.globalState.get<string>(STORAGE_KEY);
}

/** Returns true when there was no key before. */
export async function initConnectionKey(ctx: vscode.ExtensionContext): Promise<boolean> {
  context = ctx;
  if (getConnectionKey()) return false;
  await context.globalState.update(STORAGE_KEY, createKey());
  return true;
}

export async function renewConnectionKey(): Promise<void> {
  await context?.globalState.update(STORAGE_KEY, createKey());
}

/** What a client needs, in the forms that clients ask for. */
export function clientSettings(host: string, port: number, key: string) {
  const url = serverUrl(host, port);
  return {
    json: JSON.stringify(
      { mcpServers: { 'maestro-mcp': { type: 'http', url, headers: { Authorization: `Bearer ${key}` } } } },
      null,
      2,
    ),
    claudeCode: `claude mcp add --scope user --transport http maestro-mcp "${url}" --header "Authorization: Bearer ${key}"`,
    key,
  };
}

export async function copyClientSettings(host: string, port: number): Promise<void> {
  const key = getConnectionKey();
  if (!key) return;
  const settings = clientSettings(host, port, key);
  const pick = await vscode.window.showQuickPick(
    [
      { label: 'JSON', description: 'mcpServers entry with the Authorization header', text: settings.json },
      { label: 'Claude Code command', description: 'claude mcp add … (first remove an older maestro-mcp entry)', text: settings.claudeCode },
      { label: 'Connection key only', description: 'for the header "Authorization: Bearer <key>"', text: settings.key },
    ],
    { title: 'Maestro MCP: Copy Client Settings', placeHolder: 'What does your MCP client need?' },
  );
  if (!pick) return;
  await vscode.env.clipboard.writeText(pick.text);
  vscode.window.showInformationMessage(
    'Maestro MCP: Copied. Whoever has the connection key can control this editor, so do not share it or commit it to a repository.',
  );
}
