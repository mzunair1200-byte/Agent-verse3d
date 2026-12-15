// Shows the run's final report. A tiny Markdown renderer covers what the
// report uses (headings, paragraphs, tables), so no extra library is needed.
import { useRun } from '../store/useRun.js';

function renderMarkdown(md) {
  const out = [];
  const lines = md.split('\n');
  let para = [];
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{para.join(' ')}</p>);
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('|')) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().slice(1, -1).split('|').map((c) => c.trim());
        if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells); // skip |---|
        i += 1;
      }
      i -= 1;
      const [head, ...body] = rows;
      out.push(
        <table key={out.length}>
          <thead><tr>{head.map((c, k) => <th key={k}>{c}</th>)}</tr></thead>
          <tbody>{body.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
        </table>,
      );
    } else if (line.startsWith('## ')) {
      flush();
      out.push(<h3 key={out.length}>{line.slice(3)}</h3>);
    } else if (line.startsWith('# ')) {
      flush();
      out.push(<h2 key={out.length}>{line.slice(2)}</h2>);
    } else if (!line) flush();
    else para.push(line);
  }
  flush();
  return out;
}

export default function ReportModal() {
  const open = useRun((s) => s.report);
  const liveReport = useRun((s) => s.liveReport);
  const showReport = useRun((s) => s.showReport);
  if (!open) return null;
  return (
    <div className="modal-bg" onClick={() => showReport(false)}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="file">📄 report.md</span>
          <button className="btn icon" onClick={() => showReport(false)} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="md">{renderMarkdown(liveReport)}</div>
      </div>
    </div>
  );
}
