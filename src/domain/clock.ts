export const SERVICE_TIMEZONE = 'Asia/Colombo';

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

function getColomboParts(date: Date): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: SERVICE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return map;
}

export function getServiceDate(date: Date = systemClock.now()): string {
  const p = getColomboParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatColomboTime(date: Date = systemClock.now()): string {
  const p = getColomboParts(date);
  const hour = p.hour === '24' ? '00' : p.hour;
  return `${hour}:${p.minute}`;
}

export function formatColomboDateTime(date: Date = systemClock.now()): string {
  return `${getServiceDate(date)} ${formatColomboTime(date)}`;
}

export function shiftServiceDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function isBeforeCutoffTime(date: Date, cutoffTime: string): boolean {
  const current = formatColomboTime(date);
  return current < cutoffTime;
}
