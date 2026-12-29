import { useEffect, useRef } from 'react';
import { formatDate } from '../lib/work';

export default function ScheduleDateTabs({ dates, selected, onSelect }) {
  const list = useRef(null);
  const selectedIndex = dates.findIndex(([date]) => date === selected);

  useEffect(() => {
    const strip = list.current;
    const tab = strip?.children.item(selectedIndex);
    if (!tab) return;
    const left = tab.offsetLeft;
    const right = left + tab.offsetWidth;
    const padding = 6;
    if (left < strip.scrollLeft) strip.scrollLeft = left - padding;
    else if (right > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = right - strip.clientWidth + padding;
    }
  }, [selected, selectedIndex]);

  function handleKey(event, index) {
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % dates.length; break;
      case 'ArrowLeft': next = (index - 1 + dates.length) % dates.length; break;
      case 'Home': next = 0; break;
      case 'End': next = dates.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const [nextDate] = dates[next];
    onSelect(nextDate);
    list.current?.children.item(next)?.focus({ preventScroll: true });
  }

  return <div className="schedule-date-tabs" role="tablist" aria-label="수업이 있는 날짜" ref={list}>
    {dates.map(([date, rows], index) => <button type="button" key={date} role="tab"
      id={'schedule-tab-' + date} aria-selected={selected === date} aria-controls="schedule-tab-panel"
      tabIndex={selected === date ? 0 : -1} onKeyDown={(event) => handleKey(event, index)}
      onClick={() => onSelect(date)}>
      <span>{formatDate(date)}</span><small>{rows.length}건</small>
    </button>)}
  </div>;
}
