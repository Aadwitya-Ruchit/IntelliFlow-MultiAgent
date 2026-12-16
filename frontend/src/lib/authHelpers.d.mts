export interface MappedAuthError {
  kind: string;
  message: string;
  cooldownSeconds: number;
}

export interface SignUpClassification {
  outcome:
    | "signed_in"
    | "confirmation_required"
    | "already_exists"
    | "rate_limit"
    | "password_error"
    | "network"
    | "error"
    | string;
  message: string;
  cooldownSeconds: number;
}

export function mapAuthError(
  error: { code?: string; message?: string; status?: number } | null | undefined,
  context?: "signup" | "login" | "forgot_password" | "reset_password" | "auth"
): MappedAuthError;

export function classifySignUpResult(params: {
  data?: {
    session?: unknown | null;
    user?: { identities?: unknown[] } | null;
  } | null;
  error?: { code?: string; message?: string; status?: number } | null;
  email?: string;
}): SignUpClassification;
