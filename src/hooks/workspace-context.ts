import { createContext } from "react";
import type { Session } from "@supabase/supabase-js";
import type { Membership, RecordData } from "@/lib/types";
export type Workspace = {
  session: Session | null;
  authLoading: boolean;
  loading: boolean;
  error: string;
  membership: Membership | null;
  data: Record<string, RecordData[]>;
  refresh: () => Promise<void>;
  canWrite: (table: string) => boolean;
  save: (
    table: string,
    value: Partial<RecordData>,
    id?: string,
  ) => Promise<string>;
  archive: (table: string, row: RecordData, restore?: boolean) => Promise<void>;
};
export const WorkspaceContext = createContext<Workspace | null>(null);
