// One version's notes out of CHANGELOG.md, for release_notes.txt. 3DS:ATLAS's Changelogger reads
// that file after an update and heads it with the module's name and version, so the heading stays out.

export function releaseNotes(changelog, version) {
  const lines = changelog.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.startsWith("## ") && l.slice(3).trim().split(/\s+/)[0] === version);
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
}
