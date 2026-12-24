/**
 * Bulk invite CSV: parsing + validation. PURE (no React Native, no relative imports) so Node can test it
 * (scripts/test-bulk-csv.mjs). The network part lives in bulkUpload.ts.
 *
 * Accepted header names (case, spaces, "-" and "/" are ignored: "Job Title" = job_title):
 *   name        name | full_name | fullname
 *   email       email | work_email | email_address | e_mail
 *   job_title   job_title | title | job_role | position
 *   department  department | dept | dept_name
 *   app_role    app_role | role | permission          (worker | hod | hr | manager | branch manager | ...)
 *   branch      branch | branch_name
 *   duties      duties | duty | description
 *   mode        mode | work_mode | workmode           (onsite | remote | hybrid)
 * Separators: comma, semicolon or tab (detected from the header line). Quoted cells may contain separators and line breaks.
 */

export type BulkWorkMode = 'onsite' | 'remote' | 'hybrid';

export type BulkRow = {
  name: string;
  email: string;
  /** Database role: worker | hod | hr | national | branch | state | regional */
  role: string;
  /** What was typed in the app_role column (empty = defaulted to worker). */
  roleRaw: string;
  /** Job title (falls back to the role word when the column is blank). */
  jobTitle: string;
  /** Job title exactly as typed (empty when blank). */
  jobTitleRaw: string;
  department: string;
  branch: string;
  duties: string;
  mode: BulkWorkMode;
  /** 1-based line number in the file (first line = 1, header included). */
  line: number;
  error?: string;
  /** Non-blocking notes (replaces an earlier pending invite, job title defaulted, ...). */
  warnings: string[];
};

export const BULK_HEADERS = ['name', 'email', 'job_title', 'department', 'app_role', 'branch', 'duties', 'mode'] as const;

export const BULK_ROLE_VALUES = [
  'worker',
  'hod',
  'hr (or admin)',
  'manager',
  'branch manager',
  'state',
  'regional',
] as const;

export const BULK_MODE_VALUES = ['onsite', 'remote', 'hybrid'] as const;

/** Same words as workMode.parseWorkMode (kept in sync by scripts/test-bulk-csv.mjs). */
export function parseBulkWorkMode(raw: unknown): BulkWorkMode | null {
  const v = String(raw ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!v) return null;
  if (v === 'onsite' || v === 'office' || v === 'inoffice') return 'onsite';
  if (v === 'remote' || v === 'remoteonly' || v === 'wfh') return 'remote';
  if (v === 'hybrid') return 'hybrid';
  return null;
}

// ---------------------------------------------------------------------------------------------- CSV text -> cells

function detectDelimiter(headerLine: string): ',' | ';' | '\t' {
  let inQ = false;
  const n = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of headerLine) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && (ch === ',' || ch === ';' || ch === '\t')) n[ch] += 1;
  }
  if (n[','] >= n[';'] && n[','] >= n['\t']) return ',';
  return n[';'] >= n['\t'] ? ';' : '\t';
}

/** RFC 4180 style parser. Returns rows of cells plus the 1-based file line each row started on. */
export function parseCsvCells(text: string): { cells: string[][]; lines: number[]; delimiter: ',' | ';' | '\t' } {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r\n|\n|\r/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const cells: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let cur = '';
  let inQ = false;
  let line = 1;
  let rowLine = 1;
  const endCell = () => {
    row.push(cur.trim());
    cur = '';
  };
  const endRow = () => {
    endCell();
    cells.push(row);
    lines.push(rowLine);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else inQ = false;
      } else {
        if (ch === '\n') line += 1;
        cur += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQ = true;
    } else if (ch === delimiter) {
      endCell();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      endRow();
      line += 1;
      rowLine = line;
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) endRow();
  // drop completely blank rows (",,,," or empty lines)
  const outC: string[][] = [];
  const outL: number[] = [];
  cells.forEach((r, i) => {
    if (r.some((c) => c.length > 0)) {
      outC.push(r);
      outL.push(lines[i]);
    }
  });
  return { cells: outC, lines: outL, delimiter };
}

// ---------------------------------------------------------------------------------------------- headers

const norm = (h: string) =>
  h
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/[\s\-/.]+/g, '_')
    .replace(/^_+|_+$/g, '');

const ALIASES: Record<string, string[]> = {
  name: ['name', 'full_name', 'fullname'],
  email: ['email', 'work_email', 'email_address', 'e_mail', 'mail'],
  jobTitle: ['job_title', 'jobtitle', 'title', 'job_role', 'position'],
  department: ['department', 'dept', 'dept_name', 'department_name'],
  role: ['app_role', 'approle', 'role', 'permission', 'access'],
  branch: ['branch', 'branch_name', 'location'],
  duties: ['duties', 'duty', 'description'],
  mode: ['mode', 'work_mode', 'workmode'],
};

type ColMap = Record<keyof typeof ALIASES, number>;

