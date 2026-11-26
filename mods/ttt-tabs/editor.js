// The Editor button: runs ttt on the space's machine, or offers to install it there.
import { exec, hc, notify, openOverlay, run, setShared, shared, spaces, focused } from "herdr";

const UNIX_INSTALL = "curl -sSfL https://raw.githubusercontent.com/eugenioenko/ttt/main/install.sh | sh";
const INSTALL = {
  Linux: UNIX_INSTALL, Darwin: UNIX_INSTALL, FreeBSD: UNIX_INSTALL,
  Windows: "scoop install ttt",
};

// Login shell: ~/.local/bin, where the installer puts ttt, is often only on PATH there.
// The @@ marker skips anything a profile prints.
const PROBE = 'echo; echo "@@$(uname -s)|$(command -v ttt || { [ -x "$HOME/.local/bin/ttt" ] && echo "$HOME/.local/bin/ttt"; })"';

async function probe(on) {
  const unix = await exec("sh", ["-lc", PROBE], { on }).catch(() => null);
  const found = unix?.stdout.match(/@@(.*)\|(.*)/);
  // Git Bash on Windows answers too, with Unix-style paths; ask PowerShell instead.
  if (found && !/MINGW|MSYS|CYGWIN/.test(found[1])) return { os: found[1], path: found[2] };
  const win = await exec("powershell", ["-NoProfile", "-Command", "(Get-Command ttt -ErrorAction SilentlyContinue).Source"], { on });
  return { os: "Windows", path: win.stdout.trim() };
}

function offerInstall(os, name) {
  const command = INSTALL[os];
  if (!command) {
    notify({ title: `ttt を自動で導入できません (${os})`, body: "https://github.com/eugenioenko/ttt/releases を確認してください", level: "warning" });
    return;
  }
  // The trailing shell keeps the pane open, so the installer's output stays readable.
  const argv = os === "Windows"
    ? ["powershell", "-NoProfile", "-NoExit", "-Command", command]
    : ["sh", "-lc", `${command}; exec "\${SHELL:-sh}"`];
  openOverlay({
    mod: "confirm", kind: "dialog", width: 520, height: 230,
    props: {
      title: "ttt をインストールしますか？",
      detail: `${name} (${os}) に ttt がありません。Confirm を押すと、そのマシンの新しいペインで次を実行します。インストール後に Editor をもう一度押してください。\n\n${command}`,
      command: { name: "pane.split", args: { direction: "right", argv } },
    },
  });
}

export async function openEditor(machine) {
  const folder = focused()?.cwd || spaces().find(s => s.active)?.folder;
  try {
    const { os, path } = await probe(machine);
    if (path) {
      // Herdr-core may inherit NO_COLOR from its launching agent. TTT reads it
      // at startup, so themes and syntax colours otherwise remain monochrome.
      const options = ["--new-window", ...(folder ? [folder] : [])];
      const argv = os === "Windows" ? [path, ...options] : ["env", "-u", "NO_COLOR", path, ...options];
      run("pane.split", { direction: "right", argv });
    }
    else offerInstall(os, machine ?? "このPC");
  } catch (e) {
    notify({ title: "ttt を確認できません", body: String(e), level: "error" });
  }
}

// Hiding takes only the pane away: ttt keeps running, unsaved edits included.
// shortcut: closing the tab leaves its hidden ttt running, sweep "editor.hidden" if that piles up.
export function hideEditors(tab, editors) {
  for (const { terminal } of editors) run("terminal.park", { terminal });
  setShared("editor.hidden", { ...shared("editor.hidden"), [tab]: editors.map((p) => p.terminal) });
}

async function alive(terminal) {
  const r = await hc(["get", terminal, "--json"]);
  const text = r.stdout + r.stderr;
  if (text.includes("not_found")) return false;
  if (r.code) throw new Error(text); // unreachable, not gone: keep the entry for later
  return JSON.parse(r.stdout).state === "live";
}

export async function showOrOpenEditor(tab, machine) {
  try {
    const { [tab]: hidden = [], ...rest } = shared("editor.hidden") ?? {};
    const live = [];
    for (const terminal of hidden) if (await alive(terminal)) live.push(terminal);
    setShared("editor.hidden", rest);
    for (const terminal of live) run("terminal.keep", { terminal, place: "right" });
    if (!live.length) await openEditor(machine);
  } catch (e) {
    notify({ title: "ttt を確認できません", body: String(e), level: "error" });
  }
}
