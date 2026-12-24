import type { AttendanceStatus } from '../lib/attendanceRecords';
import { colors } from '../theme/tokens';

/** Pill label + colours for each attendance status (log, person history). */
export const STATUS_STYLE: Record<AttendanceStatus, { label: string; bg: string; fg: string }> = {
  on_time: { label: 'On time', bg: colors.approvedBg, fg: colors.success },
  late: { label: 'Late', bg: '#FEF3C7', fg: '#B45309' },
  excused: { label: 'Excused', bg: colors.soft, fg: colors.teal },
  holiday: { label: 'Holiday', bg: colors.segTrack, fg: colors.muted },
  absent: { label: 'Absent', bg: colors.rejectedBg, fg: colors.danger },
  pending: { label: 'Not in yet', bg: colors.segTrack, fg: colors.muted },
};
