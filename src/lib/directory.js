import { supabase } from './supabase';

export async function getCenters(signal) {
  const { data, error } = await supabase.from('work_centers')
    .select('id,name,location_note,center_fee,include_fifth_week,payment_rule,contract_note').order('name').abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function getInstructorDirectory(signal) {
  const { data, error } = await supabase.from('work_profiles')
    .select('id,display_name,contact_email').eq('role', 'instructor').order('display_name').abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function saveCenter({ name, ...settings }, id) {
  const centers = supabase.from('work_centers');
  const { error } = await (id
    ? centers.update({ name, ...settings }).eq('id', id).select('id').single()
    : centers.insert({ name, ...settings }));
  if (error?.code === '23505') throw new Error('같은 이름의 기관이 이미 등록되어 있어요.');
  if (error) throw new Error('기관을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
}

export async function saveInstructorName({ name }, id) {
  const { error } = await supabase.from('work_profiles').update({ display_name: name })
    .eq('id', id).eq('role', 'instructor').select('id').single();
  if (error) throw new Error('강사 이름을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
}

export async function registerInstructor({ name, email }) {
  const { data, error } = await supabase.functions.invoke('attendance-register-instructor', {
    body: { name, email, initialPassword: 'generated' },
  });
  if (!error && data?.temporaryPassword) return data.temporaryPassword;
  if (!error) throw new Error('등록 결과를 확인하지 못했어요. 강사 목록을 확인해 주세요.');

  const detail = await error.context?.json?.().catch(() => null);
  const messages = {
    SESSION_REQUIRED: '로그인 상태를 확인해 주세요.',
    ADMIN_REQUIRED: '대표 계정만 강사를 등록할 수 있어요.',
    EMAIL_EXISTS: '이미 로그인 계정이 있는 이메일이에요. 등록 목록을 먼저 확인해 주세요.',
    UPDATE_REQUIRED: '앱을 새로고침한 뒤 다시 등록해 주세요.',
    INVALID_REGISTRATION: '강사 이름과 이메일을 다시 확인해 주세요.',
  };
  throw new Error(messages[detail?.code] ?? '강사를 등록하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
}
