export const viewingSlots = ["上午 09:00–12:00", "下午 13:00–17:00", "晚上 18:00–20:00"] as const;

export function taiwanDate(now: Date): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function viewingRequestMessage(date: string, slot: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00+08:00");
  if (!Number.isFinite(parsed.getTime()) || taiwanDate(parsed) !== date) return null;
  if (date < taiwanDate(now) || date > taiwanDate(new Date(now.getTime() + 30 * 86400000)))
    return null;
  const index = viewingSlots.findIndex((item) => item === slot);
  const startHour = [9, 13, 18][index];
  if (startHour === undefined || parsed.getTime() + startHour * 3600000 <= now.getTime())
    return null;
  return `您好，我希望於 ${date}（台灣時間）${slot} 看房，請房仲確認是否可安排。尚未確認預約。`;
}
