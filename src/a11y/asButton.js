// Lets a clickable span or div work like a real button for keyboard and
// screen reader users: it can be reached with Tab, is read out with a name,
// and Enter or Space does the same as a click.
//   <span onClick={up} {...asButton(up, 'Upvote', isUpvoted)}>
export const asButton = (onActivate, label, pressed) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    ...(pressed === undefined ? {} : { 'aria-pressed': !!pressed }),
    onKeyDown: (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onActivate(e);
    },
});
