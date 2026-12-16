import { fail } from "./store";

// Intentionally unavailable: the email integration was declined. This gate
// prevents fake verification, password resets, and "sent" invitations.
export const emailAvailable = false;
export async function deliverEmail(_email: string, _purpose: "verify" | "reset" | "invite", _token: string): Promise<void> {
  fail(503, "Email delivery is not connected. Account verification, password resets, and invitations are unavailable. You can explore the demo.");
}
export function requireEmail() {
  if (!emailAvailable) fail(503, "Email delivery is not connected. Please use the demo until an email provider is configured.");
}
