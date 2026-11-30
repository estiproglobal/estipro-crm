export function shiftDay(moment: Date, cutoff = "06:00") {
  const [hours, minutes] = cutoff.split(":").map(Number);
  const shifted = moment.getTime() + (300 - hours * 60 - minutes) * 60000;
  return new Date(shifted).toISOString().slice(0, 10);
}
export const standardWindow = {
  start: "08:00",
  end: "17:00",
  days: [1, 2, 3, 4, 5],
};
export function callableNow(
  moment: Date,
  zone: string,
  window = standardWindow,
) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(moment);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const day =
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(part("weekday")) +
    1;
  const clock = part("hour") + ":" + part("minute");
  return (
    window.days.includes(day) && clock >= window.start && clock < window.end
  );
}
export function dueState(
  moment: Date,
  dueDate: string | null,
  dueAt: Date | null,
  cutoff = "06:00",
) {
  if (dueAt) {
    const minutes = (moment.getTime() - dueAt.getTime()) / 60000;
    return minutes >= 60
      ? "overdue"
      : minutes >= 15
        ? "late"
        : minutes >= 0
          ? "due"
          : "upcoming";
  }
  if (!dueDate) throw new Error("A follow-up needs a due date or time");
  const day = shiftDay(moment, cutoff);
  return day > dueDate ? "overdue" : day === dueDate ? "due" : "upcoming";
}
