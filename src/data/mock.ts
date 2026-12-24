export type WorkMode = 'onsite' | 'remote' | 'hybrid';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type TicketStatus = 'open' | 'acknowledged' | 'contested' | 'resolved';
export type OrgMode = 'multi' | 'single';
/** One vocabulary: Excellent / Good / Needs attention / At risk / Critical, plus Building (no rating yet). 'none' = same as building. */
export type StandingBadge = 'excellent' | 'good' | 'needs_attention' | 'at_risk' | 'critical' | 'building' | 'none';

export const ceo = {
  id: 'ceo-1',
  name: 'Adaobi Okonkwo',
  initials: 'AO',
  title: 'Executive Director',
  org: 'Acme Logistics NG',
  email: 'adaobi@acmelogistics.ng',
  phone: '+234 000 000 0013',
};

/** Default demo is multi-branch + remotes. Flip via OrgContext / Profile. */
export const defaultOrgMode: OrgMode = 'multi';
export const defaultHasRemotes = true;

export const branches = [
  {
    id: 'ikeja',
    name: 'Ikeja HQ',
    country: 'Nigeria',
    countryCode: 'NG',
    city: 'Lagos',
    role: 'Headquarters',
    region: 'South West',
    headcount: 78,
    depts: 6,
    remotes: 12,
    present: 65,
    late: 8,
    absent: 5,
    pctIn: 94,
    coords: { lat: 6.6018, lng: 3.3515 },
    coordsSet: true,
  },
  {
    id: 'accra',
    name: 'Accra Hub',
    country: 'Ghana',
    countryCode: 'GH',
    city: 'Accra',
    role: 'West Africa hub',
    headcount: 32,
    depts: 3,
    remotes: 4,
    present: 26,
    late: 2,
    absent: 4,
    pctIn: 88,
    coords: { lat: 5.6037, lng: -0.187 },
    coordsSet: true,
  },
  {
    id: 'nairobi',
    name: 'Nairobi Depot',
    country: 'Kenya',
    countryCode: 'KE',
    city: 'Nairobi',
    role: 'East Africa depot',
    headcount: 26,
    depts: 2,
    remotes: 2,
    present: 20,
    late: 2,
    absent: 4,
    pctIn: 85,
    coords: { lat: -1.2921, lng: 36.8219 },
    coordsSet: false,
  },
  {
    id: 'lekki',
    name: 'Lekki Depot',
    country: 'Nigeria',
    countryCode: 'NG',
    city: 'Lagos',
    role: 'Lagos depot',
    region: 'South West',
    headcount: 28,
    depts: 2,
    remotes: 3,
    present: 23,
    late: 3,
    absent: 2,
    pctIn: 93,
    coords: { lat: 6.4474, lng: 3.4722 },
    coordsSet: true,
  },
  {
    id: 'ibadan',
    name: 'Ibadan Hub',
    country: 'Nigeria',
    countryCode: 'NG',
    city: 'Ibadan',
    role: 'South West hub',
    region: 'South West',
    headcount: 22,
    depts: 2,
    remotes: 2,
    present: 18,
    late: 2,
    absent: 2,
    pctIn: 91,
    coords: { lat: 7.3775, lng: 3.947 },
    coordsSet: true,
  },
];

export const departments = [
  { id: 'ops', name: 'Operations', headcount: 42, hodId: 'w1', hodName: 'Chinedu Okeke' },
  { id: 'hr', name: 'People & HR', headcount: 8, hodId: 'w4', hodName: 'Ngozi Eze' },
  { id: 'fin', name: 'Finance', headcount: 12, hodId: 'w8', hodName: 'Ifeoma Nwosu' },
  { id: 'fleet', name: 'Fleet', headcount: 24, hodId: 'w6', hodName: 'Amina Yusuf' },
];

export type Worker = {
  id: string;
  name: string;
  initials: string;
  role: string;
  deptId: string;
  branchId: string;
  branch: string;
  mode: WorkMode;
  status: string;
  phone: string;
  email: string;
  standing: StandingBadge;
  isHod?: boolean;
};

export const workers: Worker[] = [
  {
    id: 'w1',
    name: 'Chinedu Okeke',
    initials: 'CO',
    role: 'Ops Lead',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0005',
    email: 'chinedu.okeke@acmelogistics.ng',
    standing: 'excellent',
    isHod: true,
  },
  {
    id: 'w2',
    name: 'Fatima Bello',
    initials: 'FB',
    role: 'Dispatcher',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0022',
    email: 'fatima@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w3',
    name: 'Kwame Mensah',
    initials: 'KM',
    role: 'Hub Manager',
    deptId: 'ops',
    branchId: 'accra',
    branch: 'Accra Hub',
    mode: 'onsite',
    status: 'away',
    phone: '+233 000 000 0002',
    email: 'kwame.mensah@acmelogistics.ng',
    standing: 'needs_attention',
  },
  {
    id: 'w4',
    name: 'Ngozi Eze',
    initials: 'NE',
    role: 'HR Partner',
    deptId: 'hr',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'hybrid',
    status: 'checked_in',
    phone: '+234 000 000 0001',
    email: 'ngozi@acmelogistics.ng',
    standing: 'excellent',
    isHod: true,
  },
  {
    id: 'w5',
    name: 'Tunde Adeyemi',
    initials: 'TA',
    role: 'Remote Analyst',
    deptId: 'fin',
    branchId: 'remote',
    branch: 'Remote',
    mode: 'remote',
    status: 'checked_in',
    phone: '+234 000 000 0019',
    email: 'tunde@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w6',
    name: 'Amina Yusuf',
    initials: 'AY',
    role: 'Fleet Supervisor',
    deptId: 'fleet',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_out',
    phone: '+234 000 000 0020',
    email: 'amina@acmelogistics.ng',
    standing: 'good',
    isHod: true,
  },
  {
    id: 'w7',
    name: 'Brian Otieno',
    initials: 'BO',
    role: 'Depot Lead',
    deptId: 'fleet',
    branchId: 'nairobi',
    branch: 'Nairobi Depot',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+254 000 000 0002',
    email: 'brian@acmelogistics.ng',
    standing: 'at_risk',
  },
  {
    id: 'w8',
    name: 'Ifeoma Nwosu',
    initials: 'IN',
    role: 'Payroll Officer',
    deptId: 'fin',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'late',
    phone: '+234 000 000 0028',
    email: 'ifeoma@acmelogistics.ng',
    standing: 'needs_attention',
    isHod: true,
  },
  {
    id: 'w9',
    name: 'Funke Adeyemi',
    initials: 'FA',
    role: 'HR Admin',
    deptId: 'hr',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0008',
    email: 'funke@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w10',
    name: 'Ibrahim Yusuf',
    initials: 'IY',
    role: 'Driver Lead',
    deptId: 'fleet',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0010',
    email: 'ibrahim@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w11',
    name: 'Amaka Eze',
    initials: 'AE',
    role: 'Dispatcher · Accra coverage',
    deptId: 'ops',
    branchId: 'accra',
    branch: 'Accra Hub',
    mode: 'remote',
    status: 'late',
    phone: '+233 000 000 0001',
    email: 'amaka@acmelogistics.ng',
    standing: 'at_risk',
  },
  {
    id: 'w12',
    name: 'Ngozi Bello',
    initials: 'NB',
    role: 'Warehouse Supervisor',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_out',
    phone: '+234 000 000 0021',
    email: 'ngozi.bello@acmelogistics.ng',
    standing: 'needs_attention',
  },
  {
    id: 'w13',
    name: 'Yusuf Lawal',
    initials: 'YL',
    role: 'Driver',
    deptId: 'ops',
    branchId: 'nairobi',
    branch: 'Nairobi Depot',
    mode: 'onsite',
    status: 'away',
    phone: '+254 000 000 0001',
    email: 'yusuf@acmelogistics.ng',
    standing: 'critical',
  },
  {
    id: 'w14',
    name: 'Blessing Okoro',
    initials: 'BO',
    role: 'Admin Assistant',
    deptId: 'hr',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'remote',
    status: 'checked_in',
    phone: '+234 000 000 0004',
    email: 'blessing@acmelogistics.ng',
    standing: 'needs_attention',
  },
  {
    id: 'w15',
    name: 'Segun Obi',
    initials: 'SO',
    role: 'Warehouse Lead',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0006',
    email: 'segun.obi@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w16',
    name: 'Emeka Nwosu',
    initials: 'EN',
    role: 'Forklift Operator',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0011',
    email: 'emeka.nwosu@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w17',
    name: 'Ibrahim Musa',
    initials: 'IM',
    role: 'Packing Lead',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0017',
    email: 'ibrahim.musa@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w18',
    name: 'Chioma Adeyemi',
    initials: 'CA',
    role: 'Shift Coordinator',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0023',
    email: 'chioma.adeyemi@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w19',
    name: 'Aisha Mohammed',
    initials: 'AM',
    role: 'Inventory Clerk',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'late',
    phone: '+234 000 000 0003',
    email: 'aisha.mohammed@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w20',
    name: 'Tolu Adebayo',
    initials: 'TA',
    role: 'Bay Marshal',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'away',
    phone: '+234 000 000 0027',
    email: 'tolu.adebayo@acmelogistics.ng',
    standing: 'needs_attention',
  },
  {
    id: 'w21',
    name: 'Segun Adeyemi',
    initials: 'SA',
    role: 'Branch Manager',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0009',
    email: 'segun@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w22',
    name: 'Bola Adebayo',
    initials: 'BA',
    role: 'State Manager',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0014',
    email: 'bola@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w23',
    name: 'Kwame Asante',
    initials: 'KA',
    role: 'Regional Manager',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0015',
    email: 'kwame@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w24',
    name: 'Aisha Diallo',
    initials: 'AD',
    role: 'National Manager',
    deptId: 'ops',
    branchId: 'ikeja',
    branch: 'Ikeja HQ',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0024',
    email: 'aisha@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w25',
    name: 'Damilola Fashola',
    initials: 'DF',
    role: 'Ops Lead',
    deptId: 'ops',
    branchId: 'lekki',
    branch: 'Lekki Depot',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0007',
    email: 'damilola@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w26',
    name: 'Kunle Balogun',
    initials: 'KB',
    role: 'Fleet Supervisor',
    deptId: 'fleet',
    branchId: 'lekki',
    branch: 'Lekki Depot',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0025',
    email: 'kunle@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w27',
    name: 'Sade Ogunleye',
    initials: 'SO',
    role: 'Dispatcher',
    deptId: 'ops',
    branchId: 'lekki',
    branch: 'Lekki Depot',
    mode: 'onsite',
    status: 'late',
    phone: '+234 000 000 0002',
    email: 'sade@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w28',
    name: 'Femi Adekunle',
    initials: 'FA',
    role: 'Ops Lead',
    deptId: 'ops',
    branchId: 'ibadan',
    branch: 'Ibadan Hub',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0018',
    email: 'femi.adekunle@acmelogistics.ng',
    standing: 'excellent',
  },
  {
    id: 'w29',
    name: 'Bukola Akinola',
    initials: 'BA',
    role: 'Fleet Coordinator',
    deptId: 'fleet',
    branchId: 'ibadan',
    branch: 'Ibadan Hub',
    mode: 'onsite',
    status: 'checked_in',
    phone: '+234 000 000 0016',
    email: 'bukola@acmelogistics.ng',
    standing: 'good',
  },
  {
    id: 'w30',
    name: 'Tunde Ojo',
    initials: 'TO',
    role: 'Bay Marshal',
    deptId: 'ops',
    branchId: 'ibadan',
    branch: 'Ibadan Hub',
    mode: 'onsite',
    status: 'away',
    phone: '+234 000 000 0026',
    email: 'tunde.ojo@acmelogistics.ng',
    standing: 'needs_attention',
  },
];

