import { useCallback, useState } from 'react';
import { useResource } from '../hooks/useResource';
import { formatDate, formatTime, workError } from '../lib/work';
import { getRestOption, getReview, photoSource, prepareReviewPhoto, reviewNoteLimit,
  saveReview, swapRest } from '../lib/instructorTools';
import { ResourcePanel } from './Workspace';
import Button from './Button';
import Field from './Field';
import Flash from './Flash';

export function RestDayChange({ row, onDone }) {
  const request = useCallback((signal) => getRestOption(row.id, signal), [row.id, row.starts_at]);
  const candidate = useResource(request);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function changeRest() {
    if (busy) return;
    setBusy(true);
    setError('');
    try { onDone(await swapRest(row.id, candidate.data)); }
    catch (problem) {
      setError(workError(problem, '휴무일을 바꾸지 못했어요. 일정을 새로 확인해 주세요.'));
      setReview(false);
      candidate.reload();
    }
    finally { setBusy(false); }
  }

  return <>
    <Flash message={error} error />
    {candidate.status === 'error' && <Button variant="quiet" onClick={candidate.reload}>휴무일 변경 가능 여부 다시 확인</Button>}
    {candidate.data && <section className="panel session-extra">
      <h2>월 4회 수업 · 휴무일</h2>
      <p>현재 휴무일은 <strong>{formatDate(candidate.data)}</strong>이에요.</p>
      {review ? <>
        <p><strong>{formatDate(row.starts_at)}</strong>을 휴무일로 바꾸고 이 수업을 <strong>
          {formatDate(candidate.data)} {formatTime(candidate.data)}</strong>에 진행합니다.</p>
        <div className="actions">
          <Button disabled={busy} onClick={changeRest}>{busy ? '변경 중…' : '휴무일 변경 저장'}</Button>
          <Button disabled={busy} onClick={() => setReview(false)} variant="secondary">닫기</Button>
        </div>
      </> : <Button variant="secondary" onClick={() => setReview(true)}>이 날짜를 휴무일로 변경</Button>}
    </section>}
  </>;
}

function ReviewPhoto({ photo }) {
  return <img className="session-review-photo" src={photoSource(photo)} alt="수업 후기에 첨부한 사진" />;
}

function ReviewEditor({ id, initial }) {
  const [saved, setSaved] = useState(initial);
  const [note, setNote] = useState(initial?.note ?? '');
  const [changedPhoto, setChangedPhoto] = useState(undefined);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [status, setStatus] = useState(null);
  const photo = changedPhoto === undefined ? saved?.photo_jpeg : changedPhoto;

  async function attach(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setPhotoError('');
    setStatus(null);
    setProcessing(true);
    try { setChangedPhoto(await prepareReviewPhoto(file)); }
    catch (error) { setPhotoError(error.message); }
    finally { setProcessing(false); }
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || processing) return;
    setSaving(true);
    setStatus(null);
    try {
      const review = await saveReview(id, note, changedPhoto);
      setSaved(review);
      setNote(review.note);
      setChangedPhoto(undefined);
      setStatus({ message: '수업 후기를 저장했어요.' });
    } catch (error) {
      setStatus({ error: true, message: workError(error, '후기를 저장하지 못했어요. 연결을 확인해 주세요.') });
    } finally {
      setSaving(false);
    }
  }

  return <form onSubmit={submit} aria-busy={saving || processing}>
    <fieldset disabled={saving || processing}>
      <Field name="session-review-note" as="textarea" rows={4} label="후기 메모"
        value={note} maxLength={reviewNoteLimit} placeholder="예: 오늘은 공 던지기 활동의 참여도가 높았어요."
        onChange={(event) => { setNote(event.target.value); setStatus(null); }} />
      {photo && <ReviewPhoto photo={photo} />}
      <Field name="session-review-photo" type="file" accept="image/*" label="수업 사진 1장 (선택)"
        hint={processing ? '사진을 준비하는 중…' : '사진 없이도 후기를 저장할 수 있어요.'}
        error={photoError} onChange={attach} />
      <div className="actions">
        {photo && <Button variant="secondary" onClick={() => {
          setChangedPhoto(null); setStatus(null); setPhotoError('');
        }}>사진 빼기</Button>}
        <Button type="submit" disabled={!saved && !note.trim() && !photo}>
          {saving ? '저장 중…' : '후기 저장'}
        </Button>
      </div>
    </fieldset>
    <Flash message={status?.message} error={status?.error} />
  </form>;
}

export function SessionReview({ id, editable }) {
  const request = useCallback((signal) => getReview(id, signal), [id]);
  const result = useResource(request);
  return <section className="panel session-extra" aria-labelledby="session-review">
    <h2 id="session-review">수업 후기</h2>
    {editable && <p className="subtext">후기는 작성 마감이 없어요. 저녁이나 다음 날에도 이 수업을 열어 작성할 수 있어요.</p>}
    <ResourcePanel result={result} item="후기">
      {(review) => editable ? <ReviewEditor id={id} initial={review} /> : <>
        {review?.note && <p className="assignment-note">{review.note}</p>}
        {review?.photo_jpeg && <ReviewPhoto photo={review.photo_jpeg} />}
        {!review?.note && !review?.photo_jpeg && <p className="subtext">등록된 후기가 없어요.</p>}
      </>}
    </ResourcePanel>
  </section>;
}
