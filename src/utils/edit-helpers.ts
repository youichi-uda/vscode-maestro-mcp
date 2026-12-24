import * as vscode from 'vscode';
import { isMisread } from './text';
import { uriToDisplayPath } from './uri-helpers';

export function errorResult(text: string) {
  return { content: [{ type: 'text' as const, text }], isError: true };
}

/** Why a file must not be edited, or undefined. */
async function refusal(doc: vscode.TextDocument): Promise<string | undefined> {
  if (doc.uri.scheme !== 'file' || !doc.getText().includes('\uFFFD')) return undefined;
  if (!isMisread(doc.getText(), await vscode.workspace.fs.readFile(doc.uri))) return undefined;
  return `${uriToDisplayPath(doc.uri)} is not in the encoding VS Code opened it with, so saving it would destroy its text. ` +
    'Nothing was changed. Reopen it with the right encoding (or set files.encoding) and try again.';
}

export async function saveDocument(doc: vscode.TextDocument): Promise<string | undefined> {
  if (doc.isUntitled) return undefined;
  if ((await doc.save()) && !doc.isDirty) return undefined;
  return `${uriToDisplayPath(doc.uri)} was changed in the editor but could not be saved. ` +
    'The file on disk is unchanged. It may be read-only, or it was changed on disk by another program.';
}

/**
 * Applies an edit and saves the files in it, and no others.
 * Returns what went wrong, or undefined.
 */
export async function applyAndSave(edit: vscode.WorkspaceEdit): Promise<string | undefined> {
  const docs: vscode.TextDocument[] = [];
  for (const [uri] of edit.entries()) docs.push(await vscode.workspace.openTextDocument(uri));
  for (const doc of docs) {
    const reason = await refusal(doc);
    if (reason) return reason;
  }
  if (!(await vscode.workspace.applyEdit(edit))) return 'Failed to apply edit. Nothing was changed.';
  const failed: string[] = [];
  for (const doc of docs) {
    const reason = await saveDocument(doc);
    if (reason) failed.push(reason);
  }
  if (failed.length === 0) return undefined;
  return failed.length < docs.length
    ? `${failed.join('\n')}\nThe other ${docs.length - failed.length} files were saved.`
    : failed.join('\n');
}

/** Whether a file can be edited at all, for tools that edit through the editor. */
export const editRefusal = refusal;

/** The reason not to replace a file that has unsaved changes in the editor. */
export function unsavedChanges(uri: vscode.Uri): string | undefined {
  const doc = vscode.workspace.textDocuments.find((d) => d.isDirty && d.uri.toString() === uri.toString());
  return doc && `${uriToDisplayPath(uri)} has unsaved changes in the editor. Nothing was changed. ` +
    'Save or revert them first, or change the file with replace_lines.';
}
