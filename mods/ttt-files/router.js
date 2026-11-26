// Host-independent routing logic; all effects supplied by the Herdr adapter.
export function createFileRouter(api, bridge) {
  return async function openFile({ path, folder, on = null, tab }) {
    const all = api.terminals();
    const byAddress = new Map(all.map(t => [t.address, t]));
    const tttPath = value => /(?:^|[\\/])ttt(\.exe)?$/i.test(value ?? "");
    const isEditor = t => /^ttt(\.exe)?$/i.test(t?.foreground?.name ?? t?.program?.name ?? "")
      || tttPath(t?.argv?.[0])
      || (t?.argv?.[0] === "env" && t?.argv?.[1] === "-u" && t?.argv?.[2] === "NO_COLOR" && tttPath(t?.argv?.[3]));
    const visible = api.panes().filter(p => p.tab === tab && isEditor(byAddress.get(p.terminal)));
    const hidden = (api.shared("editor.hidden")?.[tab] ?? [])
      .map(address => byAddress.get(address)).filter(t => t?.state === "live" && isEditor(t));
    const pane = visible.find(p => p.focused) ?? visible[0];
    const target = pane ? byAddress.get(pane.terminal) : hidden[0];
    if (target) {
      const inspected = await api.hc(["get", target.address, "--json"]);
      if (inspected.code !== 0) throw new Error(inspected.stderr || "Cannot inspect the TTT editor");
      const process = JSON.parse(inspected.stdout);
      if (!/^ttt(\.exe)?$/i.test(process.foreground?.name ?? "")) throw new Error("The editor process is no longer TTT");
      const pid = process.foreground.pid;
      if (!Number.isInteger(pid) || pid <= 0) throw new Error("Cannot identify the TTT process");
      const result = await api.exec("python3", ["-c", bridge, String(pid), path], { on });
      if (result.code !== 0) throw new Error(result.stderr || "Could not open file in TTT");
      if (!pane) {
        api.run("terminal.keep", { terminal: target.address, place: "right" });
        const kept = { ...api.shared("editor.hidden") };
        kept[tab] = (kept[tab] ?? []).filter(address => address !== target.address);
        api.setShared("editor.hidden", kept);
      }
      api.run("pane.focus", { terminal: target.address });
      return;
    }
    if (on) throw new Error("Open Editor in this remote tab before selecting a file");
    const found = await api.exec("sh", ["-lc", 'command -v ttt || { [ -x "$HOME/.local/bin/ttt" ] && echo "$HOME/.local/bin/ttt"; }'], { on });
    const executable = found.stdout.trim().split("\n").at(-1);
    if (found.code !== 0 || !executable?.startsWith("/")) throw new Error("TTT is not installed");
    const source = api.panes().find(p => p.tab === tab && p.program?.agent)
      ?? api.panes().find(p => p.tab === tab && p.terminal);
    if (!source) throw new Error("No terminal pane exists in this tab");
    api.run("pane.split", { pane: source.pane, direction: "right",
      argv: ["env", "-u", "NO_COLOR", executable, "--new-window", folder, path] });
  };
}