export type RequestItem = {
  id: string;
  /** Free text (Leave, Travel, Wedding, Medical, ...): whatever the worker wrote. */
  type: string;
  workerName: string;
  workerId: string;
  status: RequestStatus;
  submittedAt: string;
  detail: string;
  amount?: string;
  dates?: string;
  branch?: string;
  responseNote?: string;
  period?: string;
};

export let requests: RequestItem[] = [
  {
    id: 'r16',
    type: 'Leave',
    workerName: 'Ngozi Bello',
    workerId: 'w12',
    status: 'pending',
    submittedAt: '2026-09-12 · 07:05',
    detail: 'Annual leave · 3 days · family visit.',
    dates: '15–17 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r17',
    type: 'Lateness',
    workerName: 'Aisha Mohammed',
    workerId: 'w19',
    status: 'pending',
    submittedAt: '2026-09-12 · 08:40',
    detail: 'BRT delay · arrived 25 minutes late.',
    dates: '12 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r18',
    type: 'Shift swap',
    workerName: 'Chioma Adeyemi',
    workerId: 'w18',
    status: 'pending',
    submittedAt: '2026-09-11 · 19:10',
    detail: 'Swap evening shift with Ibrahim Musa for Thursday.',
    dates: '18 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r20',
    type: 'Travel',
    workerName: 'Fatima Bello',
    workerId: 'w2',
    status: 'approved',
    submittedAt: '2026-08-20 · 10:15',
    detail: 'Ikeja → Abeokuta family support trip · travel day.',
    dates: '28–29 Aug 2026',
    branch: 'Ikeja HQ',
    period: 'last_3',
    responseNote: 'Approved — cover arranged with Amaka.',
  },
  {
    id: 'r21',
    type: 'Lateness',
    workerName: 'Fatima Bello',
    workerId: 'w2',
    status: 'rejected',
    submittedAt: '2026-07-08 · 08:20',
    detail: 'Third Mainland Bridge delay · 35 min.',
    dates: '8 Jul 2026',
    branch: 'Ikeja HQ',
    period: 'last_3',
    responseNote: 'Pattern noted — please leave earlier next time.',
  },
  {
    id: 'r1',
    type: 'Leave',
    workerName: 'Fatima Bello',
    workerId: 'w2',
    status: 'pending',
    submittedAt: '2026-09-11 · 14:22',
    detail: 'Annual leave · 3 days for family event in Abuja.',
    dates: '22–24 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r2',
    type: 'Travel',
    workerName: 'Kwame Mensah',
    workerId: 'w3',
    status: 'pending',
    submittedAt: '2026-09-10 · 09:05',
    detail: 'Accra → Lagos for Q3 ops review at Ikeja HQ.',
    dates: '18–19 Sep 2026',
    amount: '₦185,000',
    branch: 'Accra Hub',
    period: 'this_month',
  },
  {
    id: 'r3',
    type: 'Lateness',
    workerName: 'Ifeoma Nwosu',
    workerId: 'w8',
    status: 'pending',
    submittedAt: '2026-09-12 · 08:12',
    detail: 'Traffic on Ikorodu Rd · arrived 38 minutes late.',
    dates: '12 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r4',
    type: 'Leave',
    workerName: 'Ngozi Eze',
    workerId: 'w4',
    status: 'approved',
    submittedAt: '2026-09-09 · 16:40',
    detail: 'Personal day — vendor interviews prep.',
    dates: '15 Sep 2026',
    branch: 'Ikeja HQ',
    period: 'this_month',
    responseNote: 'Approved — please hand off open tickets to Funke.',
  },
  {
    id: 'r5',
    type: 'Travel',
    workerName: 'Brian Otieno',
    workerId: 'w7',
    status: 'rejected',
    submittedAt: '2026-08-28 · 11:12',
    detail: 'Nairobi → Mombasa site visit request.',
    dates: '5–7 Sep 2026',
    branch: 'Nairobi Depot',
    period: 'last_3',
    responseNote: 'Coverage gap at depot — reschedule after Oct hire.',
  },
  {
    id: 'r6',
    type: 'Lateness',
    workerName: 'Amaka Eze',
    workerId: 'w11',
    status: 'approved',
    submittedAt: '2026-07-14 · 07:55',
    detail: 'Heavy rain · Ring Road flooding.',
    dates: '14 Jul 2026',
    branch: 'Accra Hub',
    period: 'last_year',
    responseNote: 'Noted — one-time exception.',
  },
  {
    id: 'r7',
    type: 'Leave',
    workerName: 'Amina Yusuf',
    workerId: 'w6',
    status: 'approved',
    submittedAt: '2026-08-02 · 10:00',
    detail: 'Annual leave · 5 days.',
    dates: '10–14 Aug 2026',
    branch: 'Ikeja HQ',
    period: 'aug_2026',
    responseNote: 'Approved.',
  },
  {
    id: 'r8',
    type: 'Advance',
    workerName: 'Chinedu Okeke',
    workerId: 'w1',
    status: 'pending',
    submittedAt: '2026-09-12 · 08:01',
    detail: 'Salary advance for school fees.',
    amount: '₦120,000',
    branch: 'Ikeja HQ',
    period: 'this_month',
  },
  {
    id: 'r9',
    type: 'Travel',
    workerName: 'Ibrahim Yusuf',
    workerId: 'w10',
    status: 'approved',
    submittedAt: '2026-09-08 · 11:00',
    detail: 'Abuja client trip.',
    dates: '18–19 Sep',
    amount: '₦185,000',
    branch: 'Ikeja HQ',
    period: 'this_month',
    responseNote: 'Approved — receipts within 5 days.',
  },
  {
    id: 'r10',
    type: 'Leave',
    workerName: 'Blessing Okoro',
    workerId: 'w14',
    status: 'rejected',
    submittedAt: '2026-09-02 · 09:30',
    detail: 'Unpaid leave during peak week.',
    dates: '8–12 Sep',
    branch: 'Ikeja HQ',
    period: 'this_month',
    responseNote: 'Unpaid · peak week — reschedule',
  },
  {
    id: 'r11',
    type: 'Lateness',
    workerName: 'Segun Obi',
    workerId: 'w15',
    status: 'approved',
    submittedAt: '2026-08-28 · 08:10',
    detail: 'Rain flooding · 22 min.',
    dates: '28 Aug 2026',
    branch: 'Ikeja HQ',
    period: 'last_3',
    responseNote: 'Approved by Funke.',
  },
  {
    id: 'r12',
    type: 'Leave',
    workerName: 'Funke Adeyemi',
    workerId: 'w9',
    status: 'approved',
    submittedAt: '2026-03-18 · 10:20',
    detail: 'Annual leave · 4 days.',
    dates: '24–27 Mar 2026',
    branch: 'Ikeja HQ',
    period: 'last_6',
    responseNote: 'Approved — coverage arranged with HR backup.',
  },
  {
    id: 'r13',
    type: 'Travel',
    workerName: 'Kwame Mensah',
    workerId: 'w3',
    status: 'rejected',
    submittedAt: '2026-01-22 · 14:05',
    detail: 'Accra → Abidjan exploratory visit.',
    dates: '3–5 Feb 2026',
    amount: '₦240,000',
    branch: 'Accra Hub',
    period: 'this_year',
    responseNote: 'Budget freeze Q1 — revisit in Q2.',
  },
  {
    id: 'r14',
    type: 'Leave',
    workerName: 'Brian Otieno',
    workerId: 'w7',
    status: 'approved',
    submittedAt: '2025-11-04 · 09:40',
    detail: 'Annual leave · 5 days.',
    dates: '10–14 Nov 2025',
    branch: 'Nairobi Depot',
    period: 'all',
    responseNote: 'Approved — enjoy the break.',
  },
  {
    id: 'r15',
    type: 'Lateness',
    workerName: 'Ifeoma Nwosu',
    workerId: 'w8',
    status: 'rejected',
    submittedAt: '2025-06-12 · 08:30',
    detail: 'Repeated morning delay without notice.',
    dates: '12 Jun 2025',
    branch: 'Ikeja HQ',
    period: 'all',
    responseNote: 'Pattern noted — please use formal leave next time.',
  },
];

export type TicketItem = {
  id: string;
  title: string;
  workerName: string;
  workerId: string;
  status: TicketStatus;
  severity: 'low' | 'medium' | 'high';
  category: string;
  openedAt: string;
  closedAt?: string;
  summary: string;
  timeline: { label: string; at: string; note: string; tone?: 'teal' | 'gold' | 'muted' }[];
  period?: 'this_month' | 'last_3' | 'last_year';
  raisedBy?: string;
  issuedBy?: string;
  concerned?: string;
  location?: string;
  workerStatus?: string;
  branchCode?: string;
  age?: string;
  code?: string;
  /** Automatic "came late" ticket (SQL 050). Only HR/Admin can excuse or resolve it. */
  autoLate?: boolean;
  lateMinutes?: number;
  /** HR/Admin marked the lateness as excused (status stays 'resolved'). */
  excused?: boolean;
};

