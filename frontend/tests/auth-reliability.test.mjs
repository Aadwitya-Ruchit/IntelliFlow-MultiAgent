import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { classifySignUpResult, mapAuthError } from "../src/lib/authHelpers.mjs";

const SRC_ROOT = join(import.meta.dirname, "..", "src");

describe("Authentication Reliability & Signup Rate-Limit Suite", () => {
  test("1. Signup email rate limit error maps to user-friendly guidance with cooldown", () => {
    const result = classifySignUpResult({
      data: { user: null, session: null },
      error: { status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
      email: "student@example.edu",
    });

    assert.equal(result.outcome, "rate_limit");
    assert.equal(result.cooldownSeconds, 60);
    assert.ok(result.message.includes("rate limit"));
    assert.ok(!result.message.includes("over_email_send_rate_limit"));
  });

  test("2. Signup handles immediate session, confirmation required, and existing/obfuscated account", () => {
    const signedIn = classifySignUpResult({
      data: { user: { id: "u1", identities: [{}] }, session: { access_token: "tok" } },
      error: null,
      email: "user@example.com",
    });
    assert.equal(signedIn.outcome, "signed_in");

    const confirmNeeded = classifySignUpResult({
      data: { user: { id: "u2", identities: [{ id: "id-1" }] }, session: null },
      error: null,
      email: "newuser@example.com",
    });
    assert.equal(confirmNeeded.outcome, "confirmation_required");
    assert.ok(confirmNeeded.message.includes("newuser@example.com"));
    assert.equal(confirmNeeded.cooldownSeconds, 60);

    // Supabase returns empty identities when email confirmation is enabled and account already exists
    const existingObfuscated = classifySignUpResult({
      data: { user: { id: "u3", identities: [] }, session: null },
      error: null,
      email: "existing@example.com",
    });
    assert.equal(existingObfuscated.outcome, "already_exists");
    assert.ok(!existingObfuscated.message.includes("Confirmation link sent"));
  });

  test("3. Signup does not claim account creation when neither user nor session is returned", () => {
    const ambiguous = classifySignUpResult({
      data: { user: null, session: null },
      error: null,
      email: "test@example.com",
    });
    assert.equal(ambiguous.outcome, "error");
    assert.ok(ambiguous.message.includes("could not be confirmed"));
  });

  test("4. Login and password reset error mapping handles credentials, unconfirmed email, and expiry", () => {
    const invalidCreds = mapAuthError(
      { code: "invalid_credentials", message: "Invalid login credentials" },
      "login"
    );
    assert.equal(invalidCreds.kind, "invalid_credentials");
    assert.ok(invalidCreds.message.includes("Incorrect email or password"));

    const unconfirmed = mapAuthError(
      { code: "email_not_confirmed", message: "Email not confirmed" },
      "login"
    );
    assert.equal(unconfirmed.kind, "unconfirmed");
    assert.ok(unconfirmed.message.includes("confirmation link"));

    const resetExpired = mapAuthError(
      { code: "otp_expired", message: "Token has expired or is invalid" },
      "reset_password"
    );
    assert.equal(resetExpired.kind, "expired");

    const forgotRateLimit = mapAuthError(
      { status: 429, message: "email rate limit exceeded" },
      "forgot_password"
    );
    assert.equal(forgotRateLimit.kind, "rate_limit");
    assert.equal(forgotRateLimit.cooldownSeconds, 60);
  });

  test("5. Signup page prevents duplicate submissions, enforces cooldown, and preserves email", () => {
    const signupSrc = readFileSync(join(SRC_ROOT, "app", "signup", "page.tsx"), "utf8");
    assert.ok(signupSrc.includes("submittingRef"));
    assert.ok(signupSrc.includes("cooldownSeconds"));
    assert.ok(signupSrc.includes("disabled={isButtonDisabled}"));
    assert.ok(signupSrc.includes("classifySignUpResult"));
    assert.ok(!signupSrc.includes("setEmail(\"\")"));
  });

  test("6. Protected dashboard and auth route guards preserve redirects", () => {
    const dashboardSrc = readFileSync(join(SRC_ROOT, "app", "dashboard", "page.tsx"), "utf8");
    const loginSrc = readFileSync(join(SRC_ROOT, "app", "login", "page.tsx"), "utf8");
    const signupSrc = readFileSync(join(SRC_ROOT, "app", "signup", "page.tsx"), "utf8");

    assert.ok(dashboardSrc.includes('router.replace("/login")'));
    assert.ok(loginSrc.includes('router.replace("/dashboard")'));
    assert.ok(signupSrc.includes('router.replace("/dashboard")'));
  });
});
