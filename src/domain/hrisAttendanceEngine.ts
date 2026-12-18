import type {
  AttendanceCorrectionRequest,
  AttendanceLeaveRequest,
  AttendanceLocationLog,
  AttendanceMonthlySummary,
  AttendancePenalty,
  AttendanceRateChangeLog,
  AttendanceRecord,
  AttendanceSettings,
  AttendanceStatus,
  AttendanceTierRule,
  CalendarDayColor,
  GpsSuspicionLevel,
  GpsVerificationStatus,
  HolidayCalendarItem,
  PenaltyRoundingMode,
  WorkSchedule,
  WorkScheduleAssignment,
  WorkshopMember,
} from '../types/models.ts';

export const DEFAULT_ATTENDANCE_TIERS: AttendanceTierRule[] = [
  { id: 'tier_1', label: 'Telat Ringan (1–15 menit)', minMinutesLate: 1, maxMinutesLate: 15, penaltyAmountRp: 5000 },
  { id: 'tier_2', label: 'Telat Sedang (16–30 menit)', minMinutesLate: 16, maxMinutesLate: 30, penaltyAmountRp: 15000 },
  { id: 'tier_3', label: 'Telat Berat (31–60 menit)', minMinutesLate: 31, maxMinutesLate: 60, penaltyAmountRp: 30000 },
  { id: 'tier_4', label: 'Telat Ekstrem (> 60 menit)', minMinutesLate: 61, maxMinutesLate: null, penaltyAmountRp: 50000 },
];

export function createDefaultAttendanceSettings(now = Date.now()): AttendanceSettings {
  return {
    id: 'default',
    workshopName: 'ReShoes Workshop Pusat',
    workshopAddress: 'Banjarbaru, Kalimantan Selatan',
    officeLatitude: -3.4418,
    officeLongitude: 114.8316,
    allowedRadiusMeters: 150,
    maxGpsAccuracyMeters: 120,
    gpsRequiredOnCheckIn: true,
    gpsOptionalOnCheckOut: true,
    allowOutOfRadiusWithNote: true,
    blockCheckInOutOfRadius: false,
    allowCheckOut: true,
    autoMarkMissingCheckOutLabel: true,
    defaultStartTime: '09:00',
    defaultEndTime: '18:00',
    lateGraceMinutes: 10,
    lateRoundingMode: 'ACTUAL_MINUTES',
    penaltySchemeType: 'TIERED',
    latePenaltyPerMinuteRp: 1000,
    latePenaltyFlatRp: 15000,
    absentPenaltyPerDayRp: 50000,
    latePenaltyTiers: DEFAULT_ATTENDANCE_TIERS.map((t) => ({ ...t })),
    maxDailyLatePenaltyRp: 50000,
    maxMonthlyTotalPenaltyRp: 300000,
    repeatLateThresholdPerMonth: 3,
    repeatLateMultiplierPct: 125,
    autoCreatePenaltyOnLate: true,
    autoCreatePenaltyOnAbsent: true,
    eodAbsentScanTime: '18:30',
    absentCountsAsLeaveOnlyIfApproved: true,
    annualLeaveQuotaDays: 12,
    monthlyLockEnforceZeroPending: true,
    activeRateVersion: 1,
    updatedById: 'system',
    updatedByName: 'Sistem ReShoes',
    updatedAt: now,
  };
}

export function createDefaultWorkSchedule(now = Date.now()): WorkSchedule {
  return {
    id: 'sched_regular',
    name: 'Shift Reguler Bengkel (Senin–Sabtu)',
    startTime: '09:00',
    endTime: '18:00',
    graceMinutes: 10,
    workingDays: [1, 2, 3, 4, 5, 6],
    isDefault: true,
    isActive: true,
    createdBy: 'system',
    createdAt: now,
    updatedAt: now,
  };
}

