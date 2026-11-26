# Files workspace

Personal Herdr Files tile, using Herdr's native GPUI editor and controls.
The layout `agent-splits` shows this module from the usual **Files** button.

## Use

- **Open folder…** opens the macOS folder chooser. **Projects** remembers the
  last twelve chosen folders. **Use active terminal folder** resumes following
  the current terminal. Selected roots are remembered for each Herdr space.
- **Filter / quick open…** searches project filenames and paths, including
  fuzzy abbreviations. Press Enter to open the first result. **Quick open** or
  Cmd+P focuses it while the tile has keyboard focus.
- **Show dotfiles** toggles hidden paths. **Sort** cycles name, modified time,
  type and size; directories stay first.
- Click files to add editor tabs. Switching tabs or projects preserves their
  buffers. Breadcrumbs expand folders; **Reveal** finds the current file.
- Select a tree item, then use **+ File**, **+ Folder**, **Rename**, **Move** or
  **Copy path**. Move and create accept project-relative paths. Parent folders
  must already exist. Rename and move never overwrite an existing destination.
  Renaming an open file or folder updates its tabs without losing unsaved edits.
- Git badges show saved changes. **Git** filters the tree to changed files;
  **Git diff** compares the saved file with HEAD, including staged changes.
  The diff does not include unsaved editor edits. **Editor** returns to editing.
- Drag the narrow divider between tree and editor; its width is remembered.
- **Save** or Cmd+S uses Herdr's atomic snapshot comparison. An external change
  rejects the save and preserves the buffer. **Reload** takes the disk version
  after a dirty-buffer decision. Closing a dirty tab offers Save, Discard or Cancel.

Unsaved buffers are recovered from local Herdr mod storage after reload; recovery
retains the original disk snapshot so an external edit still rejects Save.

## Limits and upkeep

Local macOS file operations require Python 3 and use native exclusive rename.
Git commands read repository state; this module does not stage or commit files.
Remote files are read-only and need Python 3 for browsing. The editor opens up to
twenty tabs; text over 400,000 characters uses a read-only preview, subject to
Herdr's 1 MiB read limit. Search indexes up to 20,000 paths, respects Git ignore
rules, and shows the best 100 results. Individual folder listings stop at 2,000.
Symlink directories are shown as links rather than recursively expanded.

`workspace.js` owns the UI and editor buffers, `model.js` the path/search helpers,
and `fs_backend.py` the filesystem and Git operations. The original `files-editor`
module and a pre-change layout backup remain available for rollback.

Validation:

```sh
python3 -m unittest -v backend_test.py
node --experimental-vm-modules --test workspace.test.mjs
herdr-app check ~/.config/herdr-app/mods/files-workspace
```

Also inspect a live Herdr screenshot: the checker does not exercise async editor
loads or deferred virtual-list rows.
