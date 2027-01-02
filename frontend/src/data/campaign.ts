import type { Campaign } from "../types/domain";

export function businessDate(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function campaignState(c: Campaign, day = businessDate()) {
  if (day > c.endDate || c.status === "ended") return "Berakhir";
  if (!c.active) return "Nonaktif";
  return day < c.startDate ? "Terjadwal" : "Aktif";
}

export function currentCampaign(list: Campaign[], menuId: string, day = businessDate()) {
  const matches = list.filter(c => c.menuId === menuId && campaignState(c, day) === "Aktif");
  return matches.length === 1 ? matches[0] : undefined;
}
