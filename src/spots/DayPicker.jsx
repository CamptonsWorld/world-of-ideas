// The next few weekend days as buttons. `value` is the end of the picked day.
import React, { useMemo } from 'react';
import { useI18n } from '../i18n/index.jsx';
import { meetDays } from './kinds';

export default function DayPicker({ label, value, onChange }) {
    const { lang } = useI18n();
    const days = useMemo(() => meetDays(), []);
    return (
        <div className="sp-field" role="group" aria-label={label}>
            <span className="sp-label">{label}</span>
            <div className="jf-help">
                {days.map((d) => (
                    <button key={d.getTime()} type="button" aria-pressed={value === d.getTime()} onClick={() => onChange(value === d.getTime() ? null : d.getTime())}>
                        {d.toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </button>
                ))}
            </div>
        </div>
    );
}
