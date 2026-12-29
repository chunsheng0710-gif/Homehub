import { agentCardUrl, type PublicAgentCard } from "./agent-pro";
import { agentQrMatrix } from "./listing-qr";
export function poster(card: PublicAgentCard, portrait?: HTMLImageElement) {
  const matrix = agentQrMatrix(agentCardUrl(card.cardId));
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 1200;
  const c = canvas.getContext("2d");
  if (!c) throw Error();
  c.fillStyle = "#0B1B32";
  c.fillRect(0, 0, 960, 1200);
  c.fillStyle = "#87CEFA";
  c.font = "bold 36px sans-serif";
  c.fillText("A R E L V O N I   /   寓序里", 68, 110);
  c.fillStyle = "#fff";
  c.font = "bold 78px sans-serif";
  if (portrait) {
    const w = portrait.naturalWidth,
      h = portrait.naturalHeight,
      d = Math.min(w, h);
    c.save();
    c.beginPath();
    c.arc(792, 209, 105, 0, Math.PI * 2);
    c.clip();
    c.drawImage(portrait, (w - d) / 2, (h - d) / 2, d, d, 687, 104, 210, 210);
    c.restore();
  }
  c.fillText(card.publicName, 68, 250, portrait ? 580 : 828);
  c.font = "36px sans-serif";
  c.fillText(card.brokerageName, 68, 326, portrait ? 580 : 828);
  c.fillRect(152, 412, 656, 656);
  c.fillStyle = "#0B1B32";
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) c.fillRect(216 + x * 16, 476 + y * 16, 16, 16);
    }),
  );
  c.fillStyle = "#fff";
  c.fillText("掃描查看最新公開名片與物件", 68, 1140, 828);
  return canvas.toDataURL("image/png");
}
