export type MenuSchedule = { days: number[]; start: string; end: string };

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function menuAvailableAt(schedule: MenuSchedule | null | undefined, timezone: string, now = new Date()) {
  if (!schedule) return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const day = weekdays.indexOf(parts.find(part => part.type === "weekday")?.value ?? "");
  const time = parts.find(part => part.type === "hour")?.value + ":" + parts.find(part => part.type === "minute")?.value;
  if (schedule.start <= schedule.end) {
    return schedule.days.includes(day) && schedule.start <= time && time < schedule.end;
  }
  return (schedule.days.includes(day) && schedule.start <= time) ||
    (schedule.days.includes((day + 6) % 7) && time < schedule.end);
}

export type SaleMenu = {
  uuid: string;
  name: string;
  schedule?: MenuSchedule | null;
  items: { product_id: string | number; price_minor: number | null }[];
};

export function menuItemPrice(menu: SaleMenu | undefined, product: { id?: number; uuid: string; price_minor: number }) {
  const item = menu?.items.find(item => item.product_id === product.uuid || item.product_id === product.id);
  return item?.price_minor ?? product.price_minor;
}
