// A file name that is cut in the MIDDLE when it does not fit.
//
// Simple version: "report-final-v2.md" squeezed into a small box would normally become
// "report-final-…". Then "report-final-v1.md" and "report-final-v2.md" look the same.
// Here the start shrinks and the end stays: "report-fi…-v2.md".
// Mechanics: two spans in a flex row. The head has `overflow: hidden; text-overflow:
// ellipsis` and may shrink, the tail never does. The tail keeps five characters before
// the dot, so the version and the file type are always readable.
export function splitName(name) {
  const dot = name.lastIndexOf('.');
  const at = dot > 0 ? Math.max(0, dot - 5) : Math.max(0, name.length - 6);
  return [name.slice(0, at), name.slice(at)];
}

export default function FileName({ name }) {
  const [head, tail] = splitName(name);
  return (
    <span className="fname" title={name}>
      <span className="fname-head">{head}</span>
      <span className="fname-tail">{tail}</span>
    </span>
  );
}
