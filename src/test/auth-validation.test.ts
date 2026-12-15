import { describe, expect, it } from "vitest";
import {
  agentApplicationInputSchema,
  registerSchema,
  resetPasswordSchema,
} from "@/lib/auth-validation";

describe("member validation", () => {
  it("requires a password of at least 8 characters", () => {
    const result = registerSchema.safeParse({
      displayName: "測試會員",
      email: "member@example.com",
      password: "1234567",
      confirmPassword: "1234567",
    });
    expect(result.success).toBe(false);
  });

  it("rejects roles supplied through public registration", () => {
    const result = registerSchema.safeParse({
      displayName: "測試會員",
      email: "member@example.com",
      password: "12345678",
      confirmPassword: "12345678",
      role: "admin",
    });
    expect(result.success).toBe(false);
  });

  it("rejects client-supplied agent approval status", () => {
    expect(agentApplicationInputSchema.safeParse({ status: "approved" }).success).toBe(false);
  });

  it("requires matching passwords on reset", () => {
    const result = resetPasswordSchema.safeParse({
      password: "12345678",
      confirmPassword: "abcdefgh",
    });
    expect(result.success).toBe(false);
  });
});
