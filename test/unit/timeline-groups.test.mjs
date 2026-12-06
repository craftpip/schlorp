import test from "node:test";
import assert from "node:assert/strict";
import { calendarSeason, dateTimelineGroups } from "../../web/src/lib/timelineGroups.js";

const item = (date) => ({ created: date });
const at = (year, month, day = 1) => new Date(year, month - 1, day, 12).getTime();

test("calendar seasons share a winter across the year boundary", () => {
  assert.equal(calendarSeason(at(2025, 12)), "Winter 2026");
  assert.equal(calendarSeason(at(2026, 1)), "Winter 2026");
  assert.equal(calendarSeason(at(2026, 2, 28)), "Winter 2026");
  assert.equal(calendarSeason(at(2026, 3)), "Spring 2026");
  assert.equal(calendarSeason(at(2026, 6)), "Summer 2026");
  assert.equal(calendarSeason(at(2026, 9)), "Autumn 2026");
});

test("creation clusters chain close files and split at gaps, in either direction", () => {
  const items = ["2026-01-01T01:00:00Z", "2026-01-01T07:00:00Z", "2026-01-01T12:00:00Z", "2026-01-02T12:00:00Z"].map(item);
  assert.deepEqual(dateTimelineGroups(items, { mode: "clusters" }).groupOf, [0, 0, 0, 1]);
  assert.deepEqual(dateTimelineGroups([...items].reverse(), { mode: "clusters" }).groupOf, [0, 1, 1, 1]);
  assert.deepEqual(dateTimelineGroups(items, { mode: "clusters", gapHours: 1 }).groupOf, [0, 1, 2, 3]);
});

test("undated files are separate from valid creation dates", () => {
  const { groups, groupOf } = dateTimelineGroups([item("bad"), {}, item("2026-01-01"), {}], { mode: "calendar" });
  assert.deepEqual(groupOf, [0, 0, 1, 2]);
  assert.equal(groups[0].shortLabel, "Undated");
  assert.equal(groups[2].shortLabel, "Undated");
});

test("calendar runs follow grid order even when a season repeats", () => {
  const { groups, groupOf } = dateTimelineGroups([item(new Date(at(2026, 1)).toISOString()), item(new Date(at(2026, 7)).toISOString()), item(new Date(at(2026, 2)).toISOString())], { mode: "calendar" });
  assert.deepEqual(groupOf, [0, 1, 2]);
  assert.deepEqual(groups.map((g) => g.title), ["Winter 2026", "Summer 2026", "Winter 2026"]);
});

test("pile members stay in their first member's group without splitting later files", () => {
  const { groupOf } = dateTimelineGroups([item("2026-01-01"), item("2026-06-01"), item("2026-01-01"), item("2026-06-01")], { mode: "calendar", anchorIndex: (i) => i === 2 ? 0 : i });
  assert.deepEqual(groupOf, [0, 1, 0, 1]);
});

test("empty lists, single files, and fallback timestamps are supported", () => {
  assert.deepEqual(dateTimelineGroups([], { mode: "clusters" }), { groups: [], groupOf: [] });
  assert.equal(dateTimelineGroups([item("2026-01-01")], { mode: "clusters" }).groups.length, 1);
  assert.deepEqual(dateTimelineGroups([{ mtime: "2026-01-01" }, { addedAt: "2026-01-01" }], { mode: "clusters" }).groupOf, [0, 0]);
});