export function createInitialRateLog(settings: AttendanceSettings, now = Date.now()): AttendanceRateChangeLog {
  return {
    id: `rate_v${settings.activeRateVersion}`,
    rateVersion: settings.activeRateVersion,
    effectiveFromDate: formatDateYmd(now),
    penaltySchemeType: settings.penaltySchemeType,
    lateGraceMinutes: settings.lateGraceMinutes,
    latePenaltyPerMinuteRp: settings.latePenaltyPerMinuteRp,
    latePenaltyFlatRp: settings.latePenaltyFlatRp,
    absentPenaltyPerDayRp: settings.absentPenaltyPerDayRp,
    latePenaltyTiers: settings.latePenaltyTiers.map((t) => ({ ...t })),
    maxDailyLatePenaltyRp: settings.maxDailyLatePenaltyRp,
    maxMonthlyTotalPenaltyRp: settings.maxMonthlyTotalPenaltyRp,
    changeReason: 'Konfigurasi awal aturan keterlambatan & denda HRIS ReShoes',
    changedById: settings.updatedById || 'system',
    changedByName: settings.updatedByName || 'Sistem ReShoes',
    createdAt: now,
  };
}

export function formatDateYmd(epochMs: number): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatMonthKey(epochMs: number): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr = '9', mStr = '0'] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 9 * 60;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

export function getMinutesOfDay(epochMs: number): number {
  const d = new Date(epochMs);
  return d.getHours() * 60 + d.getMinutes();
}

export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface GpsEvaluationInput {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  accuracyMeters: number | null | undefined;
  isMockFlag?: boolean;
  capturedAtMs: number;
  settings: AttendanceSettings;
  previousLog?: AttendanceLocationLog | null;
}

export interface GpsEvaluationResult {
  distanceMeters: number | null;
  gpsStatus: GpsVerificationStatus;
  suspicionLevel: GpsSuspicionLevel;
  suspicionReasons: string[];
  isBlocked: boolean;
  requiresReview: boolean;
}

export function evaluateGpsVerification(input: GpsEvaluationInput): GpsEvaluationResult {
  const { latitude, longitude, accuracyMeters, isMockFlag, capturedAtMs, settings, previousLog } = input;
  const reasons: string[] = [];

  const hasCoords =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(Math.abs(latitude) < 0.00001 && Math.abs(longitude) < 0.00001);

  if (!hasCoords) {
    reasons.push('Koordinat GPS tidak tersedia atau GPS perangkat nonaktif.');
    return {
      distanceMeters: null,
      gpsStatus: 'GPS_OFF',
      suspicionLevel: settings.gpsRequiredOnCheckIn ? 'HIGH' : 'MEDIUM',
      suspicionReasons: reasons,
      isBlocked: false,
      requiresReview: true,
    };
  }

  const dist = haversineDistanceMeters(
    latitude as number,
    longitude as number,
    settings.officeLatitude,
    settings.officeLongitude,
  );
  const acc = typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) ? Math.round(accuracyMeters) : null;

  if (isMockFlag) {
    reasons.push('Perangkat melaporkan sinyal Mock Location / Fake GPS.');
    return {
      distanceMeters: dist,
      gpsStatus: 'MOCK_LOCATION',
      suspicionLevel: 'HIGH',
      suspicionReasons: reasons,
      isBlocked: false,
      requiresReview: true,
    };
  }

  if (previousLog && previousLog.latitude != null && previousLog.longitude != null) {
    const dtMs = Math.max(1000, capturedAtMs - previousLog.capturedAt);
    if (dtMs < 60 * 60 * 1000) {
      const jumpM = haversineDistanceMeters(latitude as number, longitude as number, previousLog.latitude, previousLog.longitude);
      const speedKmh = (jumpM / 1000) / (dtMs / 3600000);
      if (jumpM > 3000 && speedKmh > 180) {
        reasons.push(`Lompatan koordinat tidak wajar (${Math.round(jumpM / 1000)} km dalam ${Math.round(dtMs / 60000)} menit).`);
      }
    }
  }

  if (acc !== null && acc > settings.maxGpsAccuracyMeters) {
    reasons.push(`Akurasi GPS rendah (±${acc}m > batas ${settings.maxGpsAccuracyMeters}m).`);
  }

  if (dist > settings.allowedRadiusMeters) {
    reasons.push(`Lokasi di luar radius bengkel (${Math.round(dist)}m > batas ${settings.allowedRadiusMeters}m).`);
  }

  if (reasons.some((r) => r.includes('Lompatan koordinat'))) {
    return {
      distanceMeters: dist,
      gpsStatus: 'NEEDS_REVIEW',
      suspicionLevel: 'HIGH',
      suspicionReasons: reasons,
      isBlocked: false,
      requiresReview: true,
    };
  }

  if (dist > settings.allowedRadiusMeters) {
    const blocked = Boolean(settings.blockCheckInOutOfRadius && !settings.allowOutOfRadiusWithNote);
    return {
      distanceMeters: dist,
      gpsStatus: 'OUT_OF_RADIUS',
      suspicionLevel: dist > settings.allowedRadiusMeters * 3 ? 'HIGH' : 'MEDIUM',
      suspicionReasons: reasons,
      isBlocked: blocked,
      requiresReview: true,
    };
  }

  if (acc !== null && acc > settings.maxGpsAccuracyMeters) {
    return {
      distanceMeters: dist,
      gpsStatus: 'LOW_ACCURACY',
      suspicionLevel: 'MEDIUM',
      suspicionReasons: reasons,
      isBlocked: false,
      requiresReview: true,
    };
  }

  return {
    distanceMeters: dist,
    gpsStatus: 'VALID',
    suspicionLevel: 'LOW',
    suspicionReasons: [],
    isBlocked: false,
    requiresReview: false,
  };
}

