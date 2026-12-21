import React from 'react';
import { askToJoin } from './joinPrompt';

// A "Join to ..." line for visitors that opens the Join sheet (with the same
// words as its reason) instead of grey text that goes nowhere.
//   <JoinLink>Join to vote. It's free.</JoinLink>
//   <JoinLink reason="Join to reply." extra={{ thread: id }}>Join to reply</JoinLink>
export default function JoinLink({ reason, extra, children, className = '', style }) {
    const text = typeof children === 'string' ? children : '';
    return (
        <button type="button" className={`woi-join-link ${className}`.trim()} style={style}
            onClick={() => askToJoin(reason || text, extra)}>
            {children}
        </button>
    );
}
