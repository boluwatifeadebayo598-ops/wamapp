export const colors = {
  teal: '#0F6B5C',
  tealDark: '#09463C',
  gold: '#C4A35A',
  bg: '#F7F6F3',
  surface: '#FFFFFF',
  ink: '#1A1C1E',
  muted: '#6B7280',
  line: '#E5E4E0',
  soft: '#E8F3F0',
  softGold: '#F5EDD8',
  softPurple: '#EEE8FA',
  softDanger: '#FEE2E2',
  softWarn: '#FEF3C7',
  softOrange: '#FFEDD5',
  purple: '#5B4B8A',
  success: '#1B7A4E',
  warning: '#B45309',
  danger: '#B91C1C',
  pendingBg: '#FEF3C7',
  pendingFg: '#B45309',
  approvedBg: '#DCFCE7',
  approvedFg: '#1B7A4E',
  rejectedBg: '#FEE2E2',
  rejectedFg: '#B91C1C',
  white: '#FFFFFF',
  segTrack: '#EEEDEA',
  // Entry-experience (auth) accents
  tealLight: '#1E8C79',
  tealMist: '#D6ECE6',
  tealTint: '#F2F8F6',
  goldDeep: '#A8863A',
  dangerBorder: '#F5C2C2',
  infoBg: '#E8F3F0',
  warnBorder: '#F3D9A0',
  successBorder: '#BFE3CE',
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/**
 * Vertical rhythm for screens (use these instead of ad-hoc margins):
 *  - cardGap: space BELOW every card / block
 *  - sectionGap: extra space ABOVE a section heading (so a heading never sits on the card above it)
 *  - headingGap: space between a section heading and its first item
 */
export const layout = {
  cardGap: 16,
  sectionGap: 24,
  headingGap: 12,
  screenPad: 20,
} as const;

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const shadow = {
  card: {
    shadowColor: '#1A1C1E',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  circle: {
    shadowColor: '#09463C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
} as const;
