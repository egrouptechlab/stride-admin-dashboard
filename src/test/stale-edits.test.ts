import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(process.cwd(), "src");
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe("stale edits (spec rule 13)", () => {
  it("never key a view on a record's version, which would remount it and hide 'Changed by someone else'", () => {
    // After a 409 the page refreshes to show the fresh record; a key built from `updatedAt` would
    // remount the view, closing the dialog that carries the message.
    // A HistoryTab may be keyed on the version: it only reloads the audit trail, and holds no dialog.
    const offenders = sources(src).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/<(\w+)[^>]*?key=\{[^}]*updatedAt/g)]
        .filter((match) => match[1] !== "HistoryTab")
        .map((match) => `${relative(src, file)}: <${match[1]} key={…updatedAt…}>`)
    );
    expect(offenders).toEqual([]);
  });
});
