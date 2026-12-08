import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { normalizeUrl, parseJobTrackerMarkdown } from "./tracker-parser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const realTrackerPath = path.resolve(__dirname, "..", "..", "job-tracker.md");

test("normalizeUrl removes trailing slash and tracking params", () => {
  assert.equal(
    normalizeUrl("https://www.linkedin.com/jobs/view/4499290526/?utm_source=abc&trackingId=xyz"),
    "https://www.linkedin.com/jobs/view/4499290526",
  );
  assert.equal(
    normalizeUrl("https://id.jobstreet.com/id/job/96106652/"),
    "https://id.jobstreet.com/id/job/96106652",
  );
});

test("parseJobTrackerMarkdown parses all rows from real job-tracker.md including multi-position LinkedIn Post", () => {
  const md = fs.readFileSync(realTrackerPath, "utf8");
  const rows = parseJobTrackerMarkdown(md);

  assert.ok(rows.length >= 47, `Expected at least 47 rows, got ${rows.length}`);

  // Pastikan 2 posisi di LinkedIn Post yang sama tetap punya key (url, title) unik
  const sharedUrl =
    "https://www.linkedin.com/feed/update/urn:li:activity:7534798729447456768";
  const atsRows = rows.filter((r) => r.url === sharedUrl);
  assert.equal(atsRows.length, 2);
  assert.notEqual(atsRows[0].title, atsRows[1].title);

  // Pastikan entri Applied ter-parse lengkap dengan channel, CV, dan gaji
  const kamoro = rows.find((r) => r.company.includes("Kamoro"));
  assert.ok(kamoro);
  assert.equal(kamoro.status, "Applied");
  assert.equal(kamoro.apply_channel, "Jobstreet");
  assert.equal(kamoro.applied_cv, "AE");
  assert.equal(kamoro.applied_salary, "Rp 7 jt");
  assert.ok(kamoro.applied_at);

  const chicken = rows.find((r) => r.company.includes("Chicken Crush"));
  assert.ok(chicken);
  assert.equal(chicken.status, "Applied");
  assert.equal(chicken.apply_channel, "Glints");
  assert.equal(chicken.applied_cv, "DA");

  // Pastikan angka gaji koma Indonesia (Rp 6,25 jt / Rp 5,75 jt) tidak terpotong di koma
  const taptalk = rows.find((r) => r.company.includes("Taptalk"));
  assert.ok(taptalk);
  assert.equal(taptalk.listed_salary, "Rp 5-7 jt");
  assert.equal(taptalk.target_salary, "Rp 5,75 jt");

  const cargo = rows.find((r) => r.company.includes("Global Yimi Cargo"));
  assert.ok(cargo);
  assert.equal(cargo.target_salary, "Rp 6,25 jt");
});
