// Current time in ms. Wrapped so server components read the clock in one place.
export function nowMs() {
  return Date.now();
}
