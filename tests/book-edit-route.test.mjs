import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";

// Real route handlers and validation, with isolated auth and database boundaries.
// Any unexpected write throws; no Supabase configuration or network is needed.
const writes = [];
globalThis.__openshelfTestWrites = writes;
const fakeDb = `
  export function client() {
    return {
      from(table) {
        if (table !== "books") throw Error("Unexpected table: " + table);
        return {
          select() { return this; },
          eq() { return this; },
          update(value) {
            globalThis.__openshelfTestWrites.push(value);
            return this;
          },
          maybeSingle() {
            return { data: { id: "book", status: "pending", uploader_id: "owner" }, error: null };
          },
        };
      },
    };
  }`;
const dataUrl = (source) => "data:text/javascript," + encodeURIComponent(source);
const mock = new Map([
  ["@/lib/auth", "export const getCurrentUser = async () => ({ id: 'owner' });"],
  ["@/lib/supabase/server", fakeDb + "export const createClient = async () => client();"],
  ["@/lib/supabase/admin", fakeDb + "export const createAdminClient = () => client();"],
  ["@/lib/staff", "export const getStaff = async () => ({ id: 'staff' }); export const logModeration = async () => {}; export const addStrike = async () => { throw Error('unexpected strike'); };"],
]);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (mock.has(specifier)) return { url: dataUrl(mock.get(specifier)), shortCircuit: true };
    if (specifier === "@/lib/validation/schemas") return { url: new URL("../src/lib/validation/schemas.ts", import.meta.url).href, shortCircuit: true };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    return nextResolve(specifier, context);
  },
});

const { PATCH } = await import("../src/app/api/books/[id]/route.ts");
const { POST } = await import("../src/app/api/admin/books/[id]/route.ts");
const id = "8f3b255f-fc40-4d8a-a5c3-8b5f228ed84b";
const meta = {
  title: "Sample book", author: "Sample author",
  description: "Synthetic metadata for route testing.",
  categoryId: id, language: "en", publicationYear: "",
  isbn: "", publisher: "", licenseType: "author_owned",
  licenseEvidence: "Synthetic test evidence",
};
const routes = [
  ["owner", PATCH, "PATCH", (value) => value],
  ["staff", POST, "POST", (value) => ({ action: "edit", meta: value })],
];
for (const [name, handler, method, wrap] of routes) {
  const call = (value) => handler(new Request("http://localhost/test", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(wrap(value)),
  }), { params: Promise.resolve({ id }) });

  test(`${name}: invalid or missing download choice returns 400 without writes`, async () => {
    writes.length = 0;
    for (const value of [meta, { ...meta, allowDownload: "false" }, { ...meta, allowDownload: null }]) {
      const response = await call(value);
      assert.equal(response.status, 400);
      assert.equal(writes.length, 0);
    }
  });
  test(`${name}: boolean choice reaches the database update unchanged`, async () => {
    writes.length = 0;
    for (const flag of [false, true]) {
      const response = await call({ ...meta, allowDownload: flag });
      assert.equal(response.status, 200);
      assert.equal(writes.at(-1).allow_download, flag);
    }
    assert.equal(writes.length, 2);
  });
}
