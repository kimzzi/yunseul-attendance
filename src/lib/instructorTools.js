import { supabase } from './supabase';

export const reviewNoteLimit = 1500;
const jpegPrefix = 'data:image/jpeg;base64,';

function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function getRestOption(id, signal) {
  return checked(await supabase.rpc('work_rest_option', { p_id: id }).abortSignal(signal));
}

export async function swapRest(id, expected) {
  return checked(await supabase.rpc('work_swap_rest', { p_id: id, p_expected_rest: expected }));
}

export async function getReview(id, signal) {
  return checked(await supabase.from('work_session_reviews').select('note,photo_jpeg')
    .eq('session_id', id).abortSignal(signal).maybeSingle());
}

export async function saveReview(id, note, photo) {
  return checked(await supabase.rpc('work_save_session_review', {
    p_id: id, p_note: note.trim(), p_photo_jpeg: photo ?? null, p_replace_photo: photo !== undefined,
  }).single());
}

export const photoSource = (photo) => jpegPrefix + photo;

export async function prepareReviewPhoto(file) {
  if (file.size > 20_000_000) throw new Error('20MB 이하의 사진을 선택해 주세요.');
  const url = URL.createObjectURL(file);
  const image = new Image();

  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.84, 0.65, 0.45]) {
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.startsWith(jpegPrefix) && jpeg.length - jpegPrefix.length <= 800_000) {
        return jpeg.slice(jpegPrefix.length);
      }
    }
    throw new Error('Image conversion failed');
  } catch {
    throw new Error('이 사진을 첨부하지 못했어요. JPG나 PNG 사진을 다시 선택해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
