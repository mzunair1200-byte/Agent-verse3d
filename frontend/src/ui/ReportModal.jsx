// Shows the run's final report. A small built-in Markdown renderer covers what
// the Writer agent produces, so no extra library is needed:
//   headings (#, ##, ###), paragraphs, tables, bullet and numbered lists,
//   --- dividers, > quotes, ``` code blocks, and inline **bold**, *italic*,
//   `code` and [links](url).
// It builds React elements (never raw HTML), so model output can't inject markup.
import { useState } from 'react';
import { useRun } from '../store/useRun.js';
import { useHistory } from '../store/useHistory.js';
import { TimelineList } from './Timeline.jsx';
import Analytics from './Analytics.jsx';
import FileName from './FileName.jsx';
import { hang } from './text.js';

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
    if (para.length) {
      const text = para.join(' ');
      out.push(<p key={k()} className={hang(text)}>{inline(text, `p${k()}`)}</p>);
    }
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
      out.push(<Tag key={key}>{items.map((t, j) => <li key={j} className={hang(t)}>{inline(t, `l${key}-${j}`)}</li>)}</Tag>);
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
      const text = quote.join(' ');
      out.push(<blockquote key={k()} className={hang(text)}>{inline(text, `q${k()}`)}</blockquote>);
      continue;
    }

    if (!line) flush();
    else para.push(line);
  }
  flush();
  return out;
}

// ---------- export ----------
// navigator.clipboard only exists on https and localhost, so a phone on the LAN
// needs the old select-and-copy way.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

// The name a downloaded report gets: the task, lower-cased with dashes, plus .md.
const fileNameFor = (title) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'report'}.md`;

function download(text, title) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: fileNameFor(title) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STATUS = { done: 'Done', error: 'Failed', stopped: 'Stopped', running: 'Running' };

// Two ways in: the report of the run that just finished, or an old run picked
// in "My runs". An old run is shown on top (it was opened from the history panel).
export default function ReportModal() {
  const open = useRun((s) => s.report);
  const liveReport = useRun((s) => s.liveReport);
  const liveTask = useRun((s) => s.task);
  const liveEvents = useRun((s) => s.timeline);
  const liveFailed = useRun((s) => s.failed);
  const startedAt = useRun((s) => s.startedAt);
  const showReport = useRun((s) => s.showReport);
  const viewing = useHistory((s) => s.viewing);
  const closeView = useHistory((s) => s.closeView);

  if (viewing) {
    return (
      <ReportView
        task={viewing.task}
        status={viewing.status}
        date={viewing.created_at}
        report={viewing.report}
        error={viewing.error}
        events={viewing.events}
        openTimeline={!viewing.report}
        onClose={closeView}
      />
    );
  }
  if (!open) return null;
  return (
    <ReportView
      task={liveTask}
      status={liveFailed ? 'error' : 'done'}
      date={startedAt}
      report={liveReport}
      events={liveEvents}
      onClose={() => showReport(false)}
    />
  );
}

function ReportView({ task, status, date, report, error, events, openTimeline, onClose }) {
  const [copied, setCopied] = useState('');
  const body = report || `_This run has no report._\n\n${error ? `> ${error}` : ''}`;
  const copy = async () => {
    setCopied((await copyText(report)) ? 'Copied' : 'Copy failed');
    setTimeout(() => setCopied(''), 2000);
  };

  return (
    <div className="modal-bg report-bg" onClick={onClose}>
      <div className="card modal report" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Report">
        <div className="modal-head">
          <div className="report-title">
            <h1>{task || 'Report'}</h1>
            <p>
              <span className={`pill ${status}`}>{STATUS[status] ?? status}</span>
              {date && new Date(date).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          <button className="btn icon no-print" onClick={onClose} aria-label="Close">
            X
          </button>
        </div>
        {report && (
          <div className="report-actions no-print">
            <button className="btn small primary" onClick={copy}>
              {copied || 'Copy'}
            </button>
            <button className="btn small" onClick={() => download(report, task || 'report')}>
              Download .md
            </button>
            <button className="btn small" onClick={() => window.print()}>
              Print / PDF
            </button>
            <FileName name={fileNameFor(task || 'report')} />
          </div>
        )}
        {events?.length > 0 && (
          <div className="report-extra no-print">
            <Analytics events={events} />
            <details className="run-timeline" open={openTimeline}>
              <summary>Timeline ({events.length} steps)</summary>
              <TimelineList events={events} />
            </details>
          </div>
        )}
        <div className="md">{renderMarkdown(body)}</div>
      </div>
    </div>
  );
}
