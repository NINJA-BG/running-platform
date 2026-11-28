import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { FakeDb } from "./fake-firestore";
import { setTestDb } from "@/lib/firebase/admin";
import { deleteFile, pathFromUrl, saveImage } from "@/lib/storage";

const fake = new FakeDb();
setTestDb(fake);
const jpeg = (n: number) => new File([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n)])], "a.jpg", { type: "image/jpeg" });

describe("images in Firestore", () => {
  it("stores, finds and deletes a picture", async () => {
    const { url, path } = await saveImage("avatars/u1", jpeg(2000), "u1");
    expect(url).toMatch(/^\/api\/img\/[0-9a-f-]{36}$/);
    expect(pathFromUrl(url)).toBe(path);
    expect((await fake.doc(path).get()).exists).toBe(true);
    await deleteFile(path);
    expect((await fake.doc(path).get()).exists).toBe(false);
  });
  it("rejects non-images and oversize files", async () => {
    await expect(saveImage("x", new File(["<svg/>"], "a.jpg", { type: "image/jpeg" }))).rejects.toThrow("BAD_FILE_TYPE");
    await expect(saveImage("x", new File(["x"], "a.gif", { type: "image/gif" }))).rejects.toThrow("BAD_FILE_TYPE");
    await expect(saveImage("x", jpeg(950 * 1024))).rejects.toThrow("FILE_TOO_LARGE");
  });
});
