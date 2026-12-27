import { FT_MUTE, FT_BODY } from './palette';

export default function Label({ children }) {
  return (
    <div style={{ fontFamily: FT_BODY, fontSize: 'var(--fs-label)', color: FT_MUTE, marginBottom: 8 }}>
      {children}
    </div>
  );
}
