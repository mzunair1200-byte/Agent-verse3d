// Shows the run's final report. A small built-in Markdown renderer covers what
// the Writer agent produces, so no extra library is needed:
//   headings (#, ##, ###), paragraphs, tables, bullet and numbered lists,
//   --- dividers, > quotes, ``` code blocks, and inline **bold**, *italic*,
//   `code` and [links](url).
// It builds React elements (never raw HTML), so model output can't inject markup.
import { useRun } from '../store/useRun.js';
import { useHistory } from '../store/useHistory.js';
import { TimelineList } from './Timeline.jsx';

// ---------- inline formatting ----------
// One regex finds the next inline token. Order matters: code first (its
// contents are literal), then bold before italic (** before *).
const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[[^\]]+\]\([^)\s]+\))/;

function inline(text, keyBase = 'i') {
  const out = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = rest.match(INLINE);
    if (!m) { out.push(rest); break; }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const tok = m[0];
    const key = `${keyBase}-${n++}`;
    if (m[1]) out.push(<code key={key}>{tok.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(tok.slice(2, -2), key)}</strong>);
    else if (m[3]) out.push(<em key={key}>{inline(tok.slice(1, -1), key)}</em>);
    else {
      const [, label, url] = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      // only allow normal web links (no javascript: URLs)
      out.push(/^https?:\/\//i.test(url)
        ? <a key={key} href={url} target="_blank" rel="noreferrer">{inline(label, key)}</a>
        : label);
    }
    rest = rest.slice(m.index + tok.length);
  }
  return out;
}

// ---------- block structure ----------
const BULLET = /^[-*+]\s+(.*)$/;
const NUMBER = /^\d+[.)]\s+(.*)$/;
const RULE = /^(-{3,}|\*{3,}|_{3,})$/;

function renderMarkdown(md) {
  const out = [];
  const lines = (md || '').split('\n');
  let para = [];
  const k = () => out.length;
  const flush = () => {
    if (para.length) out.push(<p key={k()}>{inline(para.join(' '), `p${k()}`)}</p>);
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // fenced code block: copy lines as-is until the closing ```
    if (line.startsWith('```')) {
      flush();
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      out.push(<pre key={k()}><code>{code.join('\n')}</code></pre>);
      continue;
    }

    // table: consecutive lines starting with |
    if (line.startsWith('|')) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const raw = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '');
        const cells = raw.split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells); // skip |---|
        i += 1;
      }
      i -= 1;
      const [head = [], ...body] = rows;
      const key = k();
      out.push(
        <div className="table-wrap" key={key}>
          <table>
            <thead><tr>{head.map((c, j) => <th key={j}>{inline(c, `t${key}h${j}`)}</th>)}</tr></thead>
            <tbody>
              {body.map((r, j) => (
                <tr key={j}>{r.map((c, m) => <td key={m}>{inline(c, `t${key}r${j}c${m}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // lists: consecutive bullet (or numbered) lines; indented lines continue the item
    const listMatch = line.match(BULLET) || line.match(NUMBER);
    if (listMatch && !RULE.test(line)) {
      flush();
      const ordered = !line.match(BULLET);
      const pattern = ordered ? NUMBER : BULLET;
      const items = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(pattern);
        if (m && !RULE.test(cur)) items.push(m[1]);
        else if (cur && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1] += ` ${cur}`;
        else break;
        i += 1;
      }
      i -= 1;
      const key = k();
      const Tag = ordered ? 'ol' : 'ul';
      out.push(<Tag key={key}>{items.map((t, j) => <li key={j}>{inline(t, `l${key}-${j}`)}</li>)}</Tag>);
      continue;
    }

    if (RULE.test(line)) { flush(); out.push(<hr key={k()} />); continue; }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      // # -> h2, ## -> h3, ### and deeper -> h4 (the modal title is the h1 level)
      const Tag = ['h2', 'h3', 'h4'][Math.min(heading[1].length, 3) - 1];
      out.push(<Tag key={k()}>{inline(heading[2], `h${k()}`)}</Tag>);
      continue;
    }

    if (line.startsWith('>')) {
      flush();
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      i -= 1;
      out.push(<blockquote key={k()}>{inline(quote.join(' '), `q${k()}`)}</blockquote>);
      continue;
    }

    if (!line) flush();
    else para.push(line);
  }
  flush();
  return out;
}

// Two ways in: the report of the run that just finished, or an old run picked
// in "My runs". An old run is shown on top (it was opened from the history panel).
export default function ReportModal() {
  const open = useRun((s) => s.report);
  const liveReport = useRun((s) => s.liveReport);
  const showReport = useRun((s) => s.showReport);
  const viewing = useHistory((s) => s.viewing);
  const closeView = useHistory((s) => s.closeView);

  if (viewing) {
    const body = viewing.report || `_This run has no report._\n\n${viewing.error ? `> ${viewing.error}` : ''}`;
    return (
      <ReportView task={viewing.task} markdown={body} events={viewing.events} openTimeline={!viewing.report} onClose={closeView} />
    );
  }
  if (!open) return null;
  return <ReportView markdown={liveReport} onClose={() => showReport(false)} />;
}

function ReportView({ task, markdown, events, openTimeline, onClose }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="file" title={task}>{task ? `report.md · ${task}` : 'report.md'}</span>
          <button className="btn icon" onClick={onClose} aria-label="Close">
            X
          </button>
        </div>
        {events?.length > 0 && (
          <details className="run-timeline" open={openTimeline}>
            <summary>Timeline ({events.length} steps)</summary>
            <TimelineList events={events} />
          </details>
        )}
        <div className="md">{renderMarkdown(markdown)}</div>
      </div>
    </div>
  );
}