export let tickets: TicketItem[] = [
  {
    id: 't188',
    title: 'Bay radio dead zone · dispatch desk',
    workerName: 'Fatima Bello',
    workerId: 'w2',
    status: 'open',
    severity: 'medium',
    category: 'Facilities',
    openedAt: '2026-09-12',
    summary:
      'Report that radios on channel 2 drop near the south bay during morning dispatch. Logged against the desk you cover. Please Ack or Contest.',
    period: 'this_month',
    raisedBy: 'Ops floor · morning stand-up',
    issuedBy: 'Funke Adeyemi · HR',
    concerned: 'Fatima Bello · Dispatcher',
    location: 'Ikeja HQ · Nigeria',
    workerStatus: 'Not yet responded',
    branchCode: 'Ikeja NG',
    age: '2h',
    code: '#188',
    timeline: [
      { label: 'Issued by Funke · HR', at: '05:40', note: 'Directed at you' },
      { label: 'Awaiting you', at: 'Now', note: 'Ack closes · Contest → HR', tone: 'muted' },
    ],
  },
  {
    id: 't180',
    title: 'Late desk handoff',
    workerName: 'Fatima Bello',
    workerId: 'w2',
    status: 'acknowledged',
    severity: 'low',
    category: 'Duty negligence',
    openedAt: '2026-08-14',
    closedAt: '2026-08-14',
    summary: 'Morning desk handoff note arrived 18 minutes late.',
    period: 'last_3',
    issuedBy: 'Funke Adeyemi · HR',
    concerned: 'Fatima Bello · Dispatcher',
    location: 'Ikeja HQ · Nigeria',
    workerStatus: 'Acknowledged',
    branchCode: 'Ikeja NG',
    age: '29d',
    code: '#180',
    timeline: [
      { label: 'Issued by Funke · HR', at: '14 Aug · 08:10', note: 'Handoff delay flagged.' },
      { label: 'Worker acknowledged', at: '14 Aug · 09:02', note: 'Ack — will use checklist.' },
      { label: 'Closed', at: '14 Aug · 09:02', note: 'Ack closes the ticket automatically.' },
    ],
  },
  {
    id: 't192',
    title: 'Verbal abuse · dispatch bay',
    workerName: 'Segun Obi',
    workerId: 'w15',
    status: 'open',
    severity: 'high',
    category: 'Conduct',
    openedAt: '2026-09-12',
    summary:
      'Report of raised voice and demeaning language toward a junior dispatcher during the 07:30 stand-up. Escalated from Ops floor.',
    period: 'this_month',
    raisedBy: 'Junior dispatcher · Ops floor',
    issuedBy: 'Funke Adeyemi · HR',
    concerned: 'Segun Obi · Warehouse Lead',
    location: 'Ikeja HQ · Nigeria',
    workerStatus: 'Not yet responded',
    branchCode: 'Ikeja NG',
    age: '4h',
    code: '#192',
    timeline: [
      { label: 'Raised from Ops floor', at: '07:40', note: 'Junior dispatcher report' },
      { label: 'Issued by Funke · HR', at: '07:48', note: 'Assigned Segun as concerned' },
      { label: 'Awaiting worker', at: 'Now', note: 'Ack closes · Contest → HR Uphold / Dismiss', tone: 'muted' },
    ],
  },
  {
    id: 't184',
    title: 'AC failure · Ops floor',
    workerName: 'Emeka Obi',
    workerId: 'w1',
    status: 'open',
    severity: 'high',
    category: 'Facilities',
    openedAt: '2026-09-11',
    summary:
      'Both split units on the Ikeja operations floor failed this morning. Temperature is above 32°C. Dispatch radios overheating. Raised by Kemi after the 10am stand-up.',
    period: 'this_month',
    raisedBy: 'Kemi Oladele · Finance',
    issuedBy: 'Funke Adeyemi · HR',
    concerned: 'Emeka Obi · Facilities HOD',
    location: 'Ikeja HQ · Nigeria',
    workerStatus: 'Not yet responded',
    branchCode: 'Ikeja NG',
    age: '3h',
    code: '#184',
    timeline: [
      { label: 'Raised by Kemi Oladele', at: '10:18', note: '"Floor is unusable by noon."' },
      { label: 'Issued by Funke · HR', at: '10:22', note: 'Assigned Emeka as concerned' },
      { label: 'Escalated to CEO view', at: '10:41', note: 'Auto-rule · High + Facilities' },
      { label: 'Awaiting worker response', at: 'Now', note: 'Worker may Acknowledge or Contest · HR will close' },
    ],
  },
  {
    id: 't1',
    title: 'Late arrival pattern',
    workerName: 'Ifeoma Nwosu',
    workerId: 'w8',
    status: 'acknowledged',
    severity: 'medium',
    category: 'Attendance',
    openedAt: '2026-09-05',
    closedAt: '2026-09-05',
    summary: 'HR issued a concern after 4 late check-ins in 2 weeks.',
    period: 'this_month',
    branchCode: 'Ikeja NG',
    location: 'Ikeja HQ · Nigeria',
    code: '#101',
    age: '7d',
    timeline: [
      { label: 'Issued by HR', at: '5 Sep · 10:12', note: 'Concern opened — late pattern over 2 weeks.' },
      { label: 'Worker acknowledged', at: '5 Sep · 15:40', note: 'Acknowledged; committed to earlier commute.' },
      { label: 'Closed', at: '5 Sep · 15:41', note: 'Ack closes the ticket automatically.' },
    ],
  },
  {
    id: 't2',
    title: 'Geofence miss — Accra Hub',
    workerName: 'Kwame Mensah',
    workerId: 'w3',
    status: 'contested',
    severity: 'high',
    category: 'Attendance',
    openedAt: '2026-09-10',
    summary: 'Check-in attempted 1.2 km outside hub fence.',
    period: 'this_month',
    branchCode: 'Accra GH',
    location: 'Accra Hub · Ghana',
    code: '#102',
    age: '2d',
    timeline: [
      { label: 'Issued by HR', at: '10 Sep · 08:55', note: 'Outside geofence on morning shift.' },
      { label: 'Worker contested', at: '10 Sep · 09:20', note: 'Claims GPS drift near Ring Road. Photos attached.' },
    ],
  },
  {
    id: 't3',
    title: 'Missing timesheet',
    workerName: 'Brian Otieno',
    workerId: 'w7',
    status: 'open',
    severity: 'low',
    category: 'Duty negligence',
    openedAt: '2026-09-11',
    summary: 'Week of 1–5 Sep timesheet still open.',
    period: 'this_month',
    branchCode: 'Nairobi KE',
    location: 'Nairobi Depot · Kenya',
    code: '#103',
    age: '1d',
    timeline: [
      { label: 'Issued by HR', at: '11 Sep · 12:00', note: 'Reminder escalated to concern.' },
    ],
  },
  {
    id: 't4',
    title: 'Unprofessional client call',
    workerName: 'Amaka Eze',
    workerId: 'w11',
    status: 'resolved',
    severity: 'high',
    category: 'Conduct',
    openedAt: '2026-08-20',
    closedAt: '2026-08-22',
    summary: 'Client reported raised voice during dispatch call.',
    period: 'last_3',
    branchCode: 'Accra GH',
    location: 'Accra Hub · Ghana',
    code: '#104',
    age: '23d',
    timeline: [
      { label: 'Issued by HR', at: '20 Aug · 11:00', note: 'Conduct concern from Accra client feedback.' },
      { label: 'Worker contested', at: '20 Aug · 16:30', note: 'Disputes tone; cites poor line quality.' },
      { label: 'HR resolved — upheld', at: '22 Aug · 14:10', note: 'Partial uphold. Coaching plan + apology call.' },
    ],
  },
  {
    id: 't5',
    title: 'Shift handover skipped',
    workerName: 'Ibrahim Yusuf',
    workerId: 'w10',
    status: 'resolved',
    severity: 'medium',
    category: 'Duty negligence',
    openedAt: '2026-07-03',
    closedAt: '2026-07-04',
    summary: 'Morning fleet checklist not completed before handoff.',
    period: 'last_year',
    branchCode: 'Ikeja NG',
    location: 'Ikeja HQ · Nigeria',
    code: '#105',
    age: '71d',
    timeline: [
      { label: 'Issued by HR', at: '3 Jul · 09:15', note: 'Duty negligence — incomplete handover.' },
      { label: 'Worker acknowledged', at: '3 Jul · 18:00', note: 'Acknowledged; will use checklist going forward.' },
      { label: 'HR resolved', at: '4 Jul · 10:00', note: 'Closed after ack + verbal coaching.' },
    ],
  },
  {
    id: 't6',
    title: 'Gate badge not returned',
    workerName: 'Segun Obi',
    workerId: 'w15',
    status: 'open',
    severity: 'medium',
    category: 'Security',
    openedAt: '2026-09-09',
    summary: 'Visitor gate badge still checked out after shift end.',
    period: 'this_month',
    branchCode: 'Ikeja NG',
    location: 'Ikeja HQ · Nigeria',
    code: '#106',
    age: '3d',
    timeline: [
      { label: 'Issued by HR', at: '9 Sep · 19:10', note: 'Security log mismatch at main gate.' },
    ],
  },
  {
    id: 't7',
    title: 'Payroll deduction dispute',
    workerName: 'Amaka Eze',
    workerId: 'w11',
    status: 'acknowledged',
    severity: 'low',
    category: 'Payroll',
    openedAt: '2026-09-08',
    summary: 'Worker disputes lateness deduction on Aug payslip.',
    period: 'this_month',
    branchCode: 'Accra GH',
    location: 'Accra Hub · Ghana',
    code: '#107',
    age: '4d',
    timeline: [
      { label: 'Issued by HR', at: '8 Sep · 11:00', note: 'Payslip query escalated to concern.' },
      { label: 'Worker acknowledged', at: '8 Sep · 16:20', note: 'Acknowledged; awaiting finance review.' },
    ],
  },
];

export type ComplaintItem = {
  id: string;
  title: string;
  fromName: string;
  fromId: string;
  status: 'open' | 'responded';
  submittedAt: string;
  body: string;
  response?: string;
  directedTo: 'ceo' | 'hr' | 'hod' | 'bm' | 'both';
  code?: string;
  age?: string;
  category?: string;
  branchLabel?: string;
  statusLabel?: string;
};

