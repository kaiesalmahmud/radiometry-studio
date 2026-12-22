/** Horizontal bars with their names and values written out. */
export interface Bar {
  name: string;
  value: number;
  text: string;
  color: string;
}

export function Bars({ items, max }: { items: Bar[]; max: number }) {
  return (
    <ul class="bars">
      {items.map((b) => (
        <li key={b.name}>
          <span>{b.name}</span>
          <b>{b.text}</b>
          <i><i class={b.color} style={{ width: `${Math.max(0, Math.min(100, (b.value / max) * 100))}%` }} /></i>
        </li>
      ))}
    </ul>
  );
}
