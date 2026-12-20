// A drop-in for the comma-separated skills inputs. Same value and onChange (a
// string), plus suggestions from the shared skills list for the part being
// typed. Picking one swaps it in as the list's name ("web dev" -> "Web
// development"). The database rewrites skills to these names on save anyway, so
// this only saves people a round trip and shows them the shared words.
import React, { useId, useMemo, useState } from 'react';
import { searchSkills } from '../data/skills';

const lastPart = (value) => {
    const parts = String(value || '').split(',');
    return parts[parts.length - 1].trim();
};

const replaceLast = (value, name) => {
    const parts = String(value || '').split(',').map((p) => p.trim());
    parts[parts.length - 1] = name;
    const seen = new Set();
    const kept = parts.filter((p) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
    return `${kept.join(', ')}, `;
};

const SkillInput = ({ value, onChange, placeholder, style, className, ariaLabel, name, max = 8 }) => {
    const listId = useId();
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const typed = lastPart(value);
    const count = String(value || '').split(',').map((p) => p.trim()).filter(Boolean).length;
    const options = useMemo(() => (typed.length >= 2 ? searchSkills(typed, 6) : []), [typed]);
    const showing = open && options.length > 0 && (count < max || typed);

    const pick = (skill) => {
        onChange({ target: { value: replaceLast(value, skill.name) } });
        setActive(0);
    };

    const onKeyDown = (e) => {
        if (!showing) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % options.length); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + options.length) % options.length); }
        else if (e.key === 'Enter' || e.key === 'Tab') {
            if (options[active]) { e.preventDefault(); pick(options[active]); }
        } else if (e.key === 'Escape') setOpen(false);
    };

    return (
        <div style={{ position: 'relative', width: '100%' }}>
            <input
                name={name}
                className={className}
                style={style}
                value={value}
                placeholder={placeholder}
                aria-label={ariaLabel}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showing ? 'true' : 'false'}
                aria-controls={listId}
                aria-activedescendant={showing ? `${listId}-${active}` : undefined}
                autoComplete="off"
                onChange={(e) => { onChange(e); setOpen(true); setActive(0); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 120)}
                onKeyDown={onKeyDown}
            />
            {showing && (
                <ul
                    id={listId}
                    role="listbox"
                    style={{
                        position: 'absolute', zIndex: 30, left: 0, right: 0, top: '100%', marginTop: 4, padding: 4,
                        listStyle: 'none', background: 'var(--color-surface, #fff)', color: 'var(--color-text-main, #111)',
                        border: '1px solid rgba(0,0,0,0.12)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    }}
                >
                    {options.map((k, i) => (
                        <li
                            key={k.slug}
                            id={`${listId}-${i}`}
                            role="option"
                            aria-selected={i === active}
                            onMouseDown={(e) => { e.preventDefault(); pick(k); }}
                            onMouseEnter={() => setActive(i)}
                            style={{
                                padding: '6px 10px', borderRadius: 8, cursor: 'pointer', fontSize: '0.9rem',
                                background: i === active ? 'rgba(37, 99, 201, 0.1)' : 'transparent',
                            }}
                        >
                            {k.name}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default SkillInput;
