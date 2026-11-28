// Heart-rate strap over Bluetooth (standard Heart Rate service). Works in Chrome on Android and desktop;
// iPhone browsers don't offer Web Bluetooth.
type Char = { startNotifications(): Promise<Char>; addEventListener(t: "characteristicvaluechanged", f: (e: Event) => void): void; value?: DataView };
type Server = { connected: boolean; disconnect(): void; getPrimaryService(s: string): Promise<{ getCharacteristic(c: string): Promise<Char> }> };
type Device = { name?: string; gatt?: { connect(): Promise<Server> }; addEventListener(t: "gattserverdisconnected", f: () => void): void };
type BT = { requestDevice(o: { filters: { services: string[] }[] }): Promise<Device> };

export function hrSupported() {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

// Heart Rate Measurement: flags byte, bit 0 = value is uint16.
export function parseHr(v: DataView): number | null {
  if (v.byteLength < 2) return null;
  const bpm = v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1);
  return bpm >= 30 && bpm <= 250 ? bpm : null;
}

export async function connectHr(onBpm: (bpm: number | null) => void): Promise<{ name: string; disconnect: () => void }> {
  const bt = (navigator as unknown as { bluetooth: BT }).bluetooth;
  const device = await bt.requestDevice({ filters: [{ services: ["heart_rate"] }] });
  const server = await device.gatt!.connect();
  const ch = await (await server.getPrimaryService("heart_rate")).getCharacteristic("heart_rate_measurement");
  ch.addEventListener("characteristicvaluechanged", (e) => {
    const v = (e.target as unknown as Char).value;
    if (v) onBpm(parseHr(v));
  });
  device.addEventListener("gattserverdisconnected", () => onBpm(null));
  await ch.startNotifications();
  return { name: device.name || "สายคาดอก", disconnect: () => { try { server.disconnect(); } catch {} } };
}
