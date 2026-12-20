// One Markdown reader for the whole site: the Commons (wiki, forum, policy
// drafts, helper replies) and posts/comments render through
// src/components/editor/markdown.jsx, and it stays safe.
// Run: npm run test:markdown
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Inside node_modules so the bundle finds React; never committed.
const cache = path.join(ROOT, 'node_modules', '.cache');
fs.mkdirSync(cache, { recursive: true });
const out = path.join(fs.mkdtempSync(path.join(cache, 'woi-md-')), 'bundle.mjs');
// Bundle both readers (JSX) with React kept external, then render to HTML.
await build({
  stdin: {
    contents: `export { default as Shared, parseBlocks, headingsOf, slugOf, markdownToPlain } from './src/components/editor/markdown.jsx';
               export { default as Commons, headingsOf as commonsHeadings } from './src/commons/Markdown.jsx';`,
    resolveDir: ROOT, loader: 'js',
  },
  bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'], logLevel: 'silent',
  define: { 'import.meta.env': '{"VITE_SUPABASE_URL":"https://example.supabase.co"}' },
});
const md = await import(pathToFileURL(out).href);
const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const html = (C, text, props = {}) => renderToStaticMarkup(React.createElement(C, { text, ...props }));

test('the Commons uses the shared reader', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/commons/Markdown.jsx'), 'utf8');
  assert.match(src, /components\/editor\/markdown/);
  assert.doesNotMatch(src, /const INLINE|parseBlocks = \(/, 'no second parser in the Commons');
});

test('tables, headings with anchors and nested lists render', () => {
  const doc = '# Parts\n\n| Part | Qty |\n|---|---|\n| Panel | 2 |\n\n- one\n  - nested\n\n#### Small';
  const out = html(md.Commons, doc);
  assert.match(out, /<h2[^>]*id="parts"/);
  assert.match(out, /<table>.*<th>Part<\/th>.*<td>Panel<\/td>/s);
  assert.match(out, /<li class="is-sub">nested<\/li>/);
  assert.match(out, /<h5[^>]*>Small<\/h5>/);
  assert.match(out, /class="md-body cm-prose"/);
  assert.deepEqual(md.commonsHeadings(doc).map((h) => h.id), ['parts']);
});

test('posts keep h3 headings and no anchors', () => {
  const out = html(md.Shared, '# Title');
  assert.match(out, /<h3 class="md-h">Title<\/h3>/);
});

test('photos from our storage show inline in the forum; other images stay links', () => {
  const ours = '![Panel](https://example.supabase.co/storage/v1/object/public/post-images/a.jpg)';
  const theirs = '![Pixel](https://tracker.example/p.gif)';
  const out = html(md.Commons, `${ours}\n\n${theirs}`);
  assert.match(out, /<img src="https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/post-images\/a\.jpg"/);
  assert.doesNotMatch(out, /<img src="https:\/\/tracker/);
  assert.match(out, /<a href="https:\/\/tracker\.example\/p\.gif"[^>]*rel="noopener noreferrer nofollow ugc"/);
});

test('typed HTML and script links stay harmless', () => {
  const out = html(md.Commons, '<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror=alert(1)>');
  assert.doesNotMatch(out, /<script>|href="javascript|<img src="x"/);
  assert.match(out, /&lt;script&gt;/);
});

test('a table needs its separator line, and text before it stays a paragraph', () => {
  const blocks = md.parseBlocks('Costs below.\n| a | b |\n|---|---|\n| 1 | 2 |');
  assert.deepEqual(blocks.map((b) => b.type), ['p', 'table']);
  assert.deepEqual(md.parseBlocks('a | b\nnot a table').map((b) => b.type), ['p']);
});

test('the Commons forum uses the rich editor with photo uploads', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/commons/ForumScreen.jsx'), 'utf8');
  assert.match(src, /import RichTextEditor from '..\/components\/RichTextEditor'/);
  assert.equal((src.match(/<RichTextEditor/g) || []).length, 2, 'new thread and reply');
  assert.match(src, /onImageUpload=\{imageUpload\}/);
  assert.doesNotMatch(src, /<textarea/);
});
