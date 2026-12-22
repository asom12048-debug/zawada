import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";

// Visitors without a session must reach these: a new shop activates its account before it can log in.
describe("public pages", () => {
  it.each(["/activate-shop", "/register", "/forgot-password", "/api/health"])("does not require a session for %s", async path => {
    const response = await middleware(new NextRequest(`http://localhost${path}`));
    expect(response.status).toBe(200);
  });
});
