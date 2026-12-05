const icons = {
  sprout: <><path d="M12 22v-9M12 14C6 14 3 10 3 5c5 0 9 3 9 9ZM12 16c0-7 4-11 9-12 0 7-3 11-9 12Z" /></>,
  people: <><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2Zm6 0v-2a4 4 0 0 0-3-4m-3-10a4 4 0 0 1 0 8" /><circle cx="9" cy="8" r="4" /></>,
  link: <><path d="m10 13 4-4m-1-4 1.4-1.4a4 4 0 0 1 5.6 5.6l-3.5 3.5a4 4 0 0 1-5.6 0m.1 6.3-1.4 1.4a4 4 0 0 1-5.6-5.6l3.5-3.5a4 4 0 0 1 5.6 0" /></>,
  book: <><path d="M12 5c-3-2-7-2-10-1v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v15" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2" /></>,
  invite: <><circle cx="8" cy="7" r="4" /><path d="M1.5 21v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2m4-15v8m-4-4h8" /></>,
  shield: <><path d="M12 22s9-3.5 9-10V6l-9-4-9 4v6c0 6.5 9 10 9 10Z" /><path d="m8 12 3 3 5-6" /></>,
  next: <path d="m9 5 7 7-7 7" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0" /></>,
  phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0" /><circle cx="17" cy="9" r="2.8" /><path d="M17.5 14a5 5 0 0 1 4 5.5" /></>,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 5.6A10.7 10.7 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a18 18 0 0 1-3.3 4.3M6.6 6.7A17.7 17.7 0 0 0 2 12s3.5 6.5 10 6.5a10 10 0 0 0 4.8-1.2" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
};

export type IconName = keyof typeof icons;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  );
}
