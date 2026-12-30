import Field from './Field';

const monthDays = Array.from({ length: 31 }, (_, index) => String(index + 1));

export function PaymentFields({ rule, onChange }) {
  const [offset, day] = (rule || ':last').split(':');
  return <>
    <Field name="paymentMonth" label="지급 기준 월" as="select" value={offset}
      onChange={(event) => onChange(event.target.value ? event.target.value + ':' + day : '')}>
      <option value="">미설정</option>
      <option value="current">당월</option>
      <option value="next">익월</option>
    </Field>
    {offset && <Field name="paymentDay" label="지급일" as="select" value={day}
      onChange={(event) => onChange(offset + ':' + event.target.value)}
      hint="해당 날짜가 없는 달에는 말일로 표시돼요.">
      <option value="last">말일</option>
      {monthDays.map((number) => <option key={number} value={number}>{number}일</option>)}
    </Field>}
  </>;
}

export function MonthlyFrequencyField(props) {
  return <Field {...props} label="5주차 수업" as="select"
    hint="매주 배정 기준이에요. 같은 요일이 한 달에 다섯 번이면 이 설정을 적용해요.">
    <option value="four">5주인 달도 4회 · 다섯 번째 수업 제외</option>
    <option value="all">5주인 달은 5회 · 모든 주에 수업</option>
  </Field>;
}
