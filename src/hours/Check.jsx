// Anyone holding a record (a caseworker, school, court or employer) can check
// it by its code: /?page=hours&check=CODE. No account.
import React, { useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { Page, PageHeader, Card, Button } from '../redesign/ui';
import { checkRecord, cleanCode } from './api';
import { LangButton, Say, Field, CodeInput } from './bits';
import Record from './Record';

export default function Check({ first, t, lang, setLang }) {
    const [code, setCode] = useState(first || '');
    const [r, setR] = useState(null);
    const [busy, setBusy] = useState(false);
    const check = async () => {
        if (!cleanCode(code)) return;
        setBusy(true);
        try { setR((await checkRecord(code)) || { ok: false, error: 'broke' }); } catch { setR({ ok: false, error: 'broke' }); } finally { setBusy(false); }
    };
    useEffect(() => { if (first) void check(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return (
        <Page className="hc-page hc-narrow">
            <div className="hc-top hc-noprint"><LangButton lang={lang} setLang={setLang} t={t} /></div>
            <div lang={lang} className="hc-stack">
                <PageHeader icon={FileCheck2} title={t('chk_title')} subtitle={t('chk_sub')} />
                <Card className="hc-noprint">
                    <form className="hc-form" onSubmit={(e) => { e.preventDefault(); void check(); }}>
                        <Field label={t('chk_label')}><CodeInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EF12-3456" /></Field>
                        <Button kind="primary" type="submit" disabled={busy}>{t('chk_go')}</Button>
                    </form>
                    {r && !r.ok && <Say text={t(r.error)} />}
                </Card>
                {r?.ok && (
                    <Card role="status">
                        <Say tone="go" text={t('chk_real')} />
                        {r.reduced && <Say text={t('chk_reduced')} />}
                        {r.group_paused && <Say text={t('chk_paused')} />}
                        <Record record={r} t={t} lang={lang} actions={false} />
                    </Card>
                )}
            </div>
        </Page>
    );
}