export function roundLateMinutes(minutes: number, mode: PenaltyRoundingMode): number {
  if (minutes <= 0) return 0;
  if (mode === 'CEIL_5_MIN') return Math.ceil(minutes / 5) * 5;
  if (mode === 'CEIL_15_MIN') return Math.ceil(minutes / 15) * 15;
  return Math.round(minutes);
}

export interface LatePenaltyCalculation {
  isLate: boolean;
  lateMinutes: number;
  roundedLateMinutes: number;
  calculatedAmountRp: number;
  multiplierAppliedPct: number;
  cappedReason: string | null;
}

export function calculateLateAndPenalty(params: {
  checkInEpochMs: number;
  scheduledStartTime: string;
  graceMinutes: number;
  settings: AttendanceSettings;
  priorLateCountThisMonth: number;
  existingPenaltyTotalThisMonthRp: number;
}): LatePenaltyCalculation {
  const {
    checkInEpochMs,
    scheduledStartTime,
    graceMinutes,
    settings,
    priorLateCountThisMonth,
    existingPenaltyTotalThisMonthRp,
  } = params;

  const actualMin = getMinutesOfDay(checkInEpochMs);
  const stdMin = parseTimeToMinutes(scheduledStartTime);
  const rawLateAfterGrace = Math.max(0, actualMin - stdMin - Math.max(0, graceMinutes));

  if (rawLateAfterGrace <= 0) {
    return {
      isLate: false,
      lateMinutes: 0,
      roundedLateMinutes: 0,
      calculatedAmountRp: 0,
      multiplierAppliedPct: 100,
      cappedReason: null,
    };
  }

  const rounded = roundLateMinutes(rawLateAfterGrace, settings.lateRoundingMode);
  let baseAmount: number;

  if (settings.penaltySchemeType === 'PER_MINUTE') {
    baseAmount = rounded * Math.max(0, settings.latePenaltyPerMinuteRp);
  } else if (settings.penaltySchemeType === 'FLAT_PER_LATE') {
    baseAmount = Math.max(0, settings.latePenaltyFlatRp);
  } else if (settings.penaltySchemeType === 'TIERED') {
    const matchedTier =
      settings.latePenaltyTiers.find(
        (t) => rounded >= t.minMinutesLate && (t.maxMinutesLate === null || rounded <= t.maxMinutesLate),
      ) || settings.latePenaltyTiers[settings.latePenaltyTiers.length - 1];
    baseAmount = matchedTier ? Math.max(0, matchedTier.penaltyAmountRp) : 0;
  } else {
    baseAmount = Math.max(0, settings.latePenaltyFlatRp);
  }

  let multiplierPct = 100;
  if (
    settings.repeatLateThresholdPerMonth > 0 &&
    priorLateCountThisMonth + 1 >= settings.repeatLateThresholdPerMonth &&
    settings.repeatLateMultiplierPct > 100
  ) {
    multiplierPct = settings.repeatLateMultiplierPct;
    baseAmount = Math.round((baseAmount * multiplierPct) / 100);
  }

  let finalAmount = baseAmount;
  let cappedReason: string | null = null;

  if (settings.maxDailyLatePenaltyRp > 0 && finalAmount > settings.maxDailyLatePenaltyRp) {
    finalAmount = settings.maxDailyLatePenaltyRp;
    cappedReason = `Dibatasi plafon denda harian Rp${settings.maxDailyLatePenaltyRp.toLocaleString('id-ID')}`;
  }

  if (settings.maxMonthlyTotalPenaltyRp > 0) {
    const remainingMonthlyCap = Math.max(0, settings.maxMonthlyTotalPenaltyRp - existingPenaltyTotalThisMonthRp);
    if (finalAmount > remainingMonthlyCap) {
      finalAmount = remainingMonthlyCap;
      cappedReason = `Dibatasi plafon denda bulanan Rp${settings.maxMonthlyTotalPenaltyRp.toLocaleString('id-ID')}`;
    }
  }

  return {
    isLate: true,
    lateMinutes: rawLateAfterGrace,
    roundedLateMinutes: rounded,
    calculatedAmountRp: finalAmount,
    multiplierAppliedPct: multiplierPct,
    cappedReason,
  };
}