export let complaints: ComplaintItem[] = [
  {
    id: 'c1',
    title: 'Unsafe loading bay lighting',
    fromName: 'Segun Obi',
    fromId: 'w15',
    status: 'open',
    submittedAt: '2026-09-12 · 06:10',
    body: 'Bay 3 lights failed again after 7pm. Drivers struggle to load safely. This is the third report this month.',
    directedTo: 'ceo',
    code: '#C18',
    age: '2h',
    category: 'Safety',
    branchLabel: 'Operations · Ikeja NG',
    statusLabel: 'New · To you',
  },
  {
    id: 'c16',
    title: 'Handover pressure after overtime',
    fromName: 'Amaka Eze',
    fromId: 'w11',
    status: 'open',
    submittedAt: '2026-09-11 · 18:00',
    body: 'After back-to-back overtime, handover notes are being skipped and the next shift starts cold.',
    directedTo: 'both',
    code: '#C16',
    age: 'Yesterday',
    category: 'Workplace',
    branchLabel: 'Accra GH',
    statusLabel: 'Awaiting you',
  },
  {
    id: 'c14',
    title: 'July allowance not paid',
    fromName: 'Yusuf Lawal',
    fromId: 'w13',
    status: 'open',
    submittedAt: '2026-09-10 · 09:00',
    body: 'July transport allowance still missing on my Nairobi pay slip.',
    directedTo: 'hr',
    code: '#C14',
    age: '2d',
    category: 'Pay',
    branchLabel: 'Nairobi KE',
    statusLabel: 'With HR',
  },
  {
    id: 'c2',
    title: 'Payroll delay for remotes',
    fromName: 'Tunde Adeyemi',
    fromId: 'w5',
    status: 'responded',
    submittedAt: '2026-09-07 · 11:00',
    body: 'September advance for remotes landed 2 days late.',
    response: 'Finance confirmed a bank cut-off issue. Next cycle will go out a day early.',
    directedTo: 'ceo',
    code: '#C12',
    age: '5d',
    category: 'Pay',
    branchLabel: 'Remote · NG',
    statusLabel: 'Responded',
  },
  {
    id: 'c21',
    title: 'Night desk radio coverage',
    fromName: 'Fatima Bello',
    fromId: 'w2',
    status: 'open',
    submittedAt: '2026-09-10 · 21:10',
    body: 'Channel 2 drops on night desk near south bay. Drivers cannot confirm slots. Logged twice with Facilities.',
    directedTo: 'hr',
    code: '#C21',
    age: '2d',
    category: 'Facilities',
    branchLabel: 'Operations · Ikeja NG',
    statusLabel: 'Open · To HR',
  },
  {
    id: 'c12b',
    title: 'Bay lighting on early shift',
    fromName: 'Fatima Bello',
    fromId: 'w2',
    status: 'responded',
    submittedAt: '2026-08-18 · 06:40',
    body: 'Bay 2 lights still dim before 07:00. Hard to check manifests safely.',
    response: 'Facilities replaced two fixtures. Please confirm on next early shift.',
    directedTo: 'hod',
    code: '#C12',
    age: 'Aug',
    category: 'Safety',
    branchLabel: 'Operations · Ikeja NG',
    statusLabel: 'Responded · HOD',
  },
  {
    id: 'c3',
    title: 'Shift roster published late',
    fromName: 'Fatima Bello',
    fromId: 'w2',
    status: 'open',
    submittedAt: '2026-09-12 · 07:30',
    body: 'Ops roster for next week still not posted. Team cannot plan childcare.',
    directedTo: 'hod',
    code: '#C19',
    age: '1h',
    category: 'Scheduling',
    branchLabel: 'Operations · Ikeja NG',
    statusLabel: 'New · To HOD',
  },
  {
    id: 'c4',
    title: 'Forklift battery swap delays',
    fromName: 'Emeka Nwosu',
    fromId: 'w16',
    status: 'open',
    submittedAt: '2026-09-12 · 05:50',
    body: 'Bay 1 chargers are shared with Fleet and we lose 40 minutes every morning swap.',
    directedTo: 'hod',
    code: '#C20',
    age: '3h',
    category: 'Equipment',
    branchLabel: 'Operations · Ikeja NG',
    statusLabel: 'New · To HOD',
  },
  {
    id: 'c22',
    title: 'Fleet bay shared charger queue',
    fromName: 'Amina Yusuf',
    fromId: 'w6',
    status: 'open',
    submittedAt: '2026-09-12 · 08:20',
    body: 'Fleet and Ops are queueing for Bay 1 chargers again. Need Branch Manager call on schedule.',
    directedTo: 'bm',
    code: '#C22',
    age: '40m',
    category: 'Equipment',
    branchLabel: 'Fleet · Ikeja NG',
    statusLabel: 'New · To Branch Manager',
  },
];

export type ChatMessage = {
  id: string;
  fromMe: boolean;
  fromName?: string;
  /** Sender's profile id (live chats) — tap name/avatar opens the brief profile. */
  senderId?: string;
  senderInitials?: string;
  text: string;
  at: string;
  attachment?: string;
  attachmentUri?: string;
  attachmentKind?: 'file' | 'image' | 'video' | 'audio';
  /** Voice messages: recorded length in ms */
  audioDurationMs?: number;
  /** ISO timestamp when recipient read (DMs); null/undefined = sent only */
  readAt?: string | null;
  /** ISO creation time (live chats): `at` is re-derived from it so cached messages never show a stale "Yesterday". */
  createdAt?: string;
  /** Attachment details (live chats). Width/height lay the bubble out before the file loads (no jump, no crop). */
  attachmentMime?: string;
  attachmentSize?: number;
  attachmentW?: number;
  attachmentH?: number;
  /** Storage path inside the chat-media bucket and when the signed URL in attachmentUri stops working (ms epoch). */
  attachmentPath?: string;
  attachmentExp?: number;
  /** Local-only: a message being sent (uploading) or one that failed (tap to retry). */
  sendState?: 'sending' | 'failed';
  /** Local-only: 0..1 upload progress while sendState === 'sending'. */
  progress?: number;
  /** Local-only: error text shown on a failed bubble. */
  sendError?: string;
  // ---- chat v2 (SQL 056-060). All optional: a server without them simply never sets these.
  /** 'poll' bubbles render a poll; 'system' lines are small centred notes. */
  kind?: 'text' | 'poll' | 'system';
  /** Set on a thread reply: the message it answers (replies never appear in the main timeline). */
  parentId?: string;
  /** Reply to ONE message (not a thread): the id of the message being answered, and a short copy of it for the quote box. */
  quoteId?: string;
  quote?: { id: string; name?: string; text: string; mediaKind?: string; deleted?: boolean };
  replyCount?: number;
  lastReplyAt?: string | null;
  edited?: boolean;
  /** Deleted by the sender or a moderator: the text is gone, a "message deleted" placeholder shows. */
  deleted?: boolean;
  forwarded?: boolean;
  /** I was mentioned (@me, @everyone, @my department, ...). */
  mentionedMe?: boolean;
  mentionUsers?: string[];
  mentionGroups?: string[];
  reactions?: { emoji: string; count: number; mine: boolean }[];
  saved?: boolean;
  pinned?: boolean;
  poll?: ChatPoll;
};

export type ChatPoll = {
  id: string;
  question: string;
  multi: boolean;
  closed: boolean;
  closesAt?: string | null;
  createdBy?: string | null;
  totalVoters: number;
  options: { id: string; label: string; votes: number; mine: boolean }[];
};

export type ChatKind = 'general' | 'branch' | 'department' | 'restricted' | 'group' | 'dm';

export type ChatThread = {
  id: string;
  kind: ChatKind;
  title: string;
  subtitle: string;
  unread: number;
  preview: string;
  at: string;
  pinned?: boolean;
  online?: boolean;
  messages: ChatMessage[];
  memberIds?: string[];
  /** DM only: the other person's user id (for their profile picture). */
  peerId?: string;
  /** Who sent the last message (live chats): lets the list hide the preview of a blocked person's message. */
  lastSenderId?: string | null;
  // ---- chat v2 (all optional; filled from chat_home / chat_open)
  branchId?: string | null;
  branchName?: string | null;
  deptId?: string | null;
  deptName?: string | null;
  restrictedType?: 'management' | 'hr' | null;
  /** Muted by me (1h / 8h / 24h / until I turn it on). */
  muted?: boolean;
  mutedUntil?: string | null;
  notify?: 'all' | 'mentions' | 'none';
  mentionUnread?: number;
  hidden?: boolean;
  memberCount?: number;
  /** ISO time of the last message (the list re-derives `at` from it). */
  lastAt?: string | null;
  archived?: boolean;
  /** I may pin / moderate / use @everyone in this chat. */
  canManage?: boolean;
  canPost?: boolean;
  myRole?: 'owner' | 'moderator' | 'member' | null;
};

export let chats: ChatThread[] = [
  {
    id: 'general',
    kind: 'general',
    title: 'General',
    subtitle: 'Everyone · Acme Logistics NG',
    unread: 3,
    preview: 'Chinedu: Contractor on the ops floor…',
    at: '11:18',
    pinned: true,
    memberIds: workers.map((w) => w.id),
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Ngozi Eze', text: 'Reminder: WAT all-hands Friday 10:00 at Ikeja HQ.', at: '09:12' },
      { id: 'm2', fromMe: false, fromName: 'Kwame Mensah', text: 'Accra Hub diesel delivery confirmed for Monday.', at: '10:04' },
      { id: 'm3', fromMe: true, text: 'Thanks team — please keep standing reports current.', at: '10:18' },
      { id: 'm4', fromMe: false, fromName: 'Chinedu Okafor', text: 'Contractor on the ops floor until 14:00 — badges at security.', at: '11:18', attachment: 'badge-list.pdf' },
    ],
  },
  {
    id: 'g-hods',
    kind: 'group',
    title: 'HODs',
    subtitle: 'Group · 4 members',
    unread: 2,
    preview: 'Ngozi: Q3 standing pack attached',
    at: '10:02',
    memberIds: ['w1', 'w4', 'w6', 'w8'],
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Ngozi Eze', text: 'Q3 standing pack attached — please review Critical and At Risk.', at: '09:40', attachment: 'q3-standing.pdf' },
      { id: 'm2', fromMe: false, fromName: 'Chinedu Okafor', text: 'Ops Critical list is ready for your 1:1s.', at: '10:02' },
    ],
  },
  {
    id: 'g-ops',
    kind: 'group',
    title: 'Ikeja ops',
    subtitle: 'Group · 6 members',
    unread: 0,
    preview: 'Fatima: Bay 2 cleared',
    at: 'Yesterday',
    memberIds: ['w1', 'w2', 'w6', 'w10', 'w12'],
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Fatima Bello', text: 'Nairobi depot cleared yesterday backlog.', at: 'Yesterday' },
      { id: 'm2', fromMe: true, text: 'Great — share the standing snapshot.', at: 'Yesterday' },
      { id: 'm3', fromMe: false, fromName: 'Fatima Bello', text: 'Bay 2 cleared.', at: 'Yesterday' },
    ],
  },
  {
    id: 'dm-ngozi',
    kind: 'dm',
    title: 'Ngozi Eze',
    subtitle: 'DM · HR Partner',
    unread: 1,
    preview: 'Can you advise on the Accra geofence contest?',
    at: '08:40',
    online: true,
    memberIds: ['w4'],
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Ngozi Eze', text: 'Can you advise on the Accra geofence contest?', at: '08:40' },
      { id: 'm2', fromMe: true, text: 'Review GPS logs first; I’ll DM a recommendation.', at: '08:55' },
    ],
  },
  {
    id: 'dm-funke',
    kind: 'dm',
    title: 'Funke Adeyemi',
    subtitle: 'DM · HR Admin',
    unread: 1,
    preview: 'Leave liability pack for Friday',
    at: '08:44',
    online: true,
    memberIds: ['w9'],
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Funke Adeyemi', text: 'Leave liability pack for Friday board pack — need your sign-off.', at: '08:44' },
    ],
  },
  {
    id: 'dm-chinedu',
    kind: 'dm',
    title: 'Chinedu Okafor',
    subtitle: 'DM · Ops Lead',
    unread: 0,
    preview: 'You: Noted — keep me posted',
    at: 'Yesterday',
    memberIds: ['w1'],
    messages: [
      { id: 'm1', fromMe: false, fromName: 'Chinedu Okafor', text: 'Contractor access window extended to 16:00.', at: 'Yesterday' },
      { id: 'm2', fromMe: true, text: 'Noted — keep me posted.', at: 'Yesterday' },
    ],
  },
];

export type NoticeItem = {
  id: string;
  title: string;
  body: string;
  audience: 'Everyone' | 'HR' | 'Dept' | 'HOD only' | 'Individual';
  audienceDetail?: string;
  at: string;
  accent: 'teal' | 'danger' | 'gold' | 'indigo';
};

