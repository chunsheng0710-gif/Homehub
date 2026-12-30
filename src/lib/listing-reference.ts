// Lossless encoding of the listing UUID, never a member or licence ID.
export function listingRef(id: string) {
  const hex = id.replaceAll("-", "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) return "";
  return (
    "AV-" +
    BigInt("0x" + hex)
      .toString(36)
      .padStart(25, "0")
      .toUpperCase()
      .match(/.{5}/g)!
      .join("-")
  );
}
export function listingIdFromRef(value: string) {
  const code = value.trim().toUpperCase();
  if (!/^AV-(?:[A-Z0-9]{5}-){4}[A-Z0-9]{5}$/.test(code)) return null;
  let id = BigInt(0);
  for (const ch of code.slice(3).replaceAll("-", ""))
    id = id * BigInt(36) + BigInt(parseInt(ch, 36));
  const hex = id.toString(16).padStart(32, "0");
  return hex.length === 32
    ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")
    : null;
}