export function resolveScheduleForMemberOnDate(params: {
  memberId: string;
  dateYmd: string;
  schedules: WorkSchedule[];
  assignments: WorkScheduleAssignment[];
  settings: AttendanceSettings;
}): WorkSchedule {
  const { memberId, dateYmd, schedules, assignments, settings } = params;
  const activeAssignment = assignments
    .filter((a) => a.memberId === memberId && a.effectiveFrom <= dateYmd && (!a.effectiveTo || a.effectiveTo >= dateYmd))
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];

  if (activeAssignment) {
    const found = schedules.find((s) => s.id === activeAssignment.scheduleId && s.isActive);
    if (found) return found;
  }

  const def = schedules.find((s) => s.isDefault && s.isActive) || schedules.find((s) => s.isActive);
  if (def) return def;

  return {
    ...createDefaultWorkSchedule(),
    startTime: settings.defaultStartTime,
    endTime: settings.defaultEndTime,
    graceMinutes: settings.lateGraceMinutes,
  };
}

export function resolveCalendarDayColor(status: AttendanceStatus, needsAttention = false): CalendarDayColor {
  if (needsAttention || status === 'POTENTIAL_ABSENT' || status === 'PENDING_VERIFICATION') return 'ORANGE';
  switch (status) {
    case 'PRESENT':
      return 'GREEN';
    case 'LATE':
      return 'YELLOW';
    case 'ABSENT_WITHOUT_NOTICE':
      return 'RED';
    case 'LEAVE_PERMIT':
    case 'ANNUAL_LEAVE':
      return 'BLUE';
    case 'SICK':
      return 'PURPLE';
    case 'WEEKLY_OFF':
    case 'PUBLIC_HOLIDAY':
      return 'GRAY';
    default:
      return 'ORANGE';
  }
}

export interface MonthlyTechAttendanceStats {
  memberId: string;
  memberName: string;
  memberRole: string;
  workingDaysElapsed: number;
  presentDays: number;
  lateDays: number;
  totalLateMinutes: number;
  absentDays: number;
  potentialAbsentDays: number;
  leaveDays: number;
  sickDays: number;
  missingCheckOutCount: number;
  gpsAnomaliesCount: number;
  disciplineRatePct: number;
  totalPenaltiesRp: number;
  collectedPenaltiesRp: number;
  waivedPenaltiesRp: number;
  pendingPenaltiesRp: number;
}

export interface HrisAnalyticsSummary {
  monthKey: string;
  activeStaffCount: number;
  todayStr: string;
  todayPresent: number;
  todayLate: number;
  todayLeaveOrSick: number;
  todayNotCheckedIn: number;
  todayPendingVerification: number;
  monthPresenceRatePct: number;
  monthLateCount: number;
  monthAbsentCount: number;
  monthPotentialAbsentCount: number;
  monthLeaveCount: number;
  monthGpsFlaggedCount: number;
  totalPenaltiesCreatedRp: number;
  totalPenaltiesCollectedRp: number;
  totalPenaltiesWaivedRp: number;
  totalPenaltiesPendingRp: number;
  disputedPenaltiesCount: number;
  pendingLeavesCount: number;
  pendingCorrectionsCount: number;
  perTechStats: MonthlyTechAttendanceStats[];
  weekdayLateCounts: Array<{ dayLabel: string; lateCount: number; absentCount: number }>;
  dailyTrend: Array<{ date: string; label: string; present: number; late: number; absent: number }>;
  insights: Array<{
    id: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    title: string;
    summary: string;
    recommendation: string;
    targetActionLabel: string;
  }>;
}

