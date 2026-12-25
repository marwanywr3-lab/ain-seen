/** Who may do what in the admin panel. The server decides by it, and the panel shows by it. */
export type Role = "admin" | "auditor" | "reviewer";
export const roleNames: Record<Role, string> = { admin: "أدمن", auditor: "مدقق", reviewer: "مراجع" };
/** The roles the admin gives to others. There is one admin. */
export const givenRoles = ["auditor", "reviewer"] as const;
/** The end of an account's id: short enough to read out, so both sides know it is the same person. */
export const shortCode = (userId: string): string => userId.slice(-6);

export interface Me {
  signedIn: boolean;
  role: Role | null;
  locked: boolean;
  name: string;
  code: string;
  requested: boolean;
  canSetup: boolean;
}
