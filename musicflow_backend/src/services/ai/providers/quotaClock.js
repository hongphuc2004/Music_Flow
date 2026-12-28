/**
 * Calculates next midnight in America/Los_Angeles timezone (accounting for DST).
 * Returns a standard UTC Date object.
 */
function getNextMidnightLA(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", hourCycle: "h23",
  });
  const parts = date => Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, Number(value)])
  );
  const { year, month, day } = parts(now);
  // 06:00 UTC is still the previous evening in Pacific time, even on DST changes.
  const evening = new Date(Date.UTC(year, month - 1, day + 1, 6));
  return new Date(evening.getTime() + (24 - parts(evening).hour) * 3600000);
}

module.exports = { getNextMidnightLA };
