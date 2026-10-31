export type AuditAction =
  | 'INSERT'
  | 'UPDATE'
  | 'CANCEL'
  | 'DELETE'
  | 'BATCH_COMMIT'
  | 'BATCH_REJECT'
  | 'ROLE_CHANGE';

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: AuditAction;
  table_name: string;
  record_id: string;
  record_identifier?: string; // e.g. "Akta No. 12 / R-1042"
  before_state: Record<string, any> | null;
  after_state: Record<string, any> | null;
  ip_address: string;
  created_at: string;
}

export interface AuditFilterParams {
  actor_role?: string;
  action?: AuditAction | 'ALL';
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedAuditResult {
  data: AuditLog[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}