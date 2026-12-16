/**
 * Shared authentication error mapping and signup classification helpers.
 * Pure JS module so Node's native test runner can import and verify it directly.
 */

export function mapAuthError(error, context = "auth") {
  if (!error) {
    return {
      kind: "unknown",
      message: "Authentication request failed. Please try again.",
      cooldownSeconds: 0,
    };
  }

  const rawCode = typeof error.code === "string" ? error.code.toLowerCase() : "";
  const rawMessage = typeof error.message === "string" ? error.message : "";
  const status = typeof error.status === "number" ? error.status : 0;

  // Rate limit detection (Supabase 429 / over_email_send_rate_limit / over_request_rate_limit)
  if (
    status === 429 ||
    rawCode === "over_email_send_rate_limit" ||
    rawCode === "over_request_rate_limit" ||
    /rate\s*limit|too many requests|email rate limit exceeded/i.test(rawMessage)
  ) {
    return {
      kind: "rate_limit",
      message:
        context === "forgot_password"
          ? "Too many password reset emails were requested recently. Please wait about a minute before requesting another email, and check your inbox or spam folder."
          : "Supabase's confirmation email rate limit was reached. Please wait before trying again, check your inbox or spam folder for an earlier confirmation link, or sign in if your account is already confirmed.",
      cooldownSeconds: 60,
    };
  }

  // Already registered user
  if (
    rawCode === "user_already_exists" ||
    rawCode === "email_exists" ||
    /already registered|already exists/i.test(rawMessage)
  ) {
    return {
      kind: "already_exists",
      message:
        "An account with this email already exists. Sign in instead or use Forgot password if you need access.",
      cooldownSeconds: 0,
    };
  }

  // Unconfirmed email on login
  if (
    rawCode === "email_not_confirmed" ||
    /email not confirmed/i.test(rawMessage)
  ) {
    return {
      kind: "unconfirmed",
      message:
        "Your email address has not been confirmed yet. Open the confirmation link sent to your inbox before signing in.",
      cooldownSeconds: 0,
    };
  }

  // Invalid login credentials
  if (
    rawCode === "invalid_credentials" ||
    /invalid login credentials/i.test(rawMessage)
  ) {
    return {
      kind: "invalid_credentials",
      message: "Incorrect email or password. Please check your credentials and try again.",
      cooldownSeconds: 0,
    };
  }

  // Password validation issues
  if (
    rawCode === "weak_password" ||
    rawCode === "same_password" ||
    /password/i.test(rawMessage)
  ) {
    return {
      kind: "password_error",
      message:
        rawCode === "same_password"
          ? "New password must be different from your current password."
          : "Please choose a stronger password (at least 6 characters).",
      cooldownSeconds: 0,
    };
  }

  // Invalid or expired token/session
  if (
    rawCode === "otp_expired" ||
    rawCode === "session_expired" ||
    /expired|invalid token/i.test(rawMessage)
  ) {
    return {
      kind: "expired",
      message: "This link or session has expired. Request a new link or sign in again.",
      cooldownSeconds: 0,
    };
  }

  // Network/fetch failures
  if (/failed to fetch|network|timeout/i.test(rawMessage)) {
    return {
      kind: "network",
      message: "Unable to reach the authentication service. Check your connection and try again.",
      cooldownSeconds: 0,
    };
  }

  const fallbackByContext = {
    signup: "Could not complete account creation. Please verify your details and try again.",
    login: "Sign-in failed. Check your credentials and try again.",
    forgot_password: "Could not send password reset instructions. Please try again shortly.",
    reset_password: "Could not update your password. Request a new recovery link and try again.",
    auth: "Authentication request failed. Please try again.",
  };

  return {
    kind: "unknown",
    message: fallbackByContext[context] || fallbackByContext.auth,
    cooldownSeconds: 0,
  };
}

export function classifySignUpResult({ data, error, email }) {
  if (error) {
    const mapped = mapAuthError(error, "signup");
    return {
      outcome: mapped.kind,
      message: mapped.message,
      cooldownSeconds: mapped.cooldownSeconds,
    };
  }

  if (data?.session) {
    return {
      outcome: "signed_in",
      message: "",
      cooldownSeconds: 0,
    };
  }

  const user = data?.user;
  if (!user) {
    return {
      outcome: "error",
      message: "Account creation could not be confirmed. Please try again.",
      cooldownSeconds: 0,
    };
  }

  // Supabase returns an empty identities array when email confirmation is enabled
  // and the email already belongs to an existing account.
  if (Array.isArray(user.identities) && user.identities.length === 0) {
    return {
      outcome: "already_exists",
      message:
        "An account with this email may already exist or already has a pending confirmation. Check your inbox or try signing in.",
      cooldownSeconds: 0,
    };
  }

  const trimmedEmail = typeof email === "string" ? email.trim() : "";
  return {
    outcome: "confirmation_required",
    message: trimmedEmail
      ? `Confirmation link sent to ${trimmedEmail}. Check your inbox and confirm your email before signing in.`
      : "Confirmation link sent. Check your inbox and confirm your email before signing in.",
    cooldownSeconds: 60,
  };
}
