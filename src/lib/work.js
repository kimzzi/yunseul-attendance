import { supabase } from './supabase';
import { centerDefaults, maxContractNoteLength } from './centerTerms';
import { isDateKey, monthBounds, weeklyPeriod } from './calendar';

const dateParts = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});
const displayDate = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short',
});
const displayTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit',
});
const inputTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const currency = new Intl.NumberFormat('ko-KR');
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const sessionFields = 'id,instructor_id,center,course,location_note,starts_at,opens_at,closes_at,checked_in_at,confirmed_at,canceled_at,checkin_note,instructor:work_profiles!work_sessions_instructor_fkey(display_name)';

export const koreaDate = (value = Date.now()) => dateParts.format(new Date(value));
export const currentMonth = () => koreaDate().slice(0, 7);
export const formatDate = (value) => displayDate.format(new Date(value));
export const formatTime = (value) => displayTime.format(new Date(value));
export const money = (value) => currency.format(value) + '원';
export const centerFee = (row) => row.billing?.center_fee ?? 0;
export const instructorName = (row) => row.instructor?.display_name ?? '강사';

export const sessionStatus = (row, now) => {
  if (row.canceled_at) return 'canceled';
  if (row.confirmed_at) return 'confirmed';
  if (row.checked_in_at) return 'registered';
  if (now === null || now < Date.parse(row.opens_at)) return 'scheduled';
  if (now > Date.parse(row.closes_at)) return 'missed';
  return 'available';
};

export const statuses = {
  scheduled: '예정', available: '시작 가능', missed: '미등록',
  registered: '시작 기록 완료', confirmed: '확정', canceled: '취소',
};

function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function getProfile(id, signal) {
  return checked(await supabase.from('work_profiles').select('id,display_name,role,must_change_password')
    .eq('id', id).abortSignal(signal).maybeSingle());
}

export async function getInstructors(signal) {
  return checked(await supabase.from('work_profiles').select('id,display_name')
    .eq('role', 'instructor').order('display_name').abortSignal(signal));
}

function sessionQuery({ rates = false, billing = false } = {}) {
  const fields = [sessionFields];
  if (rates) fields.push('instructor_fee');
  if (billing) fields.push('billing:work_billing(center_fee,payment_rule,assignment_note)');
  return supabase.from('work_sessions').select(fields.join(','));
}

async function listSessions(start, end, signal, options) {
  const all = [];
  const size = 200;
  for (let offset = 0; ; offset += size) {
    const rows = checked(await sessionQuery(options)
      .gte('starts_at', start + 'T00:00:00+09:00')
      .lt('starts_at', end + 'T00:00:00+09:00')
      .order('starts_at').order('id').range(offset, offset + size - 1).abortSignal(signal));
    all.push(...rows);
    if (rows.length < size) return all;
  }
}

export function getSessions(month, admin, signal) {
  const { start, end } = monthBounds(month);
  return listSessions(start, end, signal, { rates: true, billing: admin });
}

export function getSchedule(start, end, signal) {
  return listSessions(start, end, signal);
}

export async function getAssignedDay(center, instructor, today, signal) {
  function query() {
    let request = supabase.from('work_sessions').select('starts_at').is('canceled_at', null);
    if (center) request = request.eq('center', center);
    if (uuid.test(instructor)) request = request.eq('instructor_id', instructor);
    return request.limit(1).abortSignal(signal);
  }
  const boundary = today + 'T00:00:00+09:00';
  const next = checked(await query().gte('starts_at', boundary).order('starts_at'))[0];
  if (next) return koreaDate(next.starts_at);
  const previous = checked(await query().lt('starts_at', boundary)
    .order('starts_at', { ascending: false }))[0];
  return previous ? koreaDate(previous.starts_at) : null;
}

export const isInstructorId = (value) => uuid.test(value);

export async function getSession(id, signal, options) {
  if (!uuid.test(id)) return null;
  return checked(await sessionQuery(options).eq('id', id).abortSignal(signal).maybeSingle());
}

export async function serverTime(signal) {
  return checked(await supabase.rpc('work_now').abortSignal(signal));
}

export async function checkIn(id) {
  return checked(await supabase.rpc('work_check_in', { p_id: id }));
}

export async function confirmSessions(ids) {
  return checked(await supabase.rpc('work_verify', { p_ids: ids }));
}

export async function saveException(id, note, cancel) {
  return checked(await supabase.rpc('work_exception', { p_id: id, p_note: note, p_cancel: cancel }));
}

