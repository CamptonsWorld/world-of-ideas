import React from 'react';
import { useT } from '../i18n/index.jsx';

/** An idea's votes, or "New" until the first ones come in. Always the true number. */
const VoteCount = ({ votes }) => {
    const t = useT();
    return Number(votes) ? <>{Number(votes).toLocaleString()}</> : <span style={{ fontSize: '0.8em', whiteSpace: 'nowrap' }}>{t('idea.new')}</span>;
};

export default VoteCount;
