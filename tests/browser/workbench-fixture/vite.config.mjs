import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
const mockData = fileURLToPath(new URL("./mock-data.ts", import.meta.url));
const mockExtras = fileURLToPath(new URL("./mock-extras.tsx", import.meta.url));
export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: {
    alias: [
      { find: "@/lib/listing-management.functions", replacement: mockData },
      { find: "@/lib/inquiries.functions", replacement: mockData },
      { find: "@/lib/agent-pro", replacement: mockData },
      { find: /^\.\/workbench\.functions$/, replacement: mockData },
      { find: "@/components/agent/Performance", replacement: mockExtras },
      { find: "@/components/property/ListingShare", replacement: mockExtras },
      { find: "@", replacement: fileURLToPath(new URL("../../../src", import.meta.url)) },
    ],
  },
  server: { host: "127.0.0.1", port: 5188, strictPort: true },
});
