import React, { useEffect, useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { getMyVerificationRequests, withdrawVerification } from '../../context/identityApi';
import HandleEditor from './HandleEditor';
import VerificationModal from './VerificationModal';
import ImpersonationReportModal from './ImpersonationReportModal';
import { hintStyle, secondaryButton } from './IdentityModal';

const VERIFIED_LABEL = {
    person: 'Verified person', creator: 'Verified creator', organization: 'Verified organization',
    government: 'Verified government account', staff: 'World of Ideas team'
};

// "@handle", the kind of badge, and a notice when the account is under review.
export const IdentityHeaderLine = ({ profileUser }) => {
    if (!profileUser) return null;
    return (
        <div style={{ marginTop: '0.3rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', color: 'var(--color-text-muted)', fontWeight: 700 }}>
                {profileUser.handle && <span>@{profileUser.handle}</span>}
                {profileUser.isVerified && (
                    <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.5rem', borderRadius: '999px', background: 'rgba(125,95,255,0.12)', color: 'var(--color-secondary, #7d5fff)' }}>
                        {VERIFIED_LABEL[profileUser.verifiedType] || 'Verified'}
                    </span>
                )}
            </div>
            {profileUser.identityStatus === 'under_review' && (
                <div role="status" style={{ padding: '0.5rem 0.75rem', borderRadius: '10px', background: 'rgba(243,156,18,0.15)', color: '#9a6206', fontSize: '0.85rem', fontWeight: 600 }}>
                    This account has been reported for impersonation and is under review. Be careful before trusting it.
                </div>
            )}
        </div>
    );
};

// Sidebar buttons: change handle and get verified on your own profile,
// report impersonation on someone else's.
const IdentityPanel = ({ profileUser, isSelf }) => {
    const { user } = useAppContext();
    const [open, setOpen] = useState(null); // 'handle' | 'verify' | 'report'
    const [request, setRequest] = useState(null);

    useEffect(() => {
        let active = true;
        if (isSelf && user?.id && !user.isVerified) {
            getMyVerificationRequests(user.id).then((rows) => {
                if (active) setRequest(rows.find((r) => r.status === 'pending') || rows[0] || null);
            });
        }
        return () => { active = false; };
    }, [isSelf, user?.id, user?.isVerified, open]);

    if (!profileUser || !user) return null;
    const button = { ...secondaryButton, width: '100%', boxShadow: '0 2px 5px rgba(0,0,0,0.05)' };

    if (!isSelf) {
        return (
            <>
                <button type="button" onClick={() => setOpen('report')} style={{ ...button, color: '#c0392b', fontSize: '0.85rem' }}>
                    Report impersonation
                </button>
                {open === 'report' && <ImpersonationReportModal target={profileUser} onClose={() => setOpen(null)} />}
            </>
        );
    }

    const pending = request?.status === 'pending';
    return (
        <>
            {!profileUser.isVerified && (
                <button type="button" onClick={() => setOpen('handle')} style={button}>
                    Change @handle
                </button>
            )}
            {!profileUser.isVerified && !pending && (
                <button type="button" onClick={() => setOpen('verify')} style={button}>
                    Get verified
                </button>
            )}
            {pending && (
                <div style={{ ...hintStyle, padding: '0.6rem', borderRadius: '12px', border: '1px dashed var(--color-border)' }}>
                    Verification as "{request.claimed_name}" is waiting for review.{' '}
                    <button
                        type="button"
                        onClick={async () => { await withdrawVerification(request.id); setRequest({ ...request, status: 'withdrawn' }); }}
                        style={{ border: 'none', background: 'none', padding: 0, color: 'var(--color-secondary, #7d5fff)', cursor: 'pointer', fontSize: 'inherit', textDecoration: 'underline' }}
                    >
                        Withdraw
                    </button>
                </div>
            )}
            {!pending && request?.status === 'rejected' && request.review_notes && (
                <div style={hintStyle}>Last request: not approved. {request.review_notes}</div>
            )}
            {open === 'handle' && <HandleEditor onClose={() => setOpen(null)} />}
            {open === 'verify' && <VerificationModal onClose={() => setOpen(null)} onSent={(r) => setRequest(r)} />}
        </>
    );
};

export default IdentityPanel;