export function buildHrisAnalytics(params: {
  monthKey: string;
  members: WorkshopMember[];
  records: AttendanceRecord[];
  penalties: AttendancePenalty[];
  leaves: AttendanceLeaveRequest[];
  corrections: AttendanceCorrectionRequest[];
  schedules: WorkSchedule[];
  assignments: WorkScheduleAssignment[];
  holidays: HolidayCalendarItem[];
  settings: AttendanceSettings;
  nowMs?: number;
}): HrisAnalyticsSummary {
  const {
    monthKey,
    members,
    records,
    penalties,
    leaves,
    corrections,
    schedules,
    assignments,
    holidays,
    settings,
    nowMs = Date.now(),
  } = params;

  const staff = members.filter((m) => m.active && m.role !== 'OWNER');
  const todayStr = formatDateYmd(nowMs);
  const monthRecords = records.filter((r) => r.attendanceDate.startsWith(monthKey));
  const monthPenalties = penalties.filter((p) => p.attendanceDate.startsWith(monthKey));

  const todayRecs = records.filter((r) => r.attendanceDate === todayStr);
  const todayPresent = todayRecs.filter((r) => r.attendanceStatus === 'PRESENT').length;
  const todayLate = todayRecs.filter((r) => r.attendanceStatus === 'LATE').length;
  const todayLeaveOrSick = todayRecs.filter((r) =>
    r.attendanceStatus === 'LEAVE_PERMIT' ||
    r.attendanceStatus === 'SICK' ||
    r.attendanceStatus === 'ANNUAL_LEAVE',
  ).length;
  const todayPendingVerification = todayRecs.filter(
    (r) =>
      r.attendanceStatus === 'POTENTIAL_ABSENT' ||
      r.attendanceStatus === 'PENDING_VERIFICATION' ||
      r.approvalStatus === 'PENDING' ||
      r.checkInGpsStatus === 'NEEDS_REVIEW' ||
      r.checkInGpsStatus === 'MOCK_LOCATION',
  ).length;

  const checkedInMemberIdsToday = new Set(todayRecs.map((r) => r.memberId));
  const todayDateObj = new Date(nowMs);
  const todayDow = todayDateObj.getDay();
  const todayHoliday = holidays.find((h) => h.holidayDate === todayStr && h.isWorkshopClosed);
  const todayNotCheckedIn = todayHoliday
    ? 0
    : staff.filter((m) => {
        if (checkedInMemberIdsToday.has(m.id)) return false;
        const sched = resolveScheduleForMemberOnDate({
          memberId: m.id,
          dateYmd: todayStr,
          schedules,
          assignments,
          settings,
        });
        return sched.workingDays.includes(todayDow);
      }).length;

  const perTechStats: MonthlyTechAttendanceStats[] = staff.map((member) => {
    const mRecs = monthRecords.filter((r) => r.memberId === member.id);
    const mPens = monthPenalties.filter((p) => p.memberId === member.id);

    const presentDays = mRecs.filter((r) => r.attendanceStatus === 'PRESENT').length;
    const lateDays = mRecs.filter((r) => r.attendanceStatus === 'LATE').length;
    const totalLateMinutes = mRecs.reduce((sum, r) => sum + (r.lateMinutes || 0), 0);
    const absentDays = mRecs.filter((r) => r.attendanceStatus === 'ABSENT_WITHOUT_NOTICE').length;
    const potentialAbsentDays = mRecs.filter((r) => r.attendanceStatus === 'POTENTIAL_ABSENT').length;
    const leaveDays = mRecs.filter((r) => r.attendanceStatus === 'LEAVE_PERMIT' || r.attendanceStatus === 'ANNUAL_LEAVE').length;
    const sickDays = mRecs.filter((r) => r.attendanceStatus === 'SICK').length;
    const missingCheckOutCount = mRecs.filter((r) => r.missingCheckOutFlag).length;
    const gpsAnomaliesCount = mRecs.filter(
      (r) =>
        r.checkInGpsStatus === 'OUT_OF_RADIUS' ||
        r.checkInGpsStatus === 'LOW_ACCURACY' ||
        r.checkInGpsStatus === 'MOCK_LOCATION' ||
        r.checkInGpsStatus === 'GPS_OFF' ||
        r.checkInGpsStatus === 'NEEDS_REVIEW',
    ).length;

    const scheduledRecCount = presentDays + lateDays + absentDays;
    const disciplineRatePct =
      scheduledRecCount > 0 ? Math.round((presentDays / scheduledRecCount) * 100) : 100;

    const activePens = mPens.filter((p) => p.status !== 'WAIVED');
    const totalPenaltiesRp = activePens.reduce((sum, p) => sum + p.finalAmountRp, 0);
    const collectedPenaltiesRp = mPens
      .filter((p) => p.status === 'COLLECTED' || p.status === 'RECONCILED')
      .reduce((sum, p) => sum + p.finalAmountRp, 0);
    const waivedPenaltiesRp = mPens
      .filter((p) => p.status === 'WAIVED')
      .reduce((sum, p) => sum + p.calculatedAmountRp, 0);
    const pendingPenaltiesRp = mPens
      .filter((p) => p.status === 'DETECTED' || p.status === 'PENDING_REVIEW' || p.status === 'APPROVED' || p.status === 'DISPUTED')
      .reduce((sum, p) => sum + p.finalAmountRp, 0);

    return {
      memberId: member.id,
      memberName: member.displayName,
      memberRole: member.role,
      workingDaysElapsed: scheduledRecCount + leaveDays + sickDays,
      presentDays,
      lateDays,
      totalLateMinutes,
      absentDays,
      potentialAbsentDays,
      leaveDays,
      sickDays,
      missingCheckOutCount,
      gpsAnomaliesCount,
      disciplineRatePct,
      totalPenaltiesRp,
      collectedPenaltiesRp,
      waivedPenaltiesRp,
      pendingPenaltiesRp,
    };
  });

  const totalPresent = perTechStats.reduce((s, t) => s + t.presentDays, 0);
  const monthLateCount = perTechStats.reduce((s, t) => s + t.lateDays, 0);
  const monthAbsentCount = perTechStats.reduce((s, t) => s + t.absentDays, 0);
  const monthPotentialAbsentCount = perTechStats.reduce((s, t) => s + t.potentialAbsentDays, 0);
  const monthLeaveCount = perTechStats.reduce((s, t) => s + t.leaveDays + t.sickDays, 0);
  const monthGpsFlaggedCount = perTechStats.reduce((s, t) => s + t.gpsAnomaliesCount, 0);

  const denominator = totalPresent + monthLateCount + monthAbsentCount;
  const monthPresenceRatePct = denominator > 0 ? Math.round(((totalPresent + monthLateCount) / denominator) * 100) : 100;

  const totalPenaltiesCreatedRp = monthPenalties.reduce((s, p) => s + p.finalAmountRp, 0);
  const totalPenaltiesCollectedRp = monthPenalties
    .filter((p) => p.status === 'COLLECTED' || p.status === 'RECONCILED')
    .reduce((s, p) => s + p.finalAmountRp, 0);
  const totalPenaltiesWaivedRp = monthPenalties
    .filter((p) => p.status === 'WAIVED')
    .reduce((s, p) => s + p.calculatedAmountRp, 0);
  const totalPenaltiesPendingRp = monthPenalties
    .filter((p) => p.status === 'DETECTED' || p.status === 'PENDING_REVIEW' || p.status === 'APPROVED' || p.status === 'DISPUTED')
    .reduce((s, p) => s + p.finalAmountRp, 0);

  const disputedPenaltiesCount = penalties.filter((p) => p.status === 'DISPUTED').length;
  const pendingLeavesCount = leaves.filter((l) => l.status === 'PENDING').length;
  const pendingCorrectionsCount = corrections.filter((c) => c.status === 'PENDING').length;

  const dowLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const weekdayLateCounts = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const dowRecs = monthRecords.filter((r) => new Date(`${r.attendanceDate}T00:00:00`).getDay() === dow);
    return {
      dayLabel: dowLabels[dow],
      lateCount: dowRecs.filter((r) => r.attendanceStatus === 'LATE').length,
      absentCount: dowRecs.filter((r) => r.attendanceStatus === 'ABSENT_WITHOUT_NOTICE').length,
    };
  });

  const [yStr, mStr] = monthKey.split('-');
  const yearNum = Number(yStr) || new Date(nowMs).getFullYear();
  const monthNum = Number(mStr) || new Date(nowMs).getMonth() + 1;
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
  const dailyTrend: Array<{ date: string; label: string; present: number; late: number; absent: number }> = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dStr = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (dStr > todayStr) break;
    const dRecs = monthRecords.filter((r) => r.attendanceDate === dStr);
    dailyTrend.push({
      date: dStr,
      label: String(day),
      present: dRecs.filter((r) => r.attendanceStatus === 'PRESENT').length,
      late: dRecs.filter((r) => r.attendanceStatus === 'LATE').length,
      absent: dRecs.filter((r) => r.attendanceStatus === 'ABSENT_WITHOUT_NOTICE').length,
    });
  }

  const insights: HrisAnalyticsSummary['insights'] = [];
  if (monthGpsFlaggedCount > 0) {
    insights.push({
      id: 'gps-flagged',
      severity: 'WARNING',
      title: `${monthGpsFlaggedCount} Absensi Memiliki Sinyal GPS Perlu Review`,
      summary: 'Ditemukan check-in di luar radius, akurasi GPS rendah, atau anomali koordinat pada bulan ini.',
      recommendation: 'Tinjau tab GPS Monitoring dan verifikasi lokasi perangkat atau kalibrasi koordinat bengkel.',
      targetActionLabel: 'Buka GPS Monitoring',
    });
  }
  if (disputedPenaltiesCount > 0) {
    insights.push({
      id: 'disputed-penalties',
      severity: 'CRITICAL',
      title: `${disputedPenaltiesCount} Keberatan Denda Menunggu Keputusan Owner`,
      summary: 'Teknisi mengajukan keberatan atas denda keterlambatan/alpa. Tutup bulan akan diblokir selama masih ada sengketa.',
      recommendation: 'Review alasan keberatan di Denda & Pelanggaran Center lalu setujui atau bebaskan (waive).',
      targetActionLabel: 'Review Keberatan Denda',
    });
  }
  const topLateTech = [...perTechStats].sort((a, b) => b.lateDays - a.lateDays)[0];
  if (topLateTech && topLateTech.lateDays >= 3) {
    insights.push({
      id: 'repeat-late',
      severity: 'WARNING',
      title: `${topLateTech.memberName} Terlambat ${topLateTech.lateDays}x Bulan Ini`,
      summary: `Total keterlambatan ${topLateTech.totalLateMinutes} menit dengan denda aktif Rp${topLateTech.totalPenaltiesRp.toLocaleString('id-ID')}.`,
      recommendation: 'Lakukan coaching jadwal masuk atau evaluasi beban lembur malam sebelumnya.',
      targetActionLabel: 'Lihat Kalender Kehadiran',
    });
  }
  if (pendingLeavesCount + pendingCorrectionsCount > 0) {
    insights.push({
      id: 'pending-approvals',
      severity: 'INFO',
      title: `${pendingLeavesCount} Izin/Cuti & ${pendingCorrectionsCount} Koreksi Absensi Menunggu Approval`,
      summary: 'Pengajuan tertunda memengaruhi akurasi rekap kehadiran dan status potensi alpa.',
      recommendation: 'Proses persetujuan di tab Izin, Cuti & Koreksi sebelum tutup buku.',
      targetActionLabel: 'Proses Approval',
    });
  }
  if (insights.length === 0) {
    insights.push({
      id: 'hris-healthy',
      severity: 'INFO',
      title: 'Disiplin Kehadiran & Verifikasi GPS dalam Kondisi Baik',
      summary: `Tingkat kehadiran periode ${monthKey} mencapai ${monthPresenceRatePct}% tanpa antrean sengketa denda.`,
      recommendation: 'Pertahankan kedisiplinan check-in dan lakukan tutup bulan tepat waktu.',
      targetActionLabel: 'Lihat Rekap Bulanan',
    });
  }

  return {
    monthKey,
    activeStaffCount: staff.length,
    todayStr,
    todayPresent,
    todayLate,
    todayLeaveOrSick,
    todayNotCheckedIn,
    todayPendingVerification,
    monthPresenceRatePct,
    monthLateCount,
    monthAbsentCount,
    monthPotentialAbsentCount,
    monthLeaveCount,
    monthGpsFlaggedCount,
    totalPenaltiesCreatedRp,
    totalPenaltiesCollectedRp,
    totalPenaltiesWaivedRp,
    totalPenaltiesPendingRp,
    disputedPenaltiesCount,
    pendingLeavesCount,
    pendingCorrectionsCount,
    perTechStats,
    weekdayLateCounts,
    dailyTrend,
    insights,
  };
}

