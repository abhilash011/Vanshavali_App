import { useState } from 'react';
import './member-card.css';

export type MemberCardProps = {
  id: number | string;
  idPrefix?: string;
  displayName: string;
  subtitle?: string | null;
  location?: string | null;
  status?: string | null;
  role?: string | null;
  photoUrl?: string | null;
};

function getInitials(name: string) {
  return name.trim().split(/\s+/u).slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? '')
    .join('') || '?';
}

export function MemberCard({
  id, idPrefix = 'VAN-', displayName, subtitle, location, status, role, photoUrl,
}: MemberCardProps) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const idValue = String(id);
  const displayId = idValue.startsWith(idPrefix) ? idValue : `${idPrefix}${idValue}`;
  const details = [subtitle, location].filter(Boolean).join(' · ');

  return (
    <article className="member-card">
      <div className="member-card-avatar" aria-hidden="true">
        {photoUrl && failedPhoto !== photoUrl ? (
          <img src={photoUrl} alt="" width="64" height="64" decoding="async" onError={() => setFailedPhoto(photoUrl)} />
        ) : (
          <span>{getInitials(displayName)}</span>
        )}
      </div>
      <div className="member-card-text">
        <span className="member-card-id" aria-label={`Member ID ${displayId}`}>{displayId}</span>
        <strong className="member-card-name">{displayName}</strong>
        {details && <span className="member-card-detail">{details}</span>}
      </div>
      {(status || role) && (
        <div className="member-card-tags">
          {role && <span className="member-card-tag" data-kind={role === 'Admin' ? 'admin' : 'role'}>{role === 'Viewer' ? 'Member' : role}</span>}
          {status && <span className="member-card-tag" data-kind="status">{status}</span>}
        </div>
      )}
    </article>
  );
}