function mapHeader(cells: string[]): ColMap | null {
  const h = cells.map(norm);
  const find = (aliases: string[]) => {
    for (const a of aliases) {
      const i = h.indexOf(a);
      if (i >= 0) return i;
    }
    return -1;
  };
  const m = {} as ColMap;
  (Object.keys(ALIASES) as (keyof typeof ALIASES)[]).forEach((k) => {
    m[k] = find(ALIASES[k]);
  });
  const looksLikeData = cells.some((c) => c.includes('@'));
  if (!looksLikeData && (m.email >= 0 || m.name >= 0)) return m;
  return null;
}

/** Without a header row the columns are read in this order. */
const POSITIONAL: ColMap = { name: 0, email: 1, role: 2, department: 3, branch: 4, mode: 5, jobTitle: -1, duties: -1 };

// ---------------------------------------------------------------------------------------------- roles

export type RoleParse = { role: string } | { error: string };

/** Strict role words. Unknown text is an ERROR (it used to turn into "worker" silently). */
export function parseBulkRole(raw: string): RoleParse {
  const r = raw.trim().toLowerCase().replace(/[\s_\-/]+/g, ' ').replace(/\s+/g, ' ');
  if (!r) return { role: 'worker' };
  if (['worker', 'staff', 'employee', 'member'].includes(r)) return { role: 'worker' };
  if (['hod', 'head of department', 'department head'].includes(r)) return { role: 'hod' };
  if (['hr', 'admin', 'hr admin', 'admin hr', 'hr or admin', 'branch hr', 'branch admin'].includes(r)) return { role: 'hr' };
  if (['manager', 'national', 'national manager', 'general manager'].includes(r)) return { role: 'national' };
  if (['branch manager', 'branch', 'bm'].includes(r)) return { role: 'branch' };
  if (['state', 'state manager'].includes(r)) return { role: 'state' };
  if (['regional', 'regional manager'].includes(r)) return { role: 'regional' };
  if (r === 'ceo') return { error: 'The CEO cannot be invited from a CSV' };
  return {
    error: `App role "${raw.trim()}" is not one of: ${BULK_ROLE_VALUES.join(', ')} (use job_title for the day-to-day title)`,
  };
}

