// "Your data": sign-in details (email and password), download a copy of
// everything, or delete the account.
// Deleting needs a sign-in within the last 24 hours and typing DELETE. The
// member chooses whether their ideas, posts and comments go too or stay up as
// "Former member" (helpful when others are building on them).
import React, { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { Sheet, Button } from '../redesign/ui';
import { deleteMyAccount, deletionPreview, downloadJson, exportMyData } from './accountApi';
import SignInDetails from './SignInDetails';

const AccountSheet = ({ onClose }) => {
    const [busy, setBusy] = useState('');
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(null);
    const [step, setStep] = useState('start');
    const [keepPosts, setKeepPosts] = useState(false);
    const [typed, setTyped] = useState('');

    useEffect(() => {
        if (step !== 'confirm' || preview) return;
        void deletionPreview().then((res) => (res.success ? setPreview(res.data) : setError(res.reason)));
    }, [step, preview]);

    const download = async () => {
        setBusy('export'); setError(''); setNote('');
        const res = await exportMyData();
        setBusy('');
        if (!res.success) { setError(res.reason); return; }
        downloadJson(res.data, `world-of-ideas-my-data-${new Date().toISOString().slice(0, 10)}.json`);
        setNote('Your file is downloading. It stays on this device; we do not email it.');
    };

    const remove = async () => {
        setBusy('delete'); setError('');
        const res = await deleteMyAccount({ keepPosts });
        setBusy('');
        if (!res.success) { setError(res.reason); return; }
        setStep('done');
    };

    const blocked = (preview?.blockers || []).length > 0;
    const posts = preview?.posts || {};
    const postCount = ['ideas', 'discussions', 'comments', 'guides'].reduce((s, k) => s + (Number(posts[k]) || 0), 0);

    if (step === 'done') {
        return (
            <Sheet title="Account deleted" onClose={() => { onClose(); window.location.assign('/'); }}>
                <p>Your account is deleted and you are signed out. Thank you for the time you gave.</p>
                <Button kind="primary" onClick={() => window.location.assign('/')}>Done</Button>
            </Sheet>
        );
    }

    return (
        <Sheet title="Your data" onClose={onClose}>
            {error && <div role="alert" className="ds-chip is-brand" style={{ marginBottom: 12 }}>{error}</div>}
            <SignInDetails />
            <section style={{ marginBottom: 20 }}>
                <h3 className="ds-h3">Download my data</h3>
                <p className="ds-small">One file with your profile, ideas, comments, votes, clubs, work, points and settings. Messages others sent you and moderators&apos; notes are not included.</p>
                <Button onClick={download} disabled={busy === 'export'}>
                    <Download size={16} aria-hidden="true" /> {busy === 'export' ? 'Preparing…' : 'Download my data'}
                </Button>
                {note && <p className="ds-small" role="status">{note}</p>}
            </section>

            <section>
                <h3 className="ds-h3">Delete my account</h3>
                {step === 'start' ? (
                    <>
                        <p className="ds-small">This cannot be undone. You may want to download your data first.</p>
                        <Button kind="danger" onClick={() => setStep('confirm')}><Trash2 size={16} aria-hidden="true" /> Delete my account…</Button>
                    </>
                ) : !preview ? <p className="ds-small">Checking…</p> : (
                    <>
                        {(preview.blockers || []).map((b) => <p key={b} className="ds-chip is-brand" role="alert">{b}</p>)}
                        {(preview.warnings || []).map((w) => <p key={w} className="ds-small">⚠ {w}</p>)}
                        {!blocked && (
                            <>
                                {postCount > 0 && (
                                    <fieldset style={{ border: 0, padding: 0, margin: '8px 0' }}>
                                        <legend className="ds-small">You have {posts.ideas || 0} ideas, {posts.discussions || 0} discussions, {posts.guides || 0} guides and {posts.comments || 0} comments.</legend>
                                        <label className="ds-small" style={{ display: 'block' }}>
                                            <input type="radio" name="keep" checked={!keepPosts} onChange={() => setKeepPosts(false)} /> Delete them too
                                        </label>
                                        <label className="ds-small" style={{ display: 'block' }}>
                                            <input type="radio" name="keep" checked={keepPosts} onChange={() => setKeepPosts(true)} /> Leave them up without my name (shown as &quot;Former member&quot;)
                                        </label>
                                    </fieldset>
                                )}
                                <label className="ds-small" style={{ display: 'block', margin: '8px 0' }}>
                                    Type DELETE to confirm
                                    <input className="ds-input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" style={{ display: 'block', marginTop: 4 }} />
                                </label>
                                <Button kind="danger" onClick={remove} disabled={typed !== 'DELETE' || busy === 'delete'}>
                                    {busy === 'delete' ? 'Deleting…' : 'Delete my account for good'}
                                </Button>
                            </>
                        )}
                        <Button onClick={() => { setStep('start'); setTyped(''); }} disabled={busy === 'delete'}>Cancel</Button>
                    </>
                )}
            </section>
        </Sheet>
    );
};

export default AccountSheet;
