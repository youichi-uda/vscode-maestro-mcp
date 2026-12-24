import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as vscode from 'vscode';
import { z } from 'zod';
import { applyAndSave, errorResult } from '../utils/edit-helpers';
import { mayMatch, replaceText, searchRegex } from '../utils/text';
import { resolveFileUri, uriToDisplayPath } from '../utils/uri-helpers';

export function registerRefactorTools(server: McpServer): void {
  server.tool(
    'apply_workspace_edit',
    'Apply text edits across multiple files at once and save those files. Each entry specifies a file and a list of edits (range + newText).',
    {
      edits: z.array(z.object({
        uri: z.string().describe('File path or URI'),
        changes: z.array(z.object({
          startLine: z.number().describe('Start line (0-based)'),
          startCharacter: z.number().default(0).describe('Start column'),
          endLine: z.number().describe('End line (0-based)'),
          endCharacter: z.number().describe('End column'),
          newText: z.string().describe('Replacement text'),
        })),
      })).describe('Array of file edits'),
    },
    async ({ edits }) => {
      const wsEdit = new vscode.WorkspaceEdit();
      const filesSummary: string[] = [];

      for (const fileEdit of edits) {
        const fileUri = resolveFileUri(fileEdit.uri);
        for (const change of fileEdit.changes) {
          const range = new vscode.Range(
            change.startLine, change.startCharacter,
            change.endLine, change.endCharacter,
          );
          wsEdit.replace(fileUri, range, change.newText);
        }
        filesSummary.push(`${uriToDisplayPath(fileUri)}: ${fileEdit.changes.length} edits`);
      }

      const problem = await applyAndSave(wsEdit);
      if (problem) return errorResult(problem);

      return {
        content: [{ type: 'text' as const, text: JSON.stringify({
          applied: true,
          files: filesSummary,
        }, null, 2) }],
      };
    },
  );

  server.tool(
    'find_and_replace',
    'Find and replace text across files in the workspace.',
    {
      search: z.string().describe('Text to search for'),
      replace: z.string().describe('Replacement text'),
      isRegex: z.boolean().default(false).describe('Treat search as regex'),
      caseSensitive: z.boolean().default(false).describe('Case-sensitive matching'),
      include: z.string().optional().describe('Glob pattern for files to include'),
      exclude: z.string().optional().describe('Glob pattern for files to exclude'),
      maxFiles: z.number().default(50).describe('Maximum number of files to modify'),
      dryRun: z.boolean().default(true).describe('Preview changes without applying. Set false to apply.'),
    },
    async ({ search, replace, isRegex, caseSensitive, include, exclude, maxFiles, dryRun }) => {
      const pattern = include ?? '**/*';
      const excludePattern = exclude ?? '**/node_modules/**';
      const files = await vscode.workspace.findFiles(pattern, excludePattern);

      const regex = searchRegex(search, isRegex, caseSensitive);

      const results: Array<{ file: string; matches: number; replacements: Array<{ line: number; before: string; after: string }> }> = [];
      const wsEdit = new vscode.WorkspaceEdit();
      let totalMatches = 0;
      let fileCount = 0;
      let limitReached = false;

      for (const fileUri of files) {
        try {
          // Opening a file in VS Code is slow; most have no match.
          const opened = vscode.workspace.textDocuments.some(d => d.uri.toString() === fileUri.toString());
          if (!opened && !mayMatch(await vscode.workspace.fs.readFile(fileUri), regex)) continue;
          const doc = await vscode.workspace.openTextDocument(fileUri);
          const fileReplacements: Array<{ line: number; before: string; after: string }> = [];

          for (let i = 0; i < doc.lineCount; i++) {
            const line = doc.lineAt(i);
            const lineText = line.text;
            regex.lastIndex = 0;

            if (regex.test(lineText)) {
              if (fileCount >= maxFiles) {
                limitReached = true;
                break;
              }
              regex.lastIndex = 0;
              const newText = replaceText(lineText, regex, replace, isRegex);
              fileReplacements.push({
                line: i,
                before: lineText.trim(),
                after: newText.trim(),
              });

              if (!dryRun) {
                wsEdit.replace(doc.uri, line.range, newText);
              }
            }
          }

          if (fileReplacements.length > 0) {
            results.push({
              file: uriToDisplayPath(fileUri),
              matches: fileReplacements.length,
              replacements: fileReplacements.slice(0, 20), // Limit per file
            });
            totalMatches += fileReplacements.length;
            fileCount++;
          }
          if (limitReached) break;
        } catch {
          // Skip binary or unreadable files
        }
      }

      if (!dryRun && totalMatches > 0) {
        const problem = await applyAndSave(wsEdit);
        if (problem) return errorResult(problem);
      }

      return {
        content: [{ type: 'text' as const, text: JSON.stringify({
          dryRun,
          totalMatches,
          filesAffected: results.length,
          ...(limitReached && { limitReached: `More files match. Only the first ${maxFiles} are listed${dryRun ? '' : ' and changed'}; raise maxFiles for the rest.` }),
          results,
        }, null, 2) }],
      };
    },
  );
}
