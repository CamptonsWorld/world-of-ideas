// The Commons' Markdown: the site's one safe renderer
// (src/components/editor/markdown.jsx) with the Commons look (.cm-prose),
// top-level headings as h2 and anchors for the wiki's table of contents.
// Photos from our own storage show inline; other images stay links.
import React from 'react';
import SharedMarkdown, { headingsOf, slugOf, parseBlocks } from '../components/editor/markdown';

export { headingsOf, slugOf, parseBlocks };

const Markdown = ({ text, className = '', onIdeaLink = null }) => (
    <SharedMarkdown text={text} className={`cm-prose ${className}`.trim()} headingBase={1} headingIds onIdeaLink={onIdeaLink} />
);

export default Markdown;
