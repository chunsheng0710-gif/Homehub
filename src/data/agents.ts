import type { Agent } from "@/types/listing";

// All agents and phone numbers are fictional (0900-000-xxx is a demo range).
export const AGENTS: Agent[] = [
  { id: "a1", name: "林語晨（虛構）", company: "房域示範不動產", phone: "0900-000-101" },
  { id: "a2", name: "陳柏宇（虛構）", company: "房域示範不動產", phone: "0900-000-102" },
  { id: "a3", name: "王思妤（虛構）", company: "晴空示範房屋", phone: "0900-000-103" },
].map((agent) => ({
  ...agent,
  isSample: true,
  photoUrl: null,
  branchName: null,
  qualificationType: null,
  credentialNumber: null,
  verificationStatus: "not_verified",
  publicPhone: null,
  publicEmail: null,
  serviceDistrictIds: null,
}));
