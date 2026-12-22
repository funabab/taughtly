/** Such as "2026-12-21 18:37 UTC". Never throws, so it is safe wherever a result is reported. */
export function readableTime(value: string) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return value;
  return `${time.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
