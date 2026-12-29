import { supabase } from './supabase';

export async function getCenters(signal) {
  const { data, error } = await supabase.from('work_centers')
    .select('id,name,location_note').order('name').abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function getInstructorDirectory(signal) {
  const { data, error } = await supabase.from('work_profiles')
    .select('id,display_name,contact_email').eq('role', 'instructor').order('display_name').abortSignal(signal);
  if (error) throw error;
  return data;
}

export async function registerCenter({ name, location_note }) {
  const { error } = await supabase.from('work_centers').insert({ name, location_note });
  if (error?.code === '23505') throw new Error('같은 이름의 기관이 이미 등록되어 있어요.');
  if (error) throw new Error('기관을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
}

export async function registerInstructor({ name, email, password }) {
  const { error } = await supabase.functions.invoke('attendance-register-instructor', {
    body: { name, email, password },
  });
  if (!error) return;

  const detail = await error.context?.json?.().catch(() => null);
  const messages = {
    SESSION_REQUIRED: '로그인 상태를 확인해 주세요.',
    ADMIN_REQUIRED: '대표 계정만 강사를 등록할 수 있어요.',
    EMAIL_EXISTS: '이미 로그인 계정이 있는 이메일이에요. 등록 목록을 먼저 확인해 주세요.',
    WEAK_PASSWORD: '비밀번호가 너무 단순해요. 다른 비밀번호를 사용해 주세요.',
    INVALID_REGISTRATION: '강사 이름, 이메일, 비밀번호를 다시 확인해 주세요.',
  };
  throw new Error(messages[detail?.code] ?? '강사를 등록하지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
}
