export type Theme = "paper" | "night";
export type Role = "bde" | "manager" | "admin";
export type Profile = {
  id: string;
  email: string;
  full_name: string;
  calling_name: string | null;
  role: Role;
  theme: Theme;
  density: "compact" | "comfortable";
};
export type Hit = {
  id: string;
  kind: "Company" | "Contact" | "Deal" | "Dialer lead";
  label: string;
  ref: string;
  owner: string;
  stage: string;
  company_id: string | null;
  company?: string;
};
export type WorkRow = {
  id: string;
  name: string;
  purpose: string;
  channel: string;
  is_overdue: boolean;
};
export type Workspace = {
  profile: Profile;
  rows: WorkRow[];
  jobs: {
    id: string;
    name: string;
    ref: string;
    stage: string;
    company: string;
  }[];
  due: number;
  overdue: number;
  inbox: number;
  notices?: {
    id: string;
    title: string;
    body: string | null;
    link: string | null;
  }[];
  owned: number;
  companies: number;
  deals: number;
  /** Open dialer captures, and how many are past the reminder age (decision 54). */
  dialer?: { open: number; old: number };
  dataError: boolean;
};
export const repLinks = [
  "Today",
  "Dialer mode",
  "Follow-up mode",
  "Pipeline",
  "Companies",
  "Deals",
  "Inbox",
];
export const managerLinks = [
  "Command center",
  "Live floor",
  "Reports",
  "Pipeline",
  "Companies",
  "Deals",
  "Inbox",
];
export function pagesFor(role: Role, owns: boolean) {
  return [
    ...(role === "bde" ? repLinks : managerLinks),
    ...(role !== "bde" && owns ? ["Today"] : []),
    "Templates",
    "Settings",
  ];
}
export function slug(title: string) {
  return title.toLowerCase().replaceAll(" ", "-");
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
}
export type Preferences = {
  calling?: string;
  theme?: Theme;
  density?: Profile["density"];
};
export type WorkspaceAPI = {
  search: (term: string, signal?: AbortSignal) => Promise<Hit[]>;
  save: (value: Preferences) => Promise<void>;
  logout: () => Promise<void>;
  /** Admin only (Stage 7C). Missing in the offline demo. */
  invite?: (p: InvitePerson) => Promise<{ ok: boolean; message: string }>;
  sendLink?: (email: string) => Promise<{ ok: boolean; message: string }>;
};
export type InvitePerson = {
  email: string;
  full_name: string;
  calling_name: string;
  role: string;
  campaigns: string[];
};
export type LoginAPI = (
  email: string,
  password: string | null,
) => Promise<{ ok: boolean; message?: string }>;
