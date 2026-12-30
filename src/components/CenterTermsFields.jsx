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
  return <Field {...props} label="5회가 있는 달의 수업 횟수" as="select"
    hint="월 4회인 경우 수업을 배정할 때 쉴 날짜를 고를 수 있어요.">
    <option value="four">5회가 있는 달도 4회 · 휴무일 선택</option>
    <option value="all">5회가 있는 달은 5회 · 매주 수업</option>
  </Field>;
}
