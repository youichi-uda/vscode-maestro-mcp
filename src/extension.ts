import * as vscode from 'vscode';
import { MCPServer } from './server';
import { log, logError, getLogger } from './utils/logger';
import { copyClientSettings, getConnectionKey, initConnectionKey, renewConnectionKey } from './connection-key';
import { checkAddress, serverUrl, type Refusal } from './utils/access';
import { initLicense, enterLicenseCommand, licenseStatusCommand, validateLicense, setLicenseKey, clearLicenseKey, setMemoryLicenseValid } from './license';

let server: MCPServer | null = null;
let running: { host: string; port: number } | null = null;
let statusBarItem: vscode.StatusBarItem;
let toldAboutKey = false;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  log('Maestro MCP activating...');

  toldAboutKey = false;

  // Initialize license system
  initLicense(context);

  const newKey = await initConnectionKey(context);

  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'maestroMcp.toggleServer';
  context.subscriptions.push(statusBarItem);

  context.subscriptions.push(
    vscode.commands.registerCommand('maestroMcp.toggleServer', toggleServer),
    vscode.commands.registerCommand('maestroMcp.showInfo', showInfo),
    vscode.commands.registerCommand('maestroMcp.copyClientSettings', copySettings),
    vscode.commands.registerCommand('maestroMcp.renewConnectionKey', renewKey),
    vscode.commands.registerCommand('maestroMcp.enterLicense', enterLicenseCommand),
    vscode.commands.registerCommand('maestroMcp.licenseStatus', licenseStatusCommand),
  );

  const config = vscode.workspace.getConfiguration('maestroMcp');
  if (config.get<boolean>('autoStart', true)) {
    await startServer();
  } else {
    updateStatusBar(false);
  }
  if (newKey) void offerSettings('Maestro MCP: MCP clients now need a connection key. Copy the settings and put them into your MCP client once.');

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async e => {
      if (e.affectsConfiguration('maestroMcp')) {
        if (server && (e.affectsConfiguration('maestroMcp.port') || e.affectsConfiguration('maestroMcp.host'))) {
          vscode.window.showInformationMessage('Maestro MCP: Restart the server to apply port/host changes.');
        }

        // License key changed via settings UI
        if (e.affectsConfiguration('maestroMcp.licenseKey')) {
          const key = vscode.workspace.getConfiguration('maestroMcp').get<string>('licenseKey');
          if (key) {
            const status = await validateLicense(key);
            if (status.valid) {
              // Move to SecretStorage and clear from settings (more secure)
              await setLicenseKey(key);
              setMemoryLicenseValid(true);
              await vscode.workspace.getConfiguration('maestroMcp').update('licenseKey', '', vscode.ConfigurationTarget.Global);
              vscode.window.showInformationMessage(`Maestro MCP: License activated! ${status.message}. Key moved to secure storage.`);
            } else {
              vscode.window.showErrorMessage(`Maestro MCP: ${status.message}`);
            }
          } else {
            await clearLicenseKey();
          }
        }
      }
    }),
  );

  log('Maestro MCP activated');
}

export async function deactivate(): Promise<void> {
  await stopServer();
}

function address(): { host: string; port: number } {
  const config = vscode.workspace.getConfiguration('maestroMcp');
  return checkAddress(config.get('host', '127.0.0.1'), config.get('port', 3002));
}

/** Where the server is now. The settings only count when it does not run. */
async function copySettings(): Promise<void> {
  let at: { host: string; port: number };
  try {
    at = running ?? address();
  } catch (err) {
    vscode.window.showErrorMessage(`Maestro MCP: ${(err as Error).message}`);
    return;
  }
  await copyClientSettings(at.host, at.port);
}

async function offerSettings(message: string): Promise<void> {
  toldAboutKey = true;
  const copy = 'Copy Client Settings';
  if ((await vscode.window.showInformationMessage(message, copy)) === copy) await copySettings();
}

/** A client that was set up before there was a key. Told once, however often it tries. */
function clientRefused(why: Refusal): void {
  if (why.reason !== 'key' || toldAboutKey) return;
  void offerSettings('Maestro MCP: A program tried to connect without the right connection key and was refused. If it is your MCP client, copy the settings and put them into it.');
}

async function renewKey(): Promise<void> {
  const yes = 'Create New Key';
  const answer = await vscode.window.showWarningMessage(
    'Maestro MCP: Create a new connection key? Every MCP client has to be set up again.',
    { modal: true },
    yes,
  );
  if (answer !== yes) return;
  await renewConnectionKey();
  if (server) {
    await stopServer();
    await startServer();
  }
  await copySettings();
}

async function startServer(): Promise<void> {
  if (server) return;

  try {
    const at = address();
    server = new MCPServer(at.port, at.host, getConnectionKey, clientRefused);
    await server.start();
    running = at;
    updateStatusBar(true, at.port);
  } catch (err) {
    logError('Failed to start MCP server', err);
    server = null;
    updateStatusBar(false);
    vscode.window.showErrorMessage(`Maestro MCP: Failed to start. ${err instanceof Error ? err.message : ''}`);
  }
}

async function stopServer(): Promise<void> {
  if (!server) return;
  await server.stop();
  server = null;
  running = null;
  updateStatusBar(false);
}

async function toggleServer(): Promise<void> {
  if (server) {
    await stopServer();
    vscode.window.showInformationMessage('Maestro MCP: Server stopped');
  } else {
    await startServer();
    if (server) {
      vscode.window.showInformationMessage('Maestro MCP: Server started');
    }
  }
}

function showInfo(): void {
  if (running) {
    void offerSettings(`Maestro MCP: Running on ${serverUrl(running.host, running.port)}`);
  } else {
    vscode.window.showInformationMessage('Maestro MCP: Server is not running');
  }
  getLogger().show();
}

function updateStatusBar(running: boolean, port?: number): void {
  if (running) {
    statusBarItem.text = `$(testing-run-icon) Maestro :${port}`;
    statusBarItem.tooltip = `Maestro MCP — Running on port ${port}. Click to stop.`;
    statusBarItem.backgroundColor = undefined;
  } else {
    statusBarItem.text = '$(testing-unset-icon) Maestro Off';
    statusBarItem.tooltip = 'Maestro MCP — Stopped. Click to start.';
    statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
  }
  statusBarItem.show();
}
