// A HUD card you can fold away. The choice is remembered (store/useSettings.js).
import { useSettings } from '../store/useSettings.js';

export default function Panel({ name, title, className = '', children }) {
  const folded = useSettings((s) => s.collapsed[name]);
  return (
    <section className={`card panel ${className} ${folded ? 'folded' : ''}`}>
      <button
        className="panel-head"
        onClick={() => useSettings.getState().togglePanel(name)}
        aria-expanded={!folded}
      >
        <span>{title}</span>
        <span aria-hidden="true">{folded ? '▸' : '▾'}</span>
      </button>
      {!folded && <div className="panel-body">{children}</div>}
    </section>
  );
}