export async function getFutureDeletion(id, signal) {
  if (!uuid.test(id)) return null;
  return checked(await supabase.rpc('work_future_delete_info', { p_id: id }).abortSignal(signal));
}

export async function deleteSession(row, scope) {
  if (scope) return checked(await supabase.rpc('work_delete_future_assignments', {
    p_id: row.id, p_expected_start: row.starts_at, p_expected_end: scope.endDate, p_expected_count: scope.count,
  }));

  const result = await supabase.from('work_sessions').delete()
    .eq('id', row.id).eq('starts_at', row.starts_at).is('checked_in_at', null).select('id').maybeSingle();
  if (!checked(result)) throw new Error('WORK_FUTURE_DELETE_CHANGED');
  return 1;
}

export function createDraft(row) {
  return row ? {
    instructor: row.instructor_id, center: row.center, course: row.course, location: row.location_note,
    date: koreaDate(row.starts_at), time: inputTime.format(new Date(row.starts_at)), frequency: 'once',
    before: String((Date.parse(row.starts_at) - Date.parse(row.opens_at)) / 60_000),
    after: String((Date.parse(row.closes_at) - Date.parse(row.starts_at)) / 60_000),
    instructorFee: String(row.instructor_fee), centerFee: String(centerFee(row)),
    paymentRule: row.billing?.payment_rule ?? '', assignmentNote: row.billing?.assignment_note ?? '',
    includeFifthWeek: 'all', restByMonth: {},
  } : {
    instructor: '', center: '', course: '', location: '',
    date: koreaDate(), time: '10:30', frequency: 'weekly', before: '10', after: '30',
    instructorFee: '', restByMonth: {}, ...centerDefaults(),
  };
}

const integerIn = (value, min, max) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;

export function validateDraft(draft) {
  const errors = {};
  if (!uuid.test(draft.instructor)) errors.instructor = '담당 강사를 선택해 주세요.';
  if (!draft.center.trim() || draft.center.trim().length > 100) errors.center = '기관명을 1~100자로 입력해 주세요.';
  if (!draft.course.trim() || draft.course.trim().length > 100) errors.course = '과목명을 1~100자로 입력해 주세요.';
  if (draft.location.trim().length > 300) errors.location = '300자 이내로 입력해 주세요.';
  if (!isDateKey(draft.date)) errors.date = '수업 날짜를 확인해 주세요.';
  if (draft.editScope === 'future' && isDateKey(draft.date)) {
    const { priorDay, endDate } = draft.future;
    if ((priorDay && draft.date <= priorDay) || draft.date > endDate) {
      errors.date = '직전 회차 다음 날부터 계약 종료일까지 변경 시작일을 선택해 주세요.';
    }
    const period = weeklyPeriod(draft.date, draft.future.endDate, draft.future.includeFifthWeek,
      draft.restByMonth, draft.future.priorByMonth);
    if (period?.count === 0) errors.date = '변경 기간에 수업 날짜를 한 번 이상 남겨 주세요.';
  }
  if (!clockTime.test(draft.time)) errors.time = '시작 시간을 확인해 주세요.';
  if (draft.frequency === 'weekly' && !errors.date) {
    const period = weeklyPeriod(draft.date, draft.endDate, draft.includeFifthWeek === 'all', draft.restByMonth);
    if (!period) errors.endDate = '계약 종료일은 배정 시작일과 같거나 이후여야 해요.';
  }
  if (!integerIn(draft.before, 0, 120)) errors.before = '0~120분 사이의 정수를 입력해 주세요.';
  if (!integerIn(draft.after, 0, 180)) errors.after = '0~180분 사이의 정수를 입력해 주세요.';
  if (!errors.before && !errors.after && !errors.time) {
    const [hours, minutes] = draft.time.split(':').map(Number);
    const starts = hours * 60 + minutes;
    if (Number(draft.before) + Number(draft.after) === 0 || starts - Number(draft.before) < 0 ||
        starts + Number(draft.after) >= 1440) {
      errors.after = '등록 가능 시간은 수업일 안에서 1분 이상 지정해 주세요.';
    }
  }
  if (draft.assignmentNote.trim().length > maxContractNoteLength) {
    errors.assignmentNote = '특이사항을 1,000자 이내로 입력해 주세요.';
  }
  if (!integerIn(draft.centerFee, 0, 100_000_000)) errors.centerFee = '기관 청구액을 원 단위 정수로 입력해 주세요.';
  if (!integerIn(draft.instructorFee, 0, 100_000_000)) errors.instructorFee = '강사료를 원 단위 정수로 입력해 주세요.';
  return errors;
}

