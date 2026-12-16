import type {
  GeofenceLocation,
  HolidayItem,
  InternshipWindow,
  LeaveRequest,
  Trainee,
} from '../types.ts';

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesTo12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return hhmm;
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export function isSunday(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay() === 0;
}

export function getHolidayForDate(
  dateStr: string,
  holidays: HolidayItem[],
  traineeGender?: 'Female' | 'Male'
): { locked: boolean; reason: string | null; holiday: HolidayItem | null } {
  if (isSunday(dateStr)) {
    return { locked: true, reason: 'Sunday (Weekly Off)', holiday: null };
  }

  const matched = holidays.find((h) => h.date === dateStr && h.enabled);
  if (!matched) {
    return { locked: false, reason: null, holiday: null };
  }

  if (matched.category === 'GAZETTED' || matched.category === 'LOCAL_KULLU') {
    return {
      locked: true,
      reason: `${matched.name} (${matched.category === 'LOCAL_KULLU' ? 'Kullu District Local Holiday' : 'HP Govt. Gazetted Holiday'})`,
      holiday: matched,
    };
  }

  if (matched.category === 'FEMALE_GAZETTED') {
    if (traineeGender === 'Female') {
      return {
        locked: true,
        reason: `${matched.name} (Gazetted Holiday for Female Trainees – Annexure-II)`,
        holiday: matched,
      };
    }
    return { locked: false, reason: null, holiday: matched };
  }

  return { locked: false, reason: null, holiday: matched };
}

export function getActiveTargetForTrainee(
  trainee: Trainee,
  dateStr: string,
  geofences: GeofenceLocation[],
  internshipWindows: InternshipWindow[]
): {
  mode: 'CAMPUS' | 'INTERNSHIP';
  target: GeofenceLocation;
  windowTitle: string;
} {
  const campus =
    geofences.find((g) => g.type === 'CAMPUS') || {
      id: 'diet-kullu-jarad',
      name: 'DIET Kullu (Jarad, Tehsil Bhunter)',
      code: 'DIET-KULLU',
      type: 'CAMPUS' as const,
      block: 'Bhunter',
      lat: 31.8842,
      lng: 77.1453,
      radiusMeters: 150,
    };

  const win = internshipWindows.find((w) => w.year === trainee.year);
  const inInternshipDates =
    win &&
    win.active &&
    dateStr >= win.startDate &&
    dateStr <= win.endDate;

  if (inInternshipDates) {
    if (!trainee.assignedSchoolId || trainee.assignedSchoolName === 'Not Allocated') {
      return {
        mode: 'CAMPUS',
        target: campus,
        windowTitle: `${win.title} (Awaiting School Allocation — Campus GPS)`,
      };
    }
    const school = geofences.find((g) => g.id === trainee.assignedSchoolId);
    if (school) {
      return {
        mode: 'INTERNSHIP',
        target: school,
        windowTitle: win.title,
      };
    }
    return {
      mode: 'INTERNSHIP',
      target: {
        id: trainee.assignedSchoolId,
        name: trainee.assignedSchoolName,
        code: 'PRAC-SCH',
        type: 'PRACTICING_SCHOOL',
        block: 'Kullu',
        lat: trainee.schoolLat || campus.lat,
        lng: trainee.schoolLng || campus.lng,
        radiusMeters: 150,
      },
      windowTitle: win.title,
    };
  }

  return {
    mode: 'CAMPUS',
    target: campus,
    windowTitle: 'Regular Theory & Campus Session (DIET Kullu, Jarad)',
  };
}