export function canLockAttendanceMonth(params: {
  monthKey: string;
  records: AttendanceRecord[];
  penalties: AttendancePenalty[];
  corrections: AttendanceCorrectionRequest[];
  leaves: AttendanceLeaveRequest[];
}): { allowed: boolean; blockers: string[] } {
  const { monthKey, records, penalties, corrections, leaves } = params;
  const blockers: string[] = [];

  const potentialAbsentCount = records.filter(
    (r) => r.attendanceDate.startsWith(monthKey) && (r.attendanceStatus === 'POTENTIAL_ABSENT' || r.attendanceStatus === 'PENDING_VERIFICATION'),
  ).length;
  if (potentialAbsentCount > 0) {
    blockers.push(`${potentialAbsentCount} absensi berstatus Potensi Alpa / Menunggu Verifikasi.`);
  }

  const pendingApprovals = records.filter(
    (r) => r.attendanceDate.startsWith(monthKey) && r.approvalStatus === 'PENDING',
  ).length;
  if (pendingApprovals > 0) {
    blockers.push(`${pendingApprovals} absensi dengan GPS/anomali belum diverifikasi Owner/Admin.`);
  }

  const disputedPenalties = penalties.filter(
    (p) => p.attendanceDate.startsWith(monthKey) && (p.status === 'DISPUTED' || p.status === 'PENDING_REVIEW'),
  ).length;
  if (disputedPenalties > 0) {
    blockers.push(`${disputedPenalties} denda masih berstatus Keberatan / Pending Review.`);
  }

  const pendingCorrections = corrections.filter(
    (c) => c.targetDate.startsWith(monthKey) && c.status === 'PENDING',
  ).length;
  if (pendingCorrections > 0) {
    blockers.push(`${pendingCorrections} pengajuan koreksi absensi masih PENDING.`);
  }

  const pendingLeaves = leaves.filter(
    (l) => l.status === 'PENDING' && (l.startDate.startsWith(monthKey) || l.endDate.startsWith(monthKey)),
  ).length;
  if (pendingLeaves > 0) {
    blockers.push(`${pendingLeaves} pengajuan izin/cuti pada bulan ini masih PENDING.`);
  }

  return {
    allowed: blockers.length === 0,
    blockers,
  };
}

