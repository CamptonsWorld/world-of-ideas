// "Suggest a category": a small inline form instead of a browser prompt and alert.
import React, { useState } from 'react';
import { useAppContext } from '../context/AppContext';
import '../styles/categories.css';

const CategoryRequest = ({ label = '+ Suggest a category' }) => {
    const { requestCategory, user } = useAppContext();
    const [open, setOpen] = useState(false);
    const [name, setName] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);

    const send = async (e) => {
        e.preventDefault();
        const value = name.trim();
        if (!value || busy) return;
        setBusy(true);
        const result = await requestCategory?.(value);
        setBusy(false);
        if (result?.success) {
            setNote(`Thanks. A moderator will look at "${value}".`);
            setName('');
            setOpen(false);
        } else {
            setNote(`That didn't go through: ${result?.reason || 'please try again.'}`);
        }
    };

    if (!user) return null;
    return (
        <>
            {!open ? (
                <button type="button" className="cat-chip is-request" onClick={() => { setOpen(true); setNote(''); }}>{label}</button>
            ) : (
                <form className="cat-request" onSubmit={send}>
                    <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Category name" aria-label="Category name" maxLength={40} />
                    <button type="submit" className="cat-chip is-send" disabled={busy || !name.trim()}>{busy ? 'Sending…' : 'Send'}</button>
                    <button type="button" className="cat-chip is-cancel" onClick={() => setOpen(false)}>Cancel</button>
                </form>
            )}
            {note && <p className="cat-note" role="status" style={{ flexBasis: '100%' }}>{note}</p>}
        </>
    );
};

export default CategoryRequest;