export let notices: NoticeItem[] = [
  {
    id: 'n0',
    title: 'Contractor on packing bay until 15:00',
    body: 'Radios on channel 2. Keep clear of shutter works.',
    audience: 'Dept',
    audienceDetail: 'Operations',
    at: 'Today',
    accent: 'danger',
  },
  {
    id: 'n1',
    title: 'Independence Day hours',
    body: 'Ikeja, Accra, and Nairobi close at 13:00 on 1 Oct. Security remains on site.',
    audience: 'Everyone',
    at: '9 Sep',
    accent: 'teal',
  },
  {
    id: 'n2',
    title: 'AC outage — packing bay',
    body: 'Work from packing until 15:00. Radios with Chinedu.',
    audience: 'Dept',
    audienceDetail: 'Operations',
    at: 'Today',
    accent: 'danger',
  },
  {
    id: 'n3',
    title: 'Q3 standing reviews',
    body: 'Please have your 1:1 notes in by Friday. I will review Critical and At Risk myself.',
    audience: 'HOD only',
    at: '4 Sep',
    accent: 'gold',
  },
];

export const notifications = [
  { id: 'n1', title: 'Ticket #184 escalated', body: 'AC failure · Ops floor · Ikeja NG', at: '20m ago', unread: true },
  { id: 'n2', title: 'Ticket #188 contested', body: 'Yusuf Lawal · Nairobi KE', at: '45m ago', unread: true },
  { id: 'n3', title: 'Leave needs you', body: 'Ngozi Bello · 15–17 Sep', at: '1h ago', unread: true },
  { id: 'n4', title: 'New complaint · #C18', body: 'Segun Obi · unsafe bay lighting', at: '2h ago', unread: true },
  { id: 'n5', title: 'Yusuf Lawal · 3rd day absent', body: 'Nairobi KE · no note on file', at: '3h ago', unread: true },
  { id: 'n6', title: 'Funke Adeyemi messaged you', body: 'Ngozi’s leave — want your call first', at: 'Yesterday', unread: false },
  { id: 'n7', title: 'Commendation delivered', body: 'Segun Obi · weekend coverage', at: '2d ago', unread: false },
  { id: 'n8', title: 'Notice seen by 31 of 42', body: 'AC outage — packing bay', at: '3d ago', unread: false },
];

export const needsAttention = [
  {
    id: 'na1',
    title: '3 lateness requests awaiting review',
    meta: 'Ikeja · Accra',
    route: '/(ceo)/requests',
    tone: 'warning' as const,
  },
  {
    id: 'na2',
    title: 'Geofence contest — Kwame Mensah',
    meta: 'Accra Hub · Advise HR via DM',
    route: '/(ceo)/tickets/t2',
    tone: 'danger' as const,
  },
  {
    id: 'na3',
    title: '2 remote locations pending approval',
    meta: 'Lekki · Yaba',
    route: '/(ceo)/locations/remote-pending',
    tone: 'teal' as const,
  },
  {
    id: 'na4',
    title: 'Complaint: Unsafe loading bay lighting',
    meta: 'Amina Yusuf · Bay 3',
    route: '/(ceo)/tickets/complaint/c1',
    tone: 'warning' as const,
  },
];

export const orgAttendance = {
  pct: 91,
  present: 152,
  late: 17,
  absent: 17,
  expected: 186,
};

export const orgPulse = [
  { id: 'p1', label: 'Pending approvals', value: '7', hint: 'Requests queue', route: '/(ceo)/requests', tone: 'teal' as const },
  { id: 'p2', label: 'Tickets', value: '4', hint: '1 contested', route: '/(ceo)/tickets', tone: 'danger' as const },
  { id: 'p3', label: 'Late', value: '17', hint: 'NG · Accra · Nairobi', route: '/(ceo)/home/attendance', tone: 'warning' as const },
];

export const quickActions = [
  { id: 'qa1', label: 'Onboard', icon: '👤+', route: '/(ceo)/people/activation' },
  { id: 'qa2', label: 'Add dept', icon: '▦', route: '/(ceo)/structure/create-dept' },
  { id: 'qa3', label: 'Add branch', icon: '⌂', route: '/(ceo)/structure/create-branch' },
  { id: 'qa4', label: 'Approve loc', icon: '📍', route: '/(ceo)/locations/remote-pending' },
  { id: 'qa6', label: 'Add role', icon: '🏷', route: '/(ceo)/structure/create-role' },
  { id: 'qa7', label: 'Assign shifts', icon: '⏱', route: '/(ceo)/assign-shifts' },
];

export const remotePending = [
  {
    id: 'rp1',
    workerName: 'Tunde Adeyemi',
    workerId: 'w5',
    label: 'Home office — Lekki Phase 1',
    address: '12 Admiralty Way, Lekki, Lagos',
    coords: { lat: 6.4474, lng: 3.4722 },
    submittedAt: '11 Sep · 16:20',
    note: 'Primary remote workspace for Finance analysis.',
  },
  {
    id: 'rp2',
    workerName: 'Ngozi Eze',
    workerId: 'w4',
    label: 'Hybrid desk — Yaba',
    address: 'Tech Hub, Herbert Macaulay Way, Yaba',
    coords: { lat: 6.5095, lng: 3.3711 },
    submittedAt: '10 Sep · 09:05',
    note: 'Vendor interview days only.',
  },
];

export const standingMetricsFull = {
  attendanceRate: '78%',
  unexcusedAbsences: 4,
  onTimeRate: '71%',
  latenessEvents: 9,
  dutiesDone: '12 / 18',
  ticketsOpen: 2,
  requests: 3,
  commendations: 0,
  presentDays: 18,
  lateDays: 9,
  absentDays: 4,
  avgHours: '7h 42m',
  remoteDays: 0,
  leaveDays: 1,
  overtimeHours: '2h 10m',
  standingScore: 62,
  badge: 'needs_attention' as StandingBadge,
  joined: '4 Mar 2024',
  why: [
    'Attendance rate below team median (91%) over the last 3 months.',
    'Four unexcused absences with no note on file.',
    'Nine lateness events — pattern flagged for HOD review.',
    'Two open tickets still awaiting worker acknowledgement.',
    'No commendations offsetting the risk signals this period.',
  ],
};

/** @deprecated use standingMetricsFull */
export const standingMetrics = standingMetricsFull;

export function standingLabel(s: StandingBadge): string {
  switch (s) {
    case 'excellent':
      return 'Excellent';
    case 'good':
      return 'Good';
    case 'needs_attention':
      return 'Needs attention';
    case 'at_risk':
      return 'At risk';
    case 'critical':
      return 'Critical';
    case 'building':
    case 'none':
      return 'Building';
  }
}

export function standingTone(s: StandingBadge): 'success' | 'teal' | 'warning' | 'danger' | 'rejected' | 'neutral' {
  switch (s) {
    case 'excellent':
      return 'success';
    case 'good':
      return 'teal';
    case 'needs_attention':
      return 'warning';
    case 'at_risk':
      return 'danger';
    case 'critical':
      return 'rejected';
    case 'building':
    case 'none':
      return 'neutral';
  }
}

export function workersByDept(deptId: string, branchId?: string) {
  return workers.filter(
    (w) => w.deptId === deptId && (!branchId || branchId === 'all' || w.branchId === branchId)
  );
}

/** Filter people in a dept across one or more branch ids. */
export function workersByDeptInBranches(deptId: string, branchIds: string[]) {
  const set = new Set(branchIds);
  return workers.filter((w) => w.deptId === deptId && set.has(w.branchId));
}

export function workersByBranch(branchId: string) {
  return workers.filter((w) => w.branchId === branchId);
}

export function getWorker(id: string) {
  return workers.find((w) => w.id === id);
}

export function getRequest(id: string) {
  return requests.find((r) => r.id === id);
}

export function getTicket(id: string) {
  return tickets.find((t) => t.id === id);
}

export function getComplaint(id: string) {
  return complaints.find((c) => c.id === id);
}

export function getChat(id: string) {
  return chats.find((c) => c.id === id);
}

export function getNotice(id: string) {
  return notices.find((n) => n.id === id);
}

export function getBranch(id: string) {
  return branches.find((b) => b.id === id);
}

export function getRemotePending(id: string) {
  return remotePending.find((r) => r.id === id);
}

export function updateRequestStatus(id: string, status: RequestStatus, responseNote?: string) {
  requests = requests.map((r) =>
    r.id === id ? { ...r, status, responseNote: responseNote ?? r.responseNote } : r
  );
}

export function respondToComplaint(id: string, response: string) {
  complaints = complaints.map((c) =>
    c.id === id ? { ...c, status: 'responded' as const, response } : c
  );
}

export function addNotice(n: NoticeItem) {
  notices = [n, ...notices];
}

export function addChat(thread: ChatThread) {
  chats = [thread, ...chats];
}

export function appendChatMessage(chatId: string, msg: ChatMessage) {
  chats = chats.map((c) =>
    c.id === chatId
      ? { ...c, messages: [...c.messages, msg], preview: msg.text, at: msg.at, unread: 0 }
      : c
  );
}

export const mockInsideGeofence = true;

/** Legacy alias — HR Partner Ngozi (not the demo HR Admin). Prefer `hr`. */
export const hrWorker = workers.find((w) => w.id === 'w4')!;

/** Demo HR / Admin user — Funke Adeyemi · locked to Ikeja HQ. */
export const hr = {
  id: 'hr-1',
  workerId: 'w9',
  name: 'Funke Adeyemi',
  initials: 'FA',
  title: 'HR Admin',
  org: 'Acme Logistics NG',
  email: 'funke@acmelogistics.ng',
  phone: '+234 000 000 0008',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
};

/** HR is always scoped to one branch. Sample: Ikeja HQ / Ikeja NG. */
export const hrBranchId = 'ikeja';
export const hrBranchCode = 'Ikeja NG';
export const hrBranchName = 'Ikeja HQ';

export function isHrBranchWorker(w: Worker): boolean {
  return w.branchId === hrBranchId;
}

export function hrWorkers(): Worker[] {
  return workers.filter(isHrBranchWorker);
}

export function hrRequests(): RequestItem[] {
  return requests.filter((r) => {
    if (r.branch === hrBranchName || r.branch === 'Ikeja') return true;
    const w = getWorker(r.workerId);
    return !!w && isHrBranchWorker(w);
  });
}

export function hrTickets(): TicketItem[] {
  return tickets.filter(
    (t) =>
      t.branchCode === hrBranchCode ||
      (t.location ?? '').includes('Ikeja') ||
      (!!getWorker(t.workerId) && isHrBranchWorker(getWorker(t.workerId)!))
  );
}

export function hrComplaints(): ComplaintItem[] {
  return complaints.filter((c) => {
    const label = c.branchLabel ?? '';
    if (label.includes('Ikeja')) return true;
    const w = getWorker(c.fromId);
    return !!w && isHrBranchWorker(w);
  });
}

export function hrRemotePending() {
  return remotePending.filter((r) => {
    const w = getWorker(r.workerId);
    // Ikeja branch remotes + Lekki/Yaba HQ remotes (no Accra/Nairobi)
    if (!w) return false;
    if (isHrBranchWorker(w)) return true;
    if (w.branchId === 'remote' && (r.address.includes('Lagos') || r.address.includes('Yaba') || r.address.includes('Lekki')))
      return true;
    return false;
  });
}

export type ActivationItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  dept: string;
  mode: WorkMode;
  status: 'pending' | 'accepted' | 'expired';
  sentAt: string;
  branchId: string;
};