export function buildMonthlyLockSummary(params: {
  monthKey: string;
  members: WorkshopMember[];
  records: AttendanceRecord[];
  penalties: AttendancePenalty[];
  existingLock?: AttendanceMonthlySummary | null;
}): AttendanceMonthlySummary {
  const { monthKey, members, records, penalties, existingLock } = params;
  const mRecs = records.filter((r) => r.attendanceDate.startsWith(monthKey));
  const mPens = penalties.filter((p) => p.attendanceDate.startsWith(monthKey));
  const activeStaff = members.filter((m) => m.active && m.role !== 'OWNER').length;

  return {
    id: monthKey,
    monthKey,
    status: existingLock?.status || 'OPEN',
    totalEmployees: activeStaff,
    totalPresentDays: mRecs.filter((r) => r.attendanceStatus === 'PRESENT').length,
    totalLateDays: mRecs.filter((r) => r.attendanceStatus === 'LATE').length,
    totalAbsentDays: mRecs.filter((r) => r.attendanceStatus === 'ABSENT_WITHOUT_NOTICE').length,
    totalLeaveDays: mRecs.filter(
      (r) => r.attendanceStatus === 'LEAVE_PERMIT' || r.attendanceStatus === 'SICK' || r.attendanceStatus === 'ANNUAL_LEAVE',
    ).length,
    totalPenaltiesDetectedRp: mPens.reduce((s, p) => s + p.finalAmountRp, 0),
    totalPenaltiesCollectedRp: mPens
      .filter((p) => p.status === 'COLLECTED' || p.status === 'RECONCILED')
      .reduce((s, p) => s + p.finalAmountRp, 0),
    totalPenaltiesWaivedRp: mPens
      .filter((p) => p.status === 'WAIVED')
      .reduce((s, p) => s + p.calculatedAmountRp, 0),
    lockedById: existingLock?.lockedById || null,
    lockedByName: existingLock?.lockedByName || null,
    lockedAt: existingLock?.lockedAt || null,
    lockNotes: existingLock?.lockNotes || null,
    updatedAt: Date.now(),
  };
}
