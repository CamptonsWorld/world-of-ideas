// A small list of skills: type one and press Enter (or a comma) to add it.
import React, { useState } from 'react';
import { X } from 'lucide-react';

export default function SkillList({ value, onChange, placeholder, max = 10 }) {
    const [text, setText] = useState('');
    const commit = (raw) => {
        const s = String(raw || '').trim().slice(0, 40);
        if (s.length >= 2 && !value.some((v) => v.toLowerCase() === s.toLowerCase()) && value.length < max) onChange([...value, s]);
        setText('');
    };
    const typed = (v) => {
        if (v.includes(',')) commit(v.split(',')[0]);
        else setText(v);
    };
    return (
        <div className="pg-skills">
            {value.map((s) => (
                <span key={s} className="pg-skill">{s}
                    <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(value.filter((v) => v !== s))}><X size={12} aria-hidden="true" /></button>
                </span>
            ))}
            {value.length < max && (
                <input className="ds-input" value={text} maxLength={41} placeholder={placeholder} aria-label={placeholder}
                    onChange={(e) => typed(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(text); } }}
                    onBlur={() => { if (text.trim()) commit(text); }} />
            )}
        </div>
    );
}
