# Herdr Desktop Layout Pack

A dark, conventional desktop for Herdr with a TTT editor button, a Files-to-TTT
tree, an alternative native Workbench layout, themes and remembered visual sizing.
This uses Herdr's standard layout/mod sharing format; it is not a TUI plugin.

![Schematic preview of the desktop, without personal session information](preview.png)

## What you see

- A left sidebar for the normal Herdr space and agent navigation.
- A top tab bar with Files and Editor buttons in the TTT layout.
- Normal terminal panes in the main area; Editor opens TTT beside them.
- TTT supplies its own conventional menu bar, explorer, tabs and editing controls.
- Alternative layouts include Workbench, the custom Files workspace and personal
  copies of the default and retro visual layouts.
- Source configuration has a dark theme and a 13-point JetBrains Mono font.

## Add this pack

Follow the destination installation's own AGENTS.md for layouts and mods.
The entry layout is ttt-main. There are no package install/restore scripts.

1. Read this recipe and inspect the supplied source and preferences before adding
   them. SHA256SUMS.txt records package file hashes.
2. Explain that the mods run local programs such as sh, Python, Git, hc and TTT,
   read project files and, in Workbench, read agent session history on that machine.
   Open-in-editor actions launch external applications. The TTT binary is downloaded
   from its public upstream release if missing; no credentials are bundled.
3. Copy layouts/, mods/ and themes/ into the destination Herdr app home using
   Herdr's documented flow. Preserve other layouts and mods. Reuse byte-identical
   files; if a differing name is already taken, rename incoming files/references
   consistently rather than overwriting them.
4. Merge keys.json into the destination key map. Preserve unrelated bindings and
   ask before replacing conflicting bindings, as Herdr's own guide requires.
   The snapshot uses macOS keys; adapt only platform assumptions where necessary.
5. Merge the appearance preferences in preferences/herdr-settings.json into the
   destination settings.json. These are fonts, colours, geometry and behaviour,
   not account configuration. Do not replace unrelated settings.
6. Apply only the UI keys in preferences/herdr-ui.json: selected layout, enabled
   panel buttons, sidebar width and collapsed state. Use the app's supported
   commands/shared-state mechanisms while it runs; never replace its shared.json.
7. Check for TTT. The recorded version is 1.13.0. If absent, obtain the platform
   build from https://github.com/eugenioenko/ttt/releases/tag/v1.13.0 and verify
   against manifest.json's recorded SHA-256. Install to a user-writable bin folder
   on PATH. Preserve an existing different version and report it before changing it.
   Do not install the Herdr TUI plugin: mods/ttt-tabs is the desktop integration.
8. With TTT closed, merge preferences/ttt/settings.json and install the supplied
   Markdown Preview source and plugin enablement from preferences/ttt/. Keep any
   other destination plugins and preferences. Do not copy session/recent-file state.
9. Run herdr-app check on each installed mod. Switch to the imported ttt-main
   layout. Check herdr-app status for errors and inspect the running window.
10. Open TTT through Editor. Route right-clicks for its terminal to the program
    with terminal.right_click {to:"program", terminal:<that terminal>}; preserve
    normal Herdr menus elsewhere. Confirm a file opens from Files in TTT.

Only normal layout/mod/preferences are added. Do not recreate agents, named spaces,
tabs, account sign-ins, machine connections, sessions or any source-machine identity.
Do not activate optional/ by default. This pack has not been published anywhere.

## How it behaves

- Editor opens TTT beside the focused terminal, hides it while it stays running,
  and restores it. Each tab can have its own editor.
- Files routes the selected file to the relevant TTT editor through the local
  forwarding helper. It avoids opening a separate editor for every file.
- Workbench is an alternative native Explorer/editor/search/Git arrangement.
- The custom Files workspace remains another choice; the personal pane header
  keeps its styling but creates ordinary terminal splits.
- Layout sizes, divider preferences and selected visual states are already baked
  into the supplied JSON templates. A previous running session is not recreated.
- The TTT Markdown Preview plugin renders an open Markdown buffer in a preview tab.

## Built from

- layouts/: five personal layout templates and their available SVG previews.
- mods/: activity, agent-pane, enable-files, files-editor, files-workspace,
  open-vscode, ttt-files and ttt-tabs.
- themes/: the saved dark/terminal themes.
- keys.json: existing Herdr bindings plus Workbench/editor bindings.
- preferences/: Herdr appearance/UI values and TTT settings/plugin source.
- manifest.json: tested versions, upstream URLs and TTT platform checksums.
- Standard shipped Herdr mods/assets are supplied by Herdr itself.

The included source contains local changes, especially the TTT routing and colour
handling. Preserve these instead of replacing them with an unmodified upstream copy.
Public upstream and licence information is recorded in manifest.json and licenses/.

## Watch out

- This is an agent-added layout pack. Herdr 0.1.18 has no native archive-import UI.
- A theme alone would not carry layouts, file panels, editor integration or keys.
- Generic agent UI/API/product names remain in source; personal agent identities
  and agent launch definitions do not.
- The initial environment was macOS. Some clipboard, Trash and media helpers are
  OS-specific; adapt unsupported assumptions using the destination app's guide.
- Workbench uses gio for Trash, pdftoppm for PDF and ffmpeg/ffprobe for media.
  Python 3 is used by the custom file panels; rg speeds up search.
- Save before closing editors/tabs. Live terminal split trees, open buffers, recent
  folders, connections and authentication were intentionally not packaged.
- optional/neovim is a disabled source/settings reference without its binary or
  launcher. Enabling it later requires its platform installer on a separate layout.
- optional/macos login startup is not enabled unless separately requested.

## Done when

- All eight imported active mods pass the native checker and status has no errors.
- TTT opens/hides/restores with Editor and accepts right-click context menus.
- Files opens a selected file in TTT.
- Workbench and the other imported layouts remain selectable.
- Appearance, keyboard and TTT preferences are applied without replacing accounts,
  named sessions, connections or unrelated destination settings.
- The destination's pre-existing setup remains available.