/** Roles an inviter may create (mirror of invites_before_insert in supabase/migrations/049). */
export function rolesInviterMayCreate(inviter: string | null | undefined, multiBranch: boolean): string[] {
  switch (inviter) {
    case 'ceo':
      return ['worker', 'hod', 'hr', 'national', 'state', 'regional', ...(multiBranch ? ['branch'] : [])];
    case 'national':
    case 'branch':
      return ['worker', 'hod', 'hr'];
    case 'hr':
      return ['worker', 'hod'];
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------------------------- parse

const EMAIL_RE = /^[^@\s,;<>()]+@[^@\s,;<>()]+\.[^@\s,;<>()]+$/;
export const isValidBulkEmail = (e: string) => EMAIL_RE.test(e);

export function parseBulkCsv(text: string): BulkRow[] {
  const { cells, lines } = parseCsvCells(text);
  if (cells.length === 0) return [];
  const header = mapHeader(cells[0]);
  const cols = header ?? POSITIONAL;
  const start = header ? 1 : 0;
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');

  const rows: BulkRow[] = [];
  for (let k = start; k < cells.length; k++) {
    const r = cells[k];
    const name = get(r, cols.name).replace(/\s+/g, ' ');
    const email = get(r, cols.email).toLowerCase();
    const roleRaw = get(r, cols.role);
    const parsedRole = parseBulkRole(roleRaw);
    const role = 'role' in parsedRole ? parsedRole.role : 'worker';
    const jobTitleRaw = get(r, cols.jobTitle);
    const department = get(r, cols.department);
    const branch = get(r, cols.branch);
    const duties = get(r, cols.duties);
    const modeRaw = get(r, cols.mode);
    const parsedMode = parseBulkWorkMode(modeRaw);

    const row: BulkRow = {
      name,
      email,
      role,
      roleRaw,
      jobTitle: jobTitleRaw,
      jobTitleRaw,
      department,
      branch,
      duties,
      mode: parsedMode ?? 'onsite',
      line: lines[k],
      warnings: [],
    };
    if (!email) row.error = 'Email is empty';
    else if (!isValidBulkEmail(email)) row.error = `"${email}" is not a valid email`;
    else if (!name) row.error = 'Name is empty';
    else if ('error' in parsedRole) row.error = parsedRole.error;
    else if (modeRaw && !parsedMode) row.error = `Work mode "${modeRaw}" is not onsite, remote or hybrid`;
    if (!jobTitleRaw && !row.error) row.warnings.push('No job title - the app role word will be used');
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------- validation vs the organisation

export type BulkContext = {
  inviterRole: string | null | undefined;
  branches: { id: string; name: string }[];
  /** lowercase emails of people already in the organisation (profiles). */
  memberEmails?: Iterable<string>;
  /** lowercase emails that already have a PENDING invite (re-importing replaces it). */
  pendingEmails?: Iterable<string>;
  /** The inviter's own branch id (HR / Branch Manager invite into it whatever the file says). */
  inviterBranchId?: string | null;
};

/** Adds row.error / row.warnings that depend on who is importing and what already exists. Pure. */
export function validateBulkRows(input: BulkRow[], ctx: BulkContext): BulkRow[] {
  const members = new Set([...(ctx.memberEmails ?? [])].map((e) => e.trim().toLowerCase()));
  const pending = new Set([...(ctx.pendingEmails ?? [])].map((e) => e.trim().toLowerCase()));
  const multiBranch = ctx.branches.length >= 2;
  const branchNames = new Map(ctx.branches.map((b) => [b.name.trim().toLowerCase(), b.id]));
  const allowed = new Set(rolesInviterMayCreate(ctx.inviterRole, multiBranch));
  const seen = new Map<string, number>();
  const branchLocked = ctx.inviterRole === 'hr' || ctx.inviterRole === 'branch';

  return input.map((src) => {
    const row: BulkRow = { ...src, warnings: [...src.warnings] };
    if (row.error) return row;
    if (seen.has(row.email)) {
      row.error = `Duplicate email - already on line ${seen.get(row.email)} of this file`;
      return row;
    }
    seen.set(row.email, row.line);
    if (members.has(row.email)) {
      row.error = 'Already a member of this organisation';
      return row;
    }
    if (!allowed.has(row.role)) {
      row.error =
        row.role === 'branch' && !multiBranch && ctx.inviterRole === 'ceo'
          ? 'Branch Managers only exist in organisations with more than one branch'
          : `Your role cannot invite "${row.roleRaw || row.role}" (allowed: ${[...allowed].join(', ') || 'none'})`;
      return row;
    }
    if (row.branch && !branchLocked && !branchNames.has(row.branch.toLowerCase())) {
      if (multiBranch) {
        row.error = `Branch "${row.branch}" does not exist (${ctx.branches.map((b) => b.name).join(', ')})`;
        return row;
      }
      row.warnings.push('Branch name ignored - this organisation has a single location');
    }
    if (multiBranch && !branchLocked && !row.branch) {
      row.error = 'Branch is required (this organisation has more than one branch)';
      return row;
    }
    if (row.role === 'hod' && !row.department) {
      row.error = 'A HOD needs a department';
      return row;
    }
    if (branchLocked && row.branch && ctx.inviterBranchId) {
      const id = branchNames.get(row.branch.toLowerCase());
      if (id && id !== ctx.inviterBranchId) row.warnings.push('Branch ignored - you can only invite into your own branch');
    }
    if (pending.has(row.email)) row.warnings.push('Has a pending invite - this one replaces it');
    return row;
  });
}

// ---------------------------------------------------------------------------------------------- template + reports

/** The in-app "sample CSV" and docs/sample-bulk-invite.csv (a test keeps them identical). Replace the emails before importing. */
export const BULK_TEMPLATE_ROWS: string[][] = [
  ['Sample Worker One', 'worker1@yourdomain.com', 'Sales Associate', 'Sales', 'worker', 'Main Branch', 'Serve customers and record sales', 'onsite'],
  ['Sample Worker Two', 'worker2@yourdomain.com', 'Sales Associate', 'Sales', 'worker', 'Main Branch', 'Serve customers', 'onsite'],
  ['Sample Worker Three', 'worker3@yourdomain.com', 'Support Agent', 'Support', 'worker', 'Main Branch', 'Answer customer tickets', 'remote'],
  ['Sample Worker Four', 'worker4@yourdomain.com', 'Support Agent', 'Support', 'worker', 'Main Branch', 'Answer customer tickets', 'hybrid'],
  ['Sample Worker Five', 'worker5@yourdomain.com', 'Warehouse Clerk', 'Operations', 'worker', 'Main Branch', 'Stock counts and dispatch', 'onsite'],
  ['Sample Worker Six', 'worker6@yourdomain.com', 'Driver', 'Operations', 'worker', 'Main Branch', '', 'onsite'],
  ['Sample Head One', 'hod1@yourdomain.com', 'Head of Sales', 'Sales', 'hod', 'Main Branch', 'Lead the sales team', 'hybrid'],
  ['Sample Head Two', 'hod2@yourdomain.com', 'Head of Operations', 'Operations', 'hod', 'Main Branch', 'Run daily operations', 'onsite'],
];

export function csvCell(v: string): string {
  return /[",;\n\r\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function csvLine(cells: string[]): string {
  return cells.map(csvCell).join(',');
}

export function getBulkTemplateCsv(): string {
  return [csvLine([...BULK_HEADERS]), ...BULK_TEMPLATE_ROWS.map(csvLine)].join('\n') + '\n';
}

/** Rows that did not make it, as a CSV the user can fix and upload again (adds an "error" column). */
export function failedRowsCsv(rows: { row: BulkRow; error: string }[]): string {
  const head = csvLine([...BULK_HEADERS, 'error']);
  const body = rows.map(({ row, error }) =>
    csvLine([row.name, row.email, row.jobTitleRaw, row.department, row.roleRaw, row.branch, row.duties, row.mode, error]),
  );
  return [head, ...body].join('\n') + '\n';
}