export async function getFutureAssignment(id, signal) {
  if (!uuid.test(id)) return null;
  return checked(await supabase.rpc('work_future_assignment_info', { p_id: id }).abortSignal(signal));
}

export async function saveSessions(draft, id = null) {
  const assignment = {
    p_instructor: draft.instructor, p_center: draft.center.trim(), p_course: draft.course.trim(),
    p_location: draft.location.trim(), p_before: Number(draft.before), p_after: Number(draft.after),
    p_instructor_fee: Number(draft.instructorFee), p_center_fee: Number(draft.centerFee),
    p_payment_rule: draft.paymentRule || null, p_assignment_note: draft.assignmentNote.trim(),
  };
  if (!id && draft.frequency === 'weekly') {
    const period = weeklyPeriod(draft.date, draft.endDate, draft.includeFifthWeek === 'all', draft.restByMonth);
    return checked(await supabase.rpc('work_save_weekly_assignment', {
      ...assignment, p_start_date: draft.date, p_start_time: draft.time, p_end_date: draft.endDate,
      p_include_fifth_week: draft.includeFifthWeek === 'all', p_rest_dates: period.restDates,
    }));
  }

  if (id && draft.editScope === 'future') {
    const { future } = draft;
    const period = weeklyPeriod(draft.date, future.endDate, future.includeFifthWeek, draft.restByMonth, future.priorByMonth);
    return checked(await supabase.rpc('work_save_future_assignment', {
      ...assignment, p_id: id, p_expected_start: draft.originalStart,
      p_start_date: draft.date, p_start_time: draft.time, p_rest_dates: period.restDates,
    }));
  }
  const startsAt = new Date(draft.date + 'T' + draft.time + ':00+09:00').toISOString();
  const stored = checked(await supabase.rpc('work_save_assignment', {
    ...assignment, p_id: id, p_start: startsAt,
  }));
  return { id: stored };
}

export function workError(error, fallback) {
  if (error.code === '23505') return '같은 강사에게 같은 시작 시간의 배정이 이미 있어요.';
  if (error.message === 'WORK_REST_ALREADY_ASSIGNED') {
    const day = isDateKey(error.details) ? formatDate(error.details) + '에 ' : '';
    return day + '이미 수업이 있어요. 일정 상세에서 ‘수업 수정’을 열고 이번 회차만 변경해 주세요.';
  }
  if (error.message === 'WORK_WEEKLY_CONFLICT') {
    const slot = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(error.details ?? '') ? error.details + '에 ' : '';
    return slot + '이 강사의 다른 수업이 있어 정기 일정을 저장하지 못했어요.';
  }
  const messages = {
    WORK_FUTURE_DELETE_CHANGED: '삭제 대상 일정이 바뀌었어요. 최신 일정을 확인한 뒤 다시 선택해 주세요.',
    WORK_FUTURE_UNAVAILABLE: '이 정기 일정이 변경됐거나 시작 시간이 지났어요. 최신 일정을 확인해 주세요.',
    WORK_BAD_FUTURE_START: '직전 회차 이후, 계약 종료일까지의 예정 날짜를 선택해 주세요.',
    WORK_REST_UNAVAILABLE: '휴무일을 바꿀 수 없는 일정이에요. 최신 일정을 확인해 주세요.',
    WORK_REVIEW_NOT_ALLOWED: '수업 시작을 기록한 담당 강사만 후기를 저장할 수 있어요.',
    WORK_BAD_REST_DATES: '수업이 다섯 번 있는 달마다 휴무일을 하나씩 선택해 주세요.',
    WORK_EMPTY_PERIOD: '선택한 기간과 5주차 기준에 해당하는 수업일이 없어요.',
    WORK_BAD_PERIOD: '배정 시작일과 계약 종료일을 확인해 주세요.',
    WORK_PASSWORD_CHANGE_REQUIRED: '비밀번호를 변경한 뒤 수업 시작을 기록해 주세요.',
    WORK_WINDOW_CLOSED: '등록 시간이 지났거나 아직 시작되지 않았어요. 일정을 새로 확인해 주세요.',
    WORK_ALREADY_RECORDED: '이미 시작이 기록된 수업이에요. 등록 내역을 확인해 주세요.',
    WORK_INVALID_CHANGE: '이 수업은 현재 상태에서 변경할 수 없어요.',
  };
  return messages[error.message] ?? fallback;
}
