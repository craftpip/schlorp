export function calendarSeason(ms) {
  const date = new Date(ms);
  const month = date.getMonth();
  const year = date.getFullYear() + (month === 11 ? 1 : 0);
  const name = month < 2 || month === 11 ? "Winter" : month < 5 ? "Spring" : month < 8 ? "Summer" : "Autumn";
  return `${name} ${year}`;
}

// Contiguous runs keep rail jumps and scroll progress aligned with the grid,
// including custom/name sorts where a date group may appear more than once.
export function dateTimelineGroups(items, { mode, gapHours = 6, anchorIndex = (i) => i } = {}) {
  const times = items.map((it) => {
    const ms = Date.parse(it.created || it.mtime || it.addedAt || "");
    return Number.isFinite(ms) ? ms : null;
  });
  const groups = [];
  const groupOf = [];
  let previous;
  items.forEach((_, idx) => {
    const anchor = anchorIndex(idx);
    if (anchor !== idx) {
      groupOf[idx] = groupOf[anchor];
      return;
    }
    const ms = times[idx];
    const season = ms == null ? "Undated" : calendarSeason(ms);
    const same = groups.length && (ms == null || previous == null
      ? ms === previous
      : mode === "calendar" ? season === calendarSeason(previous) : Math.abs(ms - previous) <= gapHours * 3600000);
    if (!same) groups.push({ idx: groups.length, min: ms, max: ms, title: season });
    const group = groups[groups.length - 1];
    if (ms != null) {
      group.min = Math.min(group.min ?? ms, ms);
      group.max = Math.max(group.max ?? ms, ms);
    }
    groupOf[idx] = group.idx;
    previous = ms;
  });
  const dateLabel = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  for (const group of groups) {
    const start = group.min == null ? "Undated" : dateLabel(group.min);
    const end = group.max == null ? "Undated" : dateLabel(group.max);
    const dates = start === end ? start : `${start} – ${end}`;
    group.title = mode === "calendar" ? group.title : `Created together · ${dates}`;
    group.shortLabel = mode === "calendar" ? group.title : group.min == null ? "Undated" : new Date(group.min).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    group.dates = dates;
  }
  return { groups, groupOf };
}