export function evaluateTimeWindow(
  attemptType: 'CHECK_IN' | 'CHECK_OUT',
  timeHHMM: string,
  approvedLeave?: LeaveRequest
): {
  allowed: boolean;
  classification: 'ON_TIME' | 'LATE' | 'HALF_DAY_ADJUSTED' | 'LOCKED';
  message: string;
} {
  const mins = timeToMinutes(timeHHMM);

  if (approvedLeave && approvedLeave.status === 'Approved') {
    if (approvedLeave.leaveCategory === 'Full-Day') {
      return {
        allowed: false,
        classification: 'LOCKED',
        message: 'Approved Full-Day Leave is active for this date.',
      };
    }
    if (
      approvedLeave.leaveCategory === 'Half-Day' &&
      approvedLeave.halfDaySession === 'First Half (10:00 AM – 01:00 PM)'
    ) {
      if (attemptType === 'CHECK_IN') {
        // Adjusted Check-In around 01:00 PM (12:45 - 13:20)
        if (mins >= 765 && mins <= 800) {
          return {
            allowed: true,
            classification: 'HALF_DAY_ADJUSTED',
            message: 'First-Half Leave approved: Second-half Check-In accepted (12:45 PM – 01:20 PM).',
          };
        }
        return {
          allowed: false,
          classification: 'LOCKED',
          message: 'First-Half Leave active. Afternoon Check-In window is 12:45 PM – 01:20 PM.',
        };
      }
      // Evening check-out remains 03:50 PM - 04:10 PM
      if (mins >= 950 && mins <= 970) {
        return {
          allowed: true,
          classification: 'HALF_DAY_ADJUSTED',
          message: 'Second-Half Check-Out accepted (03:50 PM – 04:10 PM).',
        };
      }
      return {
        allowed: false,
        classification: 'LOCKED',
        message: 'Evening Check-Out window is 03:50 PM – 04:10 PM.',
      };
    }

    if (
      approvedLeave.leaveCategory === 'Half-Day' &&
      approvedLeave.halfDaySession === 'Second Half (01:00 PM – 04:00 PM)'
    ) {
      if (attemptType === 'CHECK_IN') {
        if (mins >= 590 && mins <= 610) {
          return {
            allowed: true,
            classification: 'ON_TIME',
            message: 'Morning Check-In within official 09:50 AM – 10:10 AM window.',
          };
        }
        if (mins >= 611 && mins <= 630) {
          return {
            allowed: true,
            classification: 'LATE',
            message: 'Check-In between 10:11 AM – 10:30 AM flagged as Late.',
          };
        }
        return {
          allowed: false,
          classification: 'LOCKED',
          message: 'Morning Check-In locked outside 09:50 AM – 10:30 AM.',
        };
      }
      // Adjusted Check-Out around 01:00 PM (12:50 - 13:15)
      if (mins >= 770 && mins <= 795) {
        return {
          allowed: true,
          classification: 'HALF_DAY_ADJUSTED',
          message: 'Second-Half Leave approved: Mid-day Check-Out accepted (12:50 PM – 01:15 PM).',
        };
      }
      return {
        allowed: false,
        classification: 'LOCKED',
        message: 'Second-Half Leave active. Mid-day Check-Out window is 12:50 PM – 01:15 PM.',
      };
    }
  }

  // Standard Full Working Day Rules
  if (attemptType === 'CHECK_IN') {
    if (mins >= 590 && mins <= 610) {
      return {
        allowed: true,
        classification: 'ON_TIME',
        message: 'On-Time Morning Check-In (09:50 AM – 10:10 AM window).',
      };
    }
    if (mins >= 611 && mins <= 630) {
      return {
        allowed: true,
        classification: 'LATE',
        message: 'Check-In recorded after 10:10 AM (10:11 AM – 10:30 AM). Flagged as Late.',
      };
    }
    return {
      allowed: false,
      classification: 'LOCKED',
      message:
        mins < 590
          ? 'Morning Check-In opens at 09:50 AM (Official time 10:00 AM).'
          : 'Check-In locked after 10:30 AM. Apply for Half-Day Leave (First Half) to check in at 01:00 PM.',
    };
  }

  // Evening Check-Out: 15:50 (950) to 16:10 (970)
  if (mins >= 950 && mins <= 970) {
    return {
      allowed: true,
      classification: 'ON_TIME',
      message: 'Evening Check-Out within official 03:50 PM – 04:10 PM window.',
    };
  }

  return {
    allowed: false,
    classification: 'LOCKED',
    message:
      mins < 950
        ? 'Evening Check-Out opens at 03:50 PM (Official time 04:00 PM).'
        : 'Evening Check-Out window closed at 04:10 PM.',
  };
}
