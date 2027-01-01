import assert from "node:assert/strict";
import test from "node:test";
import { adminBookActionSchema, bookEditSchema, bookMetaSchema } from "../src/lib/validation/schemas.ts";

const meta = {
  title: "Sample book",
  author: "Sample author",
  description: "A synthetic metadata fixture for validation.",
  categoryId: "8f3b255f-fc40-4d8a-a5c3-8b5f228ed84b",
  language: "en",
  publicationYear: "",
  isbn: "",
  publisher: "",
  licenseType: "author_owned",
  licenseEvidence: "Synthetic test evidence",
};
const schemas = [
  ["upload", (value) => bookMetaSchema.safeParse({ ...value, rightsConfirmed: true }), (r) => r.data.allowDownload],
  ["owner edit", (value) => bookEditSchema.safeParse(value), (r) => r.data.allowDownload],
  ["staff edit", (value) => adminBookActionSchema.safeParse({ action: "edit", meta: value }), (r) => r.data.meta.allowDownload],
];

for (const [name, parse, flag] of schemas) {
  test(`${name}: explicit true and false are preserved`, () => {
    for (const allowDownload of [false, true]) {
      const result = parse({ ...meta, allowDownload });
      assert.equal(result.success, true);
      assert.equal(flag(result), allowDownload);
    }
  });
  test(`${name}: non-boolean values are rejected`, () => {
    for (const allowDownload of ["false", "true", "0", "", 0, 1, null, [], {}]) {
      assert.equal(parse({ ...meta, allowDownload }).success, false, JSON.stringify(allowDownload));
    }
  });
  test(`${name}: omitted download preference is rejected`, () => {
    assert.equal(parse(meta).success, false);
  });
}
