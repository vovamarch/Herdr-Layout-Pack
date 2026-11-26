export const basename = path => path.replace(/\/$/, "").split("/").pop() || path;
export const parent = path => path.slice(0, path.lastIndexOf("/")) || "/";
export const join = (root, path) => `${root.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
export const within = (path, root) => path === root || path.startsWith(root.replace(/\/$/, "") + "/");
export const relative = (path, root) => path === root ? "" : path.slice(root.replace(/\/$/, "").length + 1);
export const hidden = path => path.split("/").some(part => part.startsWith("."));
export const documentKey = (path, on) => JSON.stringify([on ?? null, path]);
export const remap = (path, from, to) => within(path, from) ? to + path.slice(from.length) : path;
export function sorted(entries, mode) {
  return [...entries].sort((a, b) => Number(b.dir) - Number(a.dir) ||
    (mode === "modified" ? b.mtime - a.mtime : mode === "size" ? b.size - a.size :
      mode === "type" ? (a.name.split(".").pop()).localeCompare(b.name.split(".").pop()) : 0) || a.name.localeCompare(b.name));
}
export function score(path, query) {
  const text = path.toLowerCase(), needle = query.trim().toLowerCase();
  if (!needle) return 0;
  const name = basename(text);
  if (name === needle) return -10000;
  if (name.startsWith(needle)) return -5000 + path.length;
  if (text.includes(needle)) return -1000 + text.indexOf(needle) + path.length / 100;
  let position = -1, gaps = 0;
  for (const letter of needle) {
    const next = text.indexOf(letter, position + 1);
    if (next < 0) return Infinity;
    gaps += next - position - 1; position = next;
  }
  return gaps + path.length;
}
export function matches(paths, query, showHidden, limit=100) {
  return paths.filter(path => showHidden || !hidden(path)).map(path => ({path, score: score(path, query)}))
    .filter(item => Number.isFinite(item.score)).sort((a,b) => a.score-b.score || a.path.localeCompare(b.path))
    .slice(0, limit).map(item => item.path);
}
export function ancestors(path) {
  const parts = path.split("/"); parts.pop();
  return parts.map((_, index) => parts.slice(0, index+1).join("/"));
}
export function splitWidth(value, width) {
  return Math.max(150, Math.min(value, 600, Math.max(150, width - 300)));
}
export function diskText(doc, value) {
  return doc.crlf ? value.replace(/\r?\n/g, "\r\n") : value;
}
