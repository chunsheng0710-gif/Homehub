// Existing modules are separately covered by the repository regression suite.
// Stub their external reads here so this browser fixture exercises only the
// new workbench, never a hosted API or real advertisement.
export function Performance() {
  return <p>隔離成效測試</p>;
}
export function ListingShare() {
  return <p>隔離分享測試</p>;
}