export let activations: ActivationItem[] = [
  {
    id: 'a1',
    name: 'Kemi Oladele',
    email: 'kemi@acmelogistics.ng',
    role: 'Worker',
    dept: 'Finance',
    mode: 'onsite',
    status: 'pending',
    sentAt: '11 Sep · 09:40',
    branchId: 'ikeja',
  },
  {
    id: 'a2',
    name: 'David Okon',
    email: 'david.okon@acmelogistics.ng',
    role: 'Worker',
    dept: 'Operations',
    mode: 'remote',
    status: 'pending',
    sentAt: '10 Sep · 14:12',
    branchId: 'ikeja',
  },
];

export function hrActivations() {
  return activations.filter((a) => a.branchId === hrBranchId);
}

export const hrPulse = [
  { id: 'hp1', label: 'Pending requests', value: '3', route: '/(hr)/requests', tone: 'teal' as const },
  { id: 'hp2', label: 'Open tickets', value: '2', route: '/(hr)/tickets', tone: 'danger' as const },
  { id: 'hp3', label: 'Activations', value: '2', route: '/(hr)/people/activation', tone: 'warning' as const },
  { id: 'hp4', label: 'Remote locs', value: '2', route: '/(hr)/remotes', tone: 'warning' as const },
];

export const hrQuickActions = [
  { id: 'hqa1', label: 'Issue ticket', icon: 'ticket' as const, route: '/(hr)/tickets/issue' },
  { id: 'hqa2', label: 'Invite', icon: 'user' as const, route: '/(hr)/people/activation' },
  { id: 'hqa3', label: 'Approve req', icon: 'clipboard' as const, route: '/(hr)/requests' },
  { id: 'hqa5', label: 'Add dept', icon: 'building' as const, route: '/(hr)/setup/departments' },
  { id: 'hqa6', label: 'Add role', icon: 'clipboard' as const, route: '/(hr)/setup/roles' },
  { id: 'hqa7', label: 'Assign shifts', icon: 'clock' as const, route: '/(hr)/assign-shifts' },
];

export const hrNotifications = [
  { id: 'hn1', title: 'Leave needs you', body: 'Fatima Bello · 22–24 Sep · Ikeja HQ', at: '20m ago', unread: true },
  { id: 'hn2', title: 'Ticket #184 awaiting worker', body: 'AC failure · Ops floor · Ikeja NG', at: '45m ago', unread: true },
  { id: 'hn3', title: 'Ticket #106 open', body: 'Gate badge not returned · Segun Obi', at: '1h ago', unread: true },
  { id: 'hn4', title: 'New complaint · #C18', body: 'Segun Obi · unsafe bay lighting', at: '2h ago', unread: true },
  { id: 'hn5', title: 'Activation pending', body: 'Kemi Oladele · Finance · On-site', at: '3h ago', unread: true },
  { id: 'hn6', title: 'Remote location pending', body: 'Tunde Adeyemi · Lekki Phase 1', at: 'Yesterday', unread: false },
  { id: 'hn7', title: 'Advance request', body: 'Chinedu Okeke · ₦120,000', at: 'Yesterday', unread: false },
  { id: 'hn8', title: 'Notice seen by 18 of 22', body: 'AC outage — packing bay · Ikeja', at: '3d ago', unread: false },
];


/** Demo HOD — Chinedu Okeke · Operations · Ikeja HQ only. */
export const hod = {
  id: 'hod-1',
  workerId: 'w1',
  name: 'Chinedu Okeke',
  initials: 'CO',
  title: 'Ops Lead',
  org: 'Acme Logistics NG',
  email: 'chinedu.okeke@acmelogistics.ng',
  phone: '+234 000 000 0005',
  deptId: 'ops' as const,
  deptName: 'Operations',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'Operations · Ikeja HQ',
};

export const hodDeptId = 'ops';
export const hodBranchId = 'ikeja';
export const hodBranchName = 'Ikeja HQ';
export const hodBranchCode = 'Ikeja NG';

export function isHodDeptWorker(w: Worker): boolean {
  return w.deptId === hodDeptId;
}

/** Ops directory for HOD — prefer Ikeja; still Ops-only (no Finance/Fleet). */
export function hodWorkers(opts?: { ikejaOnly?: boolean }): Worker[] {
  const ikejaOnly = opts?.ikejaOnly ?? true;
  return workers.filter((w) => {
    if (!isHodDeptWorker(w)) return false;
    if (w.id === hod.workerId) return false; // self out of team list
    if (ikejaOnly) return w.branchId === hodBranchId;
    return true;
  });
}

export function hodRequests(): RequestItem[] {
  return requests.filter((r) => {
    const w = getWorker(r.workerId);
    return !!w && isHodDeptWorker(w);
  });
}

export function hodTickets(): TicketItem[] {
  return tickets.filter((t) => {
    const w = getWorker(t.workerId);
    if (w && isHodDeptWorker(w)) return true;
    const blob = `${t.location ?? ''} ${t.branchCode ?? ''} ${t.concerned ?? ''} ${t.title} ${t.summary}`;
    return /operations|\bops\b|dispatch bay|ops floor/i.test(blob);
  });
}

export function hodComplaints(): ComplaintItem[] {
  return complaints.filter((c) => {
    if (c.directedTo === 'hod') return true;
    const w = getWorker(c.fromId);
    if (w && isHodDeptWorker(w)) return true;
    const label = c.branchLabel ?? '';
    return /operations/i.test(label);
  });
}

export function hodNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      n.audience === 'HOD only' ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations')
  );
}

export const hodPulse = [
  { id: 'op1', label: 'Present today', value: '36', route: '/(hod)/team', tone: 'teal' as const },
  { id: 'op2', label: 'Pending requests', value: '4', route: '/(hod)/requests', tone: 'warning' as const },
  { id: 'op3', label: 'Open tickets', value: '2', route: '/(hod)/tickets', tone: 'danger' as const },
  { id: 'op4', label: 'Away / late', value: '6', route: '/(hod)/team', tone: 'warning' as const },
];

export const hodQuickActions = [
  { id: 'hqa1', label: 'Approve req', icon: 'clipboard' as const, route: '/(hod)/requests' },
  { id: 'hqa2', label: 'Team', icon: 'users' as const, route: '/(hod)/team' },
  { id: 'hqa4', label: 'Message HR', icon: 'chat' as const, route: '/(hod)/chats/dm-funke' },
  { id: 'hoqashift', label: 'Assign shifts', icon: 'clock' as const, route: '/(hod)/assign-shifts' },
];

export const hodNotifications = [
  { id: 'hon1', title: 'Leave needs you', body: 'Fatima Bello · 22–24 Sep · Ops', at: '20m ago', unread: true },
  { id: 'hon2', title: 'Ticket #192 open', body: 'Verbal abuse · dispatch bay · Segun', at: '45m ago', unread: true },
  { id: 'hon3', title: 'Complaint · #C19', body: 'Fatima · shift roster late', at: '1h ago', unread: true },
  { id: 'hon4', title: 'Lateness request', body: 'Aisha Mohammed · 25 min', at: '2h ago', unread: true },
  { id: 'hon5', title: 'Away today', body: 'Tolu Adebayo · no note yet', at: '3h ago', unread: true },
  { id: 'hon6', title: 'Funke Adeyemi messaged you', body: 'Advise on #192 when you can', at: 'Yesterday', unread: false },
  { id: 'hon7', title: 'Notice seen by 28 of 42', body: 'AC outage — packing bay', at: '2d ago', unread: false },
];



/** Demo Branch Manager — Segun Adeyemi · Ikeja HQ · all departments. */
export const bm = {
  id: 'bm-1',
  workerId: 'w21',
  name: 'Segun Adeyemi',
  initials: 'SA',
  title: 'Branch Manager',
  org: 'Acme Logistics NG',
  email: 'segun@acmelogistics.ng',
  phone: '+234 000 000 0009',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'Ikeja HQ · Branch Manager',
};

export const bmBranchId = 'ikeja';
export const bmBranchName = 'Ikeja HQ';
export const bmBranchCode = 'Ikeja NG';

export function isBmBranchWorker(w: Worker): boolean {
  return w.branchId === bmBranchId;
}

/** Ikeja directory for BM — all depts at site; exclude self. */
export function bmWorkers(): Worker[] {
  return workers.filter((w) => isBmBranchWorker(w) && w.id !== bm.workerId);
}

export function bmDepartments() {
  const people = bmWorkers();
  return departments
    .map((d) => ({
      ...d,
      count: people.filter((w) => w.deptId === d.id).length,
    }))
    .filter((d) => d.count > 0 || d.id === 'ops' || d.id === 'hr' || d.id === 'fin' || d.id === 'fleet');
}

export function bmRequests(): RequestItem[] {
  return requests.filter((r) => {
    const w = getWorker(r.workerId);
    if (w && isBmBranchWorker(w)) return true;
    return r.branch === bmBranchName || r.branch === 'Ikeja' || (r.branch ?? '').includes('Ikeja');
  });
}

export function bmTickets(): TicketItem[] {
  return tickets.filter((t) => {
    const w = getWorker(t.workerId);
    if (w && isBmBranchWorker(w)) return true;
    return (
      t.branchCode === bmBranchCode ||
      (t.location ?? '').includes('Ikeja') ||
      (t.branchCode ?? '').includes('Ikeja')
    );
  });
}

export function bmComplaints(): ComplaintItem[] {
  return complaints.filter((c) => {
    if (c.directedTo === 'bm' || c.directedTo === 'both') return true;
    const w = getWorker(c.fromId);
    if (w && isBmBranchWorker(w)) return true;
    const label = c.branchLabel ?? '';
    return label.includes('Ikeja');
  });
}

export function bmNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      n.audience === 'HOD only' ||
      (n.audienceDetail ?? '').toLowerCase().includes('ikeja') ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations')
  );
}

export const bmPulse = [
  { id: 'bp1', label: 'Present today', value: '68', route: '/(branch)/team', tone: 'teal' as const },
  { id: 'bp2', label: 'Pending requests', value: '7', route: '/(branch)/requests', tone: 'warning' as const },
  { id: 'bp3', label: 'Open tickets', value: '4', route: '/(branch)/tickets', tone: 'danger' as const },
  { id: 'bp4', label: 'Away / late', value: '9', route: '/(branch)/team', tone: 'warning' as const },
];

export const bmQuickActions = [
  { id: 'bqa1', label: 'View requests', icon: 'clipboard' as const, route: '/(branch)/requests' },
  { id: 'bqa2', label: 'Team', icon: 'users' as const, route: '/(branch)/team' },
  { id: 'bqa4', label: 'Message HR', icon: 'chat' as const, route: '/(branch)/chats/dm-funke' },
  { id: 'bqashift', label: 'Assign shifts', icon: 'clock' as const, route: '/(branch)/assign-shifts' },
];

