# Changelog

## 1.0.3 (2026-12-30)

We recommend updating soon. **After updating, your MCP client has to be set up again once:** run "Maestro MCP: Copy Client Settings" and put the copied settings into the client.

### Changed
- The local connection is checked more strictly: MCP clients send a connection key. It is made for you, and stays the same after restarts
- New commands: "Copy Client Settings" and "Create New Connection Key"
- `maestroMcp.port` must be a whole number from 1 to 65535
- `maestroMcp.host` accepts only addresses of this computer, and can no longer be set in a workspace
- Each client has its own connection. With several clients at the same time, answers no longer get mixed up. A tool category is enabled for the client that asked for it
- Git tools do not accept a branch, commit or file name to check out that starts with `-` (`-` alone still goes back to the branch before)
- `git_log` has `all` for the commits of all branches
- Updated the MCP SDK and other libraries

## 1.0.2 (2026-12-25)

### Fixed
- `find_and_replace` said it was done but did not save the changed files. It now saves them, and reports an error if it cannot
- `find_and_replace` with plain text changed `$&`, `$1` and similar in the replacement
- `find_and_replace` could miss files without saying so. It now looks at all files and says when more than `maxFiles` match
- `replace_lines`, `insert_text`, `replace_selection` and `apply_workspace_edit` report an error when the file could not be saved
- `apply_workspace_edit` and `find_and_replace` no longer save other files you are working on
- `create_file` with `overwrite`, `copy_file` and `move_file` no longer replace a file that has unsaved changes in the editor
- Files in another encoding (such as Shift_JIS opened as UTF-8) are no longer saved with broken text
- `search_text` says so when it did not search all files

## 1.0.0 (2026-03-14)

Initial public release.

### Features
- 100+ tools across 25 categories
- Dynamic tool loading with `manage_tool_categories`
- Premium license gating via Gumroad for LSP provider tools
- Streamable HTTP MCP transport (session-based)
- Free tier: files, editing, terminal, editor, diagnostics, debug, git, and more
- Premium tier: completion, hover, signature, code actions, navigation, symbols, formatting, semantic tokens, document features

### Free Categories (16)
Files, editing, terminal, editor, diagnostics, debug, git, selection, diff, tasks, notifications, settings, refactor, snippets, testing, tabs/layout

### Premium Categories (9)
Completion, hover, signature, code actions, navigation, symbols, formatting, semantic, document features
