import { beforeEach, describe, expect, it } from "vitest";
import { newApp, newProject } from "./defaults";
import { addVersionComment, publishedOf, publishVersion, deleteVersion, listVersions, MAX_VERSIONS, removeScopeVersions, renameVersion, restoreProject, sameSnapshot, saveVersion } from "./versions";

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
} as Storage;

beforeEach(() => mem.clear());

describe("versions", () => {
  it("saves numbered snapshots, newest first, and skips unchanged saves", () => {
    const p = newProject();
    p.title = "Water Corp";
    const a = saveVersion("s1", p);
    expect(a.created).toBe(true);
    expect(a.version.n).toBe(1);
    expect(saveVersion("s1", p).created).toBe(false);
    p.apps = [newApp({ name: "Workday", type: "Workday", auth: true })];
    const b = saveVersion("s1", p, { note: "Added Workday" });
    expect(b.version.n).toBe(2);
    expect(listVersions("s1").map((v) => v.n)).toEqual([2, 1]);
    expect(listVersions("s1")[0].note).toBe("Added Workday");
    expect(listVersions("other")).toEqual([]);
  });

  it("restores an earlier state without touching later edits to the saved copy, and keeps the current logo", () => {
    const p = newProject();
    p.apps = [newApp({ name: "AD", type: "Microsoft Active Directory", qty: 5 })];
    p.logo = "data:image/png;base64,AAA";
    saveVersion("s1", p);
    expect(listVersions("s1")[0].project.logo).toBeNull();
    p.apps[0].qty = 9;
    p.logo = "data:image/png;base64,BBB";
    const restored = restoreProject(listVersions("s1")[0], p);
    expect(restored.apps[0].qty).toBe(5);
    expect(restored.logo).toBe("data:image/png;base64,BBB");
    expect(sameSnapshot(restored, listVersions("s1")[0].project)).toBe(true);
    expect(p.apps[0].qty).toBe(9);
  });

  it("renames, deletes, caps the history and removes a scope's versions", () => {
    const p = newProject();
    for (let i = 0; i < MAX_VERSIONS + 5; i++) {
      p.title = `v${i}`;
      saveVersion("s1", p);
    }
    const list = listVersions("s1");
    expect(list.length).toBe(MAX_VERSIONS);
    expect(list[0].n).toBe(MAX_VERSIONS + 5);
    renameVersion("s1", list[0].id, " Final ");
    expect(listVersions("s1")[0].note).toBe("Final");
    deleteVersion("s1", list[1].id);
    expect(listVersions("s1").length).toBe(MAX_VERSIONS - 1);
    removeScopeVersions("s1");
    expect(listVersions("s1")).toEqual([]);
  });

  it("publishes one version at a time and keeps notes with their author", () => {
    const p = newProject();
    p.title = "Water Corp";
    const a = saveVersion("s1", p, { author: "Sam" });
    p.title = "Water Corp 2";
    const b = saveVersion("s1", p, { author: "Sam" });
    publishVersion("s1", a.version.id, "Sam");
    publishVersion("s1", b.version.id, "Alex");
    const list = listVersions("s1");
    expect(list.filter((v) => v.published)).toHaveLength(1);
    expect(publishedOf(list)?.n).toBe(2);
    expect(publishedOf(list)?.published?.by).toBe("Alex");
    addVersionComment("s1", b.version.id, "Quote Q-100 sent", "Alex");
    addVersionComment("s1", b.version.id, "  ", "Alex");
    expect(listVersions("s1")[0].comments).toHaveLength(1);
    expect(listVersions("s1")[0].author).toBe("Sam");
  });
});