export const bmNotifications = [
  { id: 'bn1', title: 'Leave needs you', body: 'Fatima Bello · 22–24 Sep · Ikeja HQ', at: '20m ago', unread: true },
  { id: 'bn2', title: 'Ticket #192 open', body: 'Verbal abuse · dispatch bay · view only', at: '45m ago', unread: true },
  { id: 'bn3', title: 'Complaint · #C22', body: 'Amina Yusuf · Fleet · To Branch Manager', at: '1h ago', unread: true },
  { id: 'bn4', title: 'Lateness request', body: 'Aisha Mohammed · 25 min · Ops', at: '2h ago', unread: true },
  { id: 'bn5', title: 'Away today', body: 'Tolu Adebayo · no note yet', at: '3h ago', unread: true },
  { id: 'bn6', title: 'Funke Adeyemi messaged you', body: 'Want your read on #192', at: 'Yesterday', unread: false },
  { id: 'bn7', title: 'Notice seen by 54 of 78', body: 'Contractor on site · Ikeja HQ', at: '2d ago', unread: false },
];


/** —— Optional geo managers (State / Regional / National) —— */

function branchLabelMatch(label: string | undefined, branchIds: string[]): boolean {
  const l = (label ?? '').toLowerCase();
  if (!l) return false;
  if (branchIds.includes('ikeja') && (l.includes('ikeja') || l.includes('lagos'))) return true;
  if (branchIds.includes('lekki') && l.includes('lekki')) return true;
  if (branchIds.includes('ibadan') && (l.includes('ibadan') || l.includes('oyo'))) return true;
  if (branchIds.includes('accra') && (l.includes('accra') || l.includes('ghana'))) return true;
  if (branchIds.includes('nairobi') && (l.includes('nairobi') || l.includes('kenya'))) return true;
  return false;
}

function filterWorkersByBranches(branchIds: string[], excludeWorkerId?: string): Worker[] {
  const set = new Set(branchIds);
  return workers.filter((w) => set.has(w.branchId) && w.id !== excludeWorkerId);
}

function filterRequestsByBranches(branchIds: string[]): RequestItem[] {
  const set = new Set(branchIds);
  return requests.filter((r) => {
    const w = getWorker(r.workerId);
    if (w && set.has(w.branchId)) return true;
    return branchLabelMatch(r.branch, branchIds);
  });
}

function filterTicketsByBranches(branchIds: string[]): TicketItem[] {
  const set = new Set(branchIds);
  return tickets.filter((t) => {
    const w = getWorker(t.workerId);
    if (w && set.has(w.branchId)) return true;
    const code = (t.branchCode ?? '').toLowerCase();
    const loc = (t.location ?? '').toLowerCase();
    if (branchIds.includes('ikeja') && (code.includes('ikeja') || loc.includes('ikeja') || loc.includes('lagos'))) return true;
    if (branchIds.includes('lekki') && (code.includes('lekki') || loc.includes('lekki'))) return true;
    if (branchIds.includes('ibadan') && (code.includes('ibadan') || loc.includes('ibadan') || loc.includes('oyo'))) return true;
    if (branchIds.includes('accra') && (code.includes('accra') || loc.includes('accra') || code.includes('gh'))) return true;
    if (branchIds.includes('nairobi') && (code.includes('nairobi') || loc.includes('nairobi') || code.includes('ke'))) return true;
    return false;
  });
}

function filterComplaintsByBranches(branchIds: string[]): ComplaintItem[] {
  const set = new Set(branchIds);
  return complaints.filter((c) => {
    if (c.directedTo === 'bm' || c.directedTo === 'both') {
      const w = getWorker(c.fromId);
      if (!w || set.has(w.branchId) || branchLabelMatch(c.branchLabel, branchIds)) return true;
    }
    const w = getWorker(c.fromId);
    if (w && set.has(w.branchId)) return true;
    return branchLabelMatch(c.branchLabel, branchIds);
  });
}

function departmentsForPeople(people: Worker[]) {
  return departments
    .map((d) => ({
      ...d,
      count: people.filter((w) => w.deptId === d.id).length,
    }))
    .filter((d) => d.count > 0 || d.id === 'ops' || d.id === 'hr' || d.id === 'fin' || d.id === 'fleet');
}

/** State Manager — Bola Adebayo · Lagos · Ikeja + Lekki */
export const stateMgr = {
  id: 'state-1',
  workerId: 'w22',
  name: 'Bola Adebayo',
  initials: 'BA',
  title: 'State Manager',
  org: 'Acme Logistics NG',
  email: 'bola@acmelogistics.ng',
  phone: '+234 000 000 0014',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'Lagos · State Manager',
  scopeLabel: 'Lagos',
};

export const stateMgrBranchIds = ['ikeja', 'lekki'] as const;
export const stateMgrBranchId = 'ikeja';
export const stateMgrBranchName = 'Ikeja HQ';
export const stateMgrBranchCode = 'Ikeja NG';

export function stateMgrWorkers(): Worker[] {
  return filterWorkersByBranches([...stateMgrBranchIds], stateMgr.workerId);
}
export function stateMgrDepartments() {
  return departmentsForPeople(stateMgrWorkers());
}
export function stateMgrRequests(): RequestItem[] {
  return filterRequestsByBranches([...stateMgrBranchIds]);
}
export function stateMgrTickets(): TicketItem[] {
  return filterTicketsByBranches([...stateMgrBranchIds]);
}
export function stateMgrComplaints(): ComplaintItem[] {
  return filterComplaintsByBranches([...stateMgrBranchIds]);
}
export function stateMgrNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      n.audience === 'HOD only' ||
      (n.audienceDetail ?? '').toLowerCase().includes('ikeja') ||
      (n.audienceDetail ?? '').toLowerCase().includes('lekki') ||
      (n.audienceDetail ?? '').toLowerCase().includes('lagos') ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations')
  );
}
export const stateMgrPulse = [
  { id: 'sp1', label: 'Present today', value: '88', route: '/(state)/team', tone: 'teal' as const },
  { id: 'sp2', label: 'Pending requests', value: '7', route: '/(state)/requests', tone: 'warning' as const },
  { id: 'sp3', label: 'Open tickets', value: '4', route: '/(state)/tickets', tone: 'danger' as const },
  { id: 'sp4', label: 'Away / late', value: '11', route: '/(state)/team', tone: 'warning' as const },
];
export const stateMgrQuickActions = [
  { id: 'sqa1', label: 'View requests', icon: 'clipboard' as const, route: '/(state)/requests' },
  { id: 'sqa2', label: 'Team', icon: 'users' as const, route: '/(state)/team' },
  { id: 'sqa4', label: 'Message HR', icon: 'chat' as const, route: '/(state)/chats/dm-funke' },
  { id: 'sqashift', label: 'Assign shifts', icon: 'clock' as const, route: '/(state)/assign-shifts' },
];
export const stateMgrNotifications = [
  { id: 'sn1', title: 'Leave pending (view)', body: 'Fatima Bello · 22–24 Sep · Lagos', at: '20m ago', unread: true },
  { id: 'sn2', title: 'Ticket #192 open', body: 'Verbal abuse · dispatch bay · advise HR', at: '45m ago', unread: true },
  { id: 'sn3', title: 'Complaint · #C22', body: 'Amina Yusuf · Fleet · Ikeja', at: '1h ago', unread: true },
  { id: 'sn4', title: 'Lateness request', body: 'Sade Ogunleye · Lekki Depot', at: '2h ago', unread: true },
  { id: 'sn5', title: 'Away today', body: 'Tolu Adebayo · Ikeja · no note yet', at: '3h ago', unread: true },
  { id: 'sn6', title: 'Funke Adeyemi messaged you', body: 'Want your read on #192', at: 'Yesterday', unread: false },
  { id: 'sn7', title: 'Notice seen · Lekki', body: 'Lagos multi-branch safety brief', at: '2d ago', unread: false },
];

/** Regional Manager — Kwame Asante · South West · Ikeja + Lekki + Ibadan (no Accra/Nairobi) */
export const regionalMgr = {
  id: 'regional-1',
  workerId: 'w23',
  name: 'Kwame Asante',
  initials: 'KA',
  title: 'Regional Manager',
  org: 'Acme Logistics NG',
  email: 'kwame@acmelogistics.ng',
  phone: '+234 000 000 0015',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'South West · Regional Manager',
  scopeLabel: 'South West',
};

export const regionalMgrBranchIds = ['ikeja', 'lekki', 'ibadan'] as const;
export const regionalMgrBranchId = 'ikeja'; // default chip / home geofence
export const regionalMgrBranchName = 'South West';
export const regionalMgrBranchCode = 'SW';

export function regionalMgrWorkers(branchFilter?: string): Worker[] {
  const ids =
    branchFilter && branchFilter !== 'all'
      ? [branchFilter]
      : [...regionalMgrBranchIds];
  return filterWorkersByBranches(ids, regionalMgr.workerId);
}
export function regionalMgrDepartments(branchFilter?: string) {
  return departmentsForPeople(regionalMgrWorkers(branchFilter));
}
export function regionalMgrRequests(): RequestItem[] {
  return filterRequestsByBranches([...regionalMgrBranchIds]);
}
export function regionalMgrTickets(): TicketItem[] {
  return filterTicketsByBranches([...regionalMgrBranchIds]);
}
export function regionalMgrComplaints(): ComplaintItem[] {
  return filterComplaintsByBranches([...regionalMgrBranchIds]);
}
export function regionalMgrNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      n.audience === 'HOD only' ||
      (n.audienceDetail ?? '').toLowerCase().includes('ikeja') ||
      (n.audienceDetail ?? '').toLowerCase().includes('lekki') ||
      (n.audienceDetail ?? '').toLowerCase().includes('ibadan') ||
      (n.audienceDetail ?? '').toLowerCase().includes('south west') ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations')
  );
}
export const regionalMgrPulse = [
  { id: 'rp1', label: 'Present today', value: '106', route: '/(regional)/team', tone: 'teal' as const },
  { id: 'rp2', label: 'Pending requests', value: '9', route: '/(regional)/requests', tone: 'warning' as const },
  { id: 'rp3', label: 'Open tickets', value: '5', route: '/(regional)/tickets', tone: 'danger' as const },
  { id: 'rp4', label: 'Away / late', value: '13', route: '/(regional)/team', tone: 'warning' as const },
];
export const regionalMgrQuickActions = [
  { id: 'rqa1', label: 'View requests', icon: 'clipboard' as const, route: '/(regional)/requests' },
  { id: 'rqa2', label: 'Team', icon: 'users' as const, route: '/(regional)/team' },
  { id: 'rqa4', label: 'Message HR', icon: 'chat' as const, route: '/(regional)/chats/dm-funke' },
  { id: 'rqashift', label: 'Assign shifts', icon: 'clock' as const, route: '/(regional)/assign-shifts' },
];
export const regionalMgrNotifications = [
  { id: 'rn1', title: 'Leave pending (view)', body: 'Fatima Bello · Ikeja · South West', at: '20m ago', unread: true },
  { id: 'rn2', title: 'Ticket #192 open', body: 'Advise HR · Ikeja dispatch bay', at: '45m ago', unread: true },
  { id: 'rn3', title: 'Ibadan hub away', body: 'Tunde Ojo · Bay Marshal · Ibadan', at: '1h ago', unread: true },
  { id: 'rn4', title: 'Complaint · #C22', body: 'Amina Yusuf · Fleet · Ikeja', at: '2h ago', unread: true },
  { id: 'rn5', title: 'Lateness request', body: 'Sade Ogunleye · Lekki Depot', at: '3h ago', unread: true },
  { id: 'rn6', title: 'Funke Adeyemi messaged you', body: 'Want your read on #192', at: 'Yesterday', unread: false },
  { id: 'rn7', title: 'Notice seen · Ibadan', body: 'South West safety brief', at: '2d ago', unread: false },
];

