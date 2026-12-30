const UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB'];

export function bytes(value: number): string {
  const step = Math.min(value < 1 ? 0 : Math.floor(Math.log10(value) / 3), UNITS.length - 1);
  const amount = value / 1000 ** step;
  return `${amount < 10 && step > 1 ? amount.toFixed(1) : Math.round(amount)} ${UNITS[step]}`;
}
export const megabytes = (value: number): string => bytes(value * 1e6);

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export const count = (total: number, one: string, other = `${one}s`): string =>
  `${total.toLocaleString('en')} ${total === 1 ? one : other}`;

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function ago(time: number, now = Date.now()): string {
  const minutes = Math.round((time - now) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return Math.abs(hours) < 24
    ? relative.format(hours, 'hour')
    : relative.format(Math.round(hours / 24), 'day');
}
