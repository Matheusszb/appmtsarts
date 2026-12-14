export type Role =
  "admin" | "finance" | "sales" | "designer" | "developer" | "member";
export type RecordData = {
  id: string;
  organization_id: string;
  name: string;
  status: string;
  client_id?: string | null;
  project_id?: string | null;
  source_id?: string | null;
  amount_cents: number;
  paid_cents: number;
  due_date?: string | null;
  finalized_on?: string | null;
  category?: string;
  email?: string;
  phone?: string;
  description?: string;
  details: Record<string, string | number | boolean | null>;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};
export type FieldDef = {
  key: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "date"
    | "money"
    | "number"
    | "textarea"
    | "client"
    | "select"
    | "url";
  required?: boolean;
  options?: string[];
  hint?: string;
};
export type ModuleDef = {
  key: string;
  table: string;
  title: string;
  singular: string;
  description: string;
  empty: string;
  fields: FieldDef[];
  statuses: string[];
  columns: string[];
  financial?: boolean;
  roles?: Role[];
};
export type Membership = {
  organization_id: string;
  role: Role;
  organizations: { name: string };
};