/** National Manager — Aisha Diallo · Nigeria · all NG branches · NOT CEO */
export const nationalMgr = {
  id: 'national-1',
  workerId: 'w24',
  name: 'Aisha Diallo',
  initials: 'AD',
  title: 'National Manager',
  org: 'Acme Logistics NG',
  email: 'aisha@acmelogistics.ng',
  phone: '+234 000 000 0024',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'Nigeria · National Manager',
  scopeLabel: 'Nigeria',
};

export const nationalMgrBranchIds = ['ikeja', 'lekki', 'ibadan'] as const;
export const nationalMgrBranchId = 'ikeja';
export const nationalMgrBranchName = 'Ikeja HQ';
export const nationalMgrBranchCode = 'Ikeja NG';

export function nationalMgrWorkers(): Worker[] {
  return filterWorkersByBranches([...nationalMgrBranchIds], nationalMgr.workerId);
}
export function nationalMgrDepartments() {
  return departmentsForPeople(nationalMgrWorkers());
}
export function nationalMgrRequests(): RequestItem[] {
  return filterRequestsByBranches([...nationalMgrBranchIds]);
}
export function nationalMgrTickets(): TicketItem[] {
  return filterTicketsByBranches([...nationalMgrBranchIds]);
}
export function nationalMgrComplaints(): ComplaintItem[] {
  return filterComplaintsByBranches([...nationalMgrBranchIds]);
}
export function nationalMgrNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      n.audience === 'HOD only' ||
      (n.audienceDetail ?? '').toLowerCase().includes('ikeja') ||
      (n.audienceDetail ?? '').toLowerCase().includes('lekki') ||
      (n.audienceDetail ?? '').toLowerCase().includes('ibadan') ||
      (n.audienceDetail ?? '').toLowerCase().includes('nigeria') ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations')
  );
}
export const nationalMgrPulse = [
  { id: 'np1', label: 'Present today', value: '106', route: '/(national)/team', tone: 'teal' as const },
  { id: 'np2', label: 'Pending requests', value: '7', route: '/(national)/requests', tone: 'warning' as const },
  { id: 'np3', label: 'Open tickets', value: '4', route: '/(national)/tickets', tone: 'danger' as const },
  { id: 'np4', label: 'Away / late', value: '13', route: '/(national)/team', tone: 'warning' as const },
];
export const nationalMgrQuickActions = [
  { id: 'nqa1', label: 'View requests', icon: 'clipboard' as const, route: '/(national)/requests' },
  { id: 'nqa2', label: 'Team', icon: 'users' as const, route: '/(national)/team' },
  { id: 'nqa4', label: 'Message HR', icon: 'chat' as const, route: '/(national)/chats/dm-funke' },
  { id: 'nqashift', label: 'Assign shifts', icon: 'clock' as const, route: '/(national)/assign-shifts' },
];
export const nationalMgrNotifications = [
  { id: 'nn1', title: 'Leave pending (view)', body: 'Fatima Bello · 22–24 Sep · Nigeria', at: '20m ago', unread: true },
  { id: 'nn2', title: 'Ticket #192 open', body: 'Advise HR · Ikeja · Nigeria', at: '45m ago', unread: true },
  { id: 'nn3', title: 'Complaint · #C22', body: 'Amina Yusuf · Fleet · Ikeja', at: '1h ago', unread: true },
  { id: 'nn4', title: 'Lateness request', body: 'Sade Ogunleye · Lekki', at: '2h ago', unread: true },
  { id: 'nn5', title: 'Away today', body: 'Tunde Ojo · Ibadan Hub', at: '3h ago', unread: true },
  { id: 'nn6', title: 'Funke Adeyemi messaged you', body: 'Want your read on #192', at: 'Yesterday', unread: false },
  { id: 'nn7', title: 'Notice seen · NG branches', body: 'Contractor on site · Nigeria', at: '2d ago', unread: false },
];



export type AttendanceStats = {
  pct: number;
  present: number;
  late: number;
  absent: number;
  expected: number;
};

/** Sum present/late/absent from branches filtered by ids. */
export function attendanceForBranches(branchIds: string[]): AttendanceStats {
  const set = new Set(branchIds);
  const rows = branches.filter((b) => set.has(b.id));
  const present = rows.reduce((s, b) => s + b.present, 0);
  const late = rows.reduce((s, b) => s + b.late, 0);
  const absent = rows.reduce((s, b) => s + b.absent, 0);
  const expected = rows.reduce((s, b) => s + b.headcount, 0) || present + late + absent;
  const onSite = present + late;
  const pct = expected > 0 ? Math.round((onSite / expected) * 100) : 0;
  return { pct, present, late, absent, expected };
}

export type TicketAction = 'resolve' | 'uphold' | 'dismiss';

export function updateTicketStatus(
  id: string,
  status: TicketStatus,
  timelineNote?: { label: string; note: string }
) {
  const at = 'Just now';
  tickets = tickets.map((t) => {
    if (t.id !== id) return t;
    const entry = timelineNote
      ? { label: timelineNote.label, at, note: timelineNote.note, tone: 'teal' as const }
      : null;
    return {
      ...t,
      status,
      closedAt:
        status === 'resolved' || status === 'acknowledged' ? '2026-09-12' : t.closedAt,
      workerStatus:
        status === 'resolved'
          ? 'Resolved by HR'
          : status === 'contested'
            ? 'Contested'
            : status === 'acknowledged'
              ? 'Acknowledged'
              : t.workerStatus,
      timeline: entry ? [...t.timeline, entry] : t.timeline,
    };
  });
}

export function addTicket(t: TicketItem) {
  tickets = [t, ...tickets];
}

export function addActivation(a: ActivationItem) {
  activations = [a, ...activations];
}

/** —— Worker demo persona: Fatima Bello (w2) —— */
export const worker = {
  id: 'worker-1',
  workerId: 'w2',
  name: 'Fatima Bello',
  initials: 'FB',
  title: 'Dispatcher',
  org: 'Acme Logistics NG',
  email: 'fatima@acmelogistics.ng',
  phone: '+234 000 000 0012',
  deptId: 'ops' as const,
  deptName: 'Operations',
  branchId: 'ikeja' as const,
  branchName: 'Ikeja HQ',
  branchCode: 'Ikeja NG',
  badge: 'Dispatcher · Operations · Ikeja HQ',
  managerName: 'Chinedu Okeke',
  managerTitle: 'HOD',
  joined: '14 Jan 2025',
  standing: 'good' as StandingBadge,
  standingPct: 91,
};

export function workerRequests(): RequestItem[] {
  return requests.filter((r) => r.workerId === worker.workerId);
}

export function workerTickets(): TicketItem[] {
  return tickets.filter((t) => t.workerId === worker.workerId);
}

export function workerComplaints(): ComplaintItem[] {
  return complaints.filter((c) => c.fromId === worker.workerId);
}

export function workerNotices(): NoticeItem[] {
  return notices.filter(
    (n) =>
      n.audience === 'Everyone' ||
      n.audience === 'Dept' ||
      (n.audienceDetail ?? '').toLowerCase().includes('operations') ||
      (n.audienceDetail ?? '').toLowerCase().includes('dispatch')
  );
}

export function workerUnreadNotices(): number {
  // Demo: treat Today / recent dept notices as unread
  return workerNotices().filter((n) => n.at === 'Today' || n.id === 'n4').length;
}

export const workerPulse = [
  { id: 'wp1', label: 'My requests', value: '1', route: '/(worker)/requests', tone: 'warning' as const },
  { id: 'wp2', label: 'Tickets on me', value: '1', route: '/(worker)/tickets', tone: 'danger' as const },
  { id: 'wp3', label: 'Unread notifications', value: '2', route: '/(worker)/notifications', tone: 'warning' as const },
  { id: 'wp4', label: 'Standing', value: 'Good', route: '/(worker)/standing', tone: 'teal' as const },
];

export const workerQuickActions = [
  { id: 'wqa1', label: 'New request', icon: 'clipboard' as const, route: '/(worker)/requests/new' },
  { id: 'wqa2', label: 'Chat', icon: 'chat' as const, route: '/(worker)/chats' },
  { id: 'wqa3', label: 'Notifications', icon: 'bell' as const, route: '/(worker)/notifications' },
  { id: 'wqa4', label: 'Standing', icon: 'award' as const, route: '/(worker)/standing' },
];

export const workerNotifications = [
  { id: 'wn1', title: 'Ticket #188 awaiting you', body: 'Bay radio dead zone · Ack or Contest', at: '20m ago', unread: true },
  { id: 'wn2', title: 'Leave pending', body: 'Annual leave · 22–24 Sep · with Chinedu', at: '1h ago', unread: true },
  { id: 'wn3', title: 'Notice · packing bay', body: 'Contractor on site until 15:00', at: '2h ago', unread: true },
  { id: 'wn4', title: 'Funke Adeyemi messaged you', body: 'Confirm radio log when you can', at: 'Yesterday', unread: false },
  { id: 'wn5', title: 'Complaint #C21 with HR', body: 'Night desk radio coverage', at: '2d ago', unread: false },
];

export const workerStandingMetrics = {
  grade: 'B+',
  attendanceRate: '91%',
  punctuality: '88%',
  leaveDays: 4,
  lateEvents: 2,
  presentDays: '18 / 20',
  avgCheckIn: '07:56 WAT',
  openTickets: 1,
  ackClosed: '1 · Aug',
  contests: '0 this month',
  joined: '14 Jan 2025',
  managerNote: {
    initials: 'CO',
    name: 'Chinedu Okeke',
    at: '2 Sep 2026',
    text: 'Reliable on the 06:30 desk. One late due to Third Mainland — documented. Strong handover habit with Amaka.',
  },
};


/** Personal month attendance for a worker (mock). Fatima Bello = w2. */
export function personalAttendance(workerId: string): AttendanceStats & { label: string; hint: string } {
  if (workerId === 'w2' || workerId === worker.workerId) {
    return {
      pct: 90,
      present: 16,
      late: 2,
      absent: 2,
      expected: 20,
      label: 'My attendance · This month',
      hint: 'working days',
    };
  }
  return {
    pct: 95,
    present: 18,
    late: 1,
    absent: 1,
    expected: 20,
    label: 'My attendance · This month',
    hint: 'working days',
  };
}


export function addRequest(r: RequestItem) {
  requests = [r, ...requests];
}

export function cancelRequest(id: string) {
  requests = requests.filter((r) => r.id !== id);
}

export function addComplaint(c: ComplaintItem) {
  complaints = [c, ...complaints];
}

