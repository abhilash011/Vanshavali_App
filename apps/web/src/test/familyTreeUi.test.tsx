import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSession } from '../auth/webSession';
import { LanguageProvider } from '../i18n/translations';
import DashboardPage from '../pages/DashboardPage';
import FamilyTreePage from '../pages/FamilyTreePage';
import LandingPage from '../pages/LandingPage';
import MatchMakerPage from '../pages/MatchMakerPage';
import ProfilePage from '../pages/ProfilePage';
import { FamilyMapModal } from '../pages/family-tree/FamilyMapModal';
import { ImportMembersModal, InviteShareActions, MemberFormModal, TrashMembersModal } from '../pages/family-tree/FamilyTreeOverlays';
import { MilestonesCalendarModal } from '../pages/family-tree/MilestonesCalendarModal';
import type { FamilyMember } from '../pages/family-tree/types';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeMember(partial: Partial<FamilyMember> & Pick<FamilyMember, 'id' | 'name'>): FamilyMember {
  return {
    gender: 'male',
    status: 'Living',
    dob: '',
    dod: '',
    fid: null,
    mid: null,
    pids: [],
    occupation: '',
    bloodGroup: '',
    birthplace: '',
    city: '',
    phone: '',
    email: '',
    img: '',
    notes: '',
    ...partial,
  };
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
}

describe('FamilyTreePage collapsible actions drawer (desktop & mobile)', () => {
  const session: WebSession = {
    userId: 10,
    username: 'asha',
    role: 'Admin',
    linkedMemberId: 1,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/family-tree?treeId=1');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/family-trees/1/members')) {
        return jsonResponse([
          {
            id: '1',
            name: 'Asha Rao',
            gender: 'female',
            status: 'Living',
            dob: '1988-02-14',
            dod: '',
            fid: null,
            mid: null,
            pids: [],
            partnerships: [],
            occupation: 'Architect',
            bloodGroup: 'O+',
            birthplace: 'Pune',
            city: 'Mumbai',
            phone: '',
            email: '',
            img: '',
            notes: '',
          },
        ]);
      }
      if (url === '/api/v1/family-trees') {
        return jsonResponse([
          { treeId: 1, treeName: 'Rao Lineage', role: 'Admin', memberCount: 1, defaultRootMemberId: '1' },
        ]);
      }
      if (url.startsWith('/api/v1/notifications')) {
        return jsonResponse({ unreadCount: 0, items: [] });
      }
      return jsonResponse({}, 404);
    });
  });

  it('keeps zoom controls and Tools drawer button outside topbar and independent of drawer state on desktop', async () => {
    setViewportWidth(1280);
    const user = userEvent.setup();

    render(
      <LanguageProvider>
        <FamilyTreePage session={session} unavailable={false} onNavigate={vi.fn()} onRetry={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    const drawer = await waitFor(() => document.getElementById('ft-left-actions-drawer'));
    const zoomRow = await waitFor(() => document.querySelector('.ft-left-zoom-row'));
    const topbarControls = await waitFor(() => document.querySelector('.ft-topbar-controls--minimal'));
    const toggleBtn = screen.getByRole('button', { name: /Tools/i });
    const topbar = document.querySelector('.dashboard-topbar');
    const leftDock = document.querySelector('.ft-left-dock');

    expect(drawer).toHaveClass('is-open');
    expect(drawer).toHaveAttribute('aria-hidden', 'false');
    expect(topbar).toBeInTheDocument();
    expect(topbar).not.toContainElement(toggleBtn);
    expect(topbar).not.toContainElement(topbarControls as HTMLElement);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Family trees' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Match Maker' })).toHaveAttribute('href', '/match-maker');
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /asha account menu/i })).toBeInTheDocument();
    expect(drawer).toContainElement(topbarControls as HTMLElement);
    expect(drawer).toContainElement(screen.getByPlaceholderText(/Search/i));
    expect(drawer).toContainElement(screen.getByRole('button', { name: /Memorials/i }));
    expect(leftDock).toContainElement(toggleBtn);
    expect(leftDock).toContainElement(zoomRow as HTMLElement);
    expect(drawer).not.toContainElement(zoomRow as HTMLElement);
    expect(Boolean(toggleBtn.compareDocumentPosition(zoomRow!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Hide panel' }));
    expect(drawer).toHaveClass('is-closed');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTitle('Zoom In')).toBeVisible();
    expect(screen.getByTitle('Zoom Out')).toBeVisible();

    await user.click(toggleBtn);
    expect(drawer).toHaveClass('is-open');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });

  it('starts collapsed on mobile width while keeping zoom controls visible and opens when tapping Tools', async () => {
    setViewportWidth(390);
    const user = userEvent.setup();

    render(
      <LanguageProvider>
        <FamilyTreePage session={session} unavailable={false} onNavigate={vi.fn()} onRetry={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    const drawer = await waitFor(() => document.getElementById('ft-left-actions-drawer'));
    const zoomRow = await waitFor(() => document.querySelector('.ft-left-zoom-row'));
    expect(drawer).toHaveClass('is-closed');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');
    expect(drawer).not.toContainElement(zoomRow as HTMLElement);
    expect(screen.getByTitle('Zoom In')).toBeVisible();

    await user.click(screen.getByRole('button', { name: /Tools/i }));
    expect(drawer).toHaveClass('is-open');
    expect(drawer).toHaveAttribute('aria-hidden', 'false');
  });

  it('zooms the family tree canvas with two-finger touch pinch and trackpad ctrl+wheel', async () => {
    setViewportWidth(1024);

    render(
      <LanguageProvider>
        <FamilyTreePage session={session} unavailable={false} onNavigate={vi.fn()} onRetry={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    const viewport = await waitFor(() => {
      const el = document.getElementById('viewport');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    const group = await waitFor(() => {
      const el = document.querySelector('#treeSvg g');
      expect(el).not.toBeNull();
      return el as SVGGElement;
    });

    const parseScale = () => {
      const m = (group.getAttribute('transform') ?? '').match(/scale\(([^)]+)\)/);
      return m ? Number.parseFloat(m[1]) : 1;
    };

    const initialScale = parseScale();
    fireEvent.touchStart(viewport, {
      touches: [
        { clientX: 200, clientY: 200 },
        { clientX: 300, clientY: 200 },
      ],
    });
    fireEvent.touchMove(viewport, {
      touches: [
        { clientX: 150, clientY: 200 },
        { clientX: 350, clientY: 200 },
      ],
    });
    fireEvent.touchEnd(viewport, { touches: [] });

    const zoomedInScale = parseScale();
    expect(zoomedInScale).toBeGreaterThan(initialScale);

    fireEvent.wheel(viewport, { deltaY: 40, ctrlKey: true, clientX: 250, clientY: 250 });
    expect(parseScale()).toBeLessThan(zoomedInScale);
  });
});

describe('MemberFormModal validations & partnership metadata', () => {
  const existingSpouse = makeMember({ id: '2', name: 'Dev Rao', gender: 'male' });

  it('validates surname, email, GPS bounds, and submits partnership metadata when valid', async () => {
    const onSave = vi.fn();
    const user = userEvent.setup();

    render(
      <MemberFormModal
        open
        editingMember={null}
        editingInvitation={null}
        editingLocation={null}
        editingPlaces={[]}
        members={[existingSpouse]}
        saving={false}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    const firstNameInput = screen.getByLabelText(/First Name/i);
    await user.type(firstNameInput, 'Kavya');

    // Missing last name on new member
    const form = firstNameInput.closest('form')!;
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/Please enter the last name/i);
    expect(onSave).not.toHaveBeenCalled();

    // Valid name + invalid email
    const lastNameInput = document.getElementById('ft-f-last') as HTMLInputElement;
    const emailInput = document.getElementById('ft-f-email') as HTMLInputElement;
    await user.type(lastNameInput, 'Rao');
    await user.type(emailInput, 'not-an-email');
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address for the invitation.');
    expect(onSave).not.toHaveBeenCalled();

    // Valid email + invalid GPS latitude
    await user.clear(emailInput);
    await user.type(emailInput, 'kavya@example.com');
    const latInput = screen.getAllByPlaceholderText('18.520430')[0];
    const lngInput = screen.getAllByPlaceholderText('73.856744')[0];
    await user.type(latInput, '95');
    await user.type(lngInput, '79.08');
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(/latitude.*-90.*90/i);
    expect(onSave).not.toHaveBeenCalled();

    // Fix latitude & choose spouse + Divorced partnership type
    await user.clear(latInput);
    await user.type(latInput, '21.1458');
    const spouseSelect = screen.getByLabelText(/Spouse \/ Partner/i);
    await user.selectOptions(spouseSelect, '2');
    const relTypeSelect = screen.getByLabelText(/Relationship Status/i);
    await user.selectOptions(relTypeSelect, 'Divorced');
    fireEvent.submit(form);

    expect(onSave).toHaveBeenCalledTimes(1);
    const [savedPayload, , extras] = onSave.mock.calls[0];
    expect(savedPayload.name).toBe('Kavya Rao');
    expect(savedPayload.partnerships).toEqual([
      expect.objectContaining({
        partnerId: '2',
        relationshipType: 'Divorced',
      }),
    ]);
    expect(extras.places).toEqual([
      expect.objectContaining({
        latitude: 21.1458,
        longitude: 79.08,
      }),
    ]);
  });
});

describe('ImportMembersModal, TrashMembersModal, FamilyMapModal, MilestonesCalendarModal', () => {
  it('validates invalid import text and imports both GEDCOM and JSON cleanly', async () => {
    const onImport = vi.fn();
    const user = userEvent.setup();

    render(<ImportMembersModal open importing={false} onClose={vi.fn()} onImport={onImport} />);

    const textarea = screen.getByLabelText(/Or paste JSON array or GEDCOM text/i);
    await user.type(textarea, 'not json or gedcom');
    await user.click(screen.getByRole('button', { name: 'Import into Database' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid format/i);
    expect(onImport).not.toHaveBeenCalled();

    await user.clear(textarea);
    fireEvent.change(textarea, {
      target: { value: '[{"id":"1","name":"Asha Rao","gender":"female","status":"Living"}]' },
    });
    await user.click(screen.getByRole('button', { name: 'Import into Database' }));
    expect(onImport).toHaveBeenCalledWith([
      expect.objectContaining({ id: '1', name: 'Asha Rao', gender: 'female' }),
    ]);

    onImport.mockClear();
    fireEvent.change(textarea, {
      target: {
        value: '0 HEAD\n0 @I1@ INDI\n1 NAME Mohan /Sharma/\n1 SEX M\n0 TRLR',
      },
    });
    await user.click(screen.getByRole('button', { name: 'Import into Database' }));
    expect(onImport).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Mohan Sharma', gender: 'male' }),
    ]);
  });

  it('renders TrashMembersModal empty and populated states and invokes restore/permanent delete callbacks', async () => {
    const onRestore = vi.fn();
    const onPermanentDelete = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <TrashMembersModal
        open
        deletedMembers={[]}
        onClose={vi.fn()}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
      />,
    );
    expect(screen.getByText('No deleted members available to restore in this tree.')).toBeInTheDocument();

    const deletedMember = {
      id: '42',
      name: 'Harish Verma',
      gender: 'male' as const,
      status: 'Deceased' as const,
      dob: '1940-01-01',
      dod: '2018-04-04',
      fid: null,
      mid: null,
      pids: [],
      occupation: 'Teacher',
      bloodGroup: '',
      birthplace: '',
      city: 'Nagpur',
      phone: '',
      email: '',
      img: '',
      notes: '',
      deletedAtUtc: '2026-12-01T00:00:00Z',
    };

    rerender(
      <TrashMembersModal
        open
        deletedMembers={[deletedMember]}
        canPermanentDelete
        onClose={vi.fn()}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
      />,
    );

    expect(screen.getByText('Late Harish Verma')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore' }));
    expect(onRestore).toHaveBeenCalledWith('42');

    await user.click(screen.getByRole('button', { name: 'Delete Forever' }));
    expect(onPermanentDelete).toHaveBeenCalledWith(deletedMember);
  });

  it('renders FamilyMapModal empty state and coordinate pins directory', async () => {
    const onSelectMember = vi.fn();
    const m1 = makeMember({ id: '1', name: 'Sonia Verma', gender: 'female', city: 'Pune' });
    const user = userEvent.setup();

    const { rerender } = render(
      <FamilyMapModal
        open
        members={[m1]}
        placesByMemberId={{}}
        locationsByMemberId={{}}
        onClose={vi.fn()}
        onSelectMember={onSelectMember}
      />,
    );
    expect(screen.getByText('No member locations saved yet')).toBeInTheDocument();

    rerender(
      <FamilyMapModal
        open
        members={[m1]}
        placesByMemberId={{
          '1': [{ placeId: 10, placeLabel: 'Current Home', latitude: 18.5204, longitude: 73.8567, notes: 'Kothrud' }],
        }}
        locationsByMemberId={{}}
        onClose={vi.fn()}
        onSelectMember={onSelectMember}
      />,
    );

    expect(screen.getByText(/1\s+saved\s+location/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sonia Verma/i }));
    await user.click(screen.getByRole('button', { name: 'View in Tree' }));
    expect(onSelectMember).toHaveBeenCalledWith('1');
  });

  it('filters MilestonesCalendarModal across birthdays, memorials, and anniversaries', async () => {
    const m1 = makeMember({ id: '1', name: 'Neha Rao', gender: 'female', dob: '1992-08-15', pids: ['2'] });
    const m2 = makeMember({
      id: '2',
      name: 'Rajesh Rao',
      gender: 'male',
      status: 'Deceased',
      dob: '1960-01-20',
      dod: '2022-03-11',
      pids: ['1'],
      partnerships: [{ partnerId: '1', relationshipType: 'Married', startDate: '2015-11-22', endDate: '', isCurrent: true }],
    });

    const user = userEvent.setup();
    render(
      <MilestonesCalendarModal
        open
        members={[m1, m2]}
        onClose={vi.fn()}
        onSelectMember={vi.fn()}
      />,
    );

    expect(screen.getByText("Neha Rao's Birthday")).toBeInTheDocument();
    expect(screen.getByText('Late Rajesh Rao Remembrance')).toBeInTheDocument();
    expect(screen.getByText('Rajesh Rao & Neha Rao')).toBeInTheDocument();

    await act(async () => {
      await user.click(screen.getByRole('button', { name: /Memorials/i }));
    });
    expect(screen.getByText('Late Rajesh Rao Remembrance')).toBeInTheDocument();
    expect(screen.queryByText("Neha Rao's Birthday")).not.toBeInTheDocument();
  });
});

describe('LandingPage footer mobile APK and iOS download links', () => {
  it('displays the Vanshavali Mobile App logo, version pill, Android APK link, and iOS link', async () => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/mobile/version')) {
        return jsonResponse({
          latestVersion: '1.2.0',
          androidDownloadUrl: '/mobile-updates/vanshavali-android.apk',
          iosInstallUrl: '/mobile-updates/vanshavali-ios.html',
        });
      }
      if (url.startsWith('/api/v1/site-stats')) {
        return jsonResponse({ totalUsers: 10, totalTrees: 3, totalMembers: 45 });
      }
      return jsonResponse({}, 404);
    });

    render(<LandingPage onNavigate={vi.fn()} />);

    expect(screen.getByAltText('Vanshavali Mobile App')).toBeInTheDocument();
    const androidLink = screen.getByRole('link', { name: 'Download Vanshavali Android APK' });
    const iosLink = screen.getByRole('link', { name: 'Download Vanshavali iOS App' });

    expect(androidLink).toHaveAttribute('href', '/mobile-updates/vanshavali-android.apk');
    expect(androidLink).toHaveAttribute('download', 'vanshavali-android.apk');
    expect(iosLink).toHaveAttribute('href', '/mobile-updates/vanshavali-ios.html');

    await waitFor(() => {
      expect(screen.getByText('v1.2.0')).toBeInTheDocument();
    });
  });
});

describe('Unified workspace shell across Dashboard, Profile, Match Maker, and Family Tree', () => {
  const adminSession: WebSession = {
    userId: 10,
    username: 'asha',
    role: 'Admin',
    linkedMemberId: 1,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/v1/family-trees') || url === '/api/v1/admin/email-settings/gmail') {
        return jsonResponse(url === '/api/v1/admin/email-settings/gmail' ? { configured: false, senderEmail: null, senderName: null } : []);
      }
      if (url.startsWith('/api/v1/notifications')) {
        return jsonResponse({ unreadCount: 0, items: [] });
      }
      if (url.startsWith('/api/v1/profile')) {
        return jsonResponse(
          url.endsWith('/photo')
            ? {}
            : {
                userId: 10,
                username: 'asha',
                role: 'Admin',
                fullName: 'Asha Rao',
                email: 'asha@example.com',
                phone: '',
                nickname: '',
                gender: 'female',
                birthDate: '',
                occupation: '',
                bloodGroup: '',
                birthplace: '',
                currentCity: '',
                notes: '',
                places: [],
                hasPhoto: false,
              },
          url.endsWith('/photo') ? 404 : 200,
        );
      }
      return jsonResponse({}, 404);
    });
  });

  it('removes #dashboard-email nav link on Dashboard and toggles hamburger menu to show logo image only when hidden', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    const { unmount } = render(
      <LanguageProvider>
        <DashboardPage session={adminSession} unavailable={false} onNavigate={vi.fn()} onRetry={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Setup required/i)).toBeInTheDocument();
    });

    const overviewLink = screen.getByRole('link', { name: 'Overview' });
    expect(overviewLink).toHaveAttribute('href', '/dashboard');
    expect(overviewLink).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Match Maker' })).toHaveAttribute('href', '/match-maker');
    expect(document.querySelector('a[href="#dashboard-email"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /asha account menu/i })).toBeInTheDocument();

    const shell = document.querySelector('.dashboard-shell') as HTMLElement;
    const brandImg = document.querySelector('.dashboard-brand img') as HTMLImageElement;
    expect(brandImg).toHaveAttribute('width', '48');
    expect(brandImg).toHaveAttribute('height', '48');
    expect(screen.getByText('Vanshavali')).toBeInTheDocument();

    const hideMenuBtn = screen.getByRole('button', { name: 'Hide menu' });
    expect(hideMenuBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(hideMenuBtn);

    expect(shell).toHaveClass('is-sidebar-hidden');
    expect(document.querySelector('.dashboard-brand img')).toBeInTheDocument();
    expect(screen.queryByText('Vanshavali')).toBeNull();
    const showMenuBtn = screen.getByRole('button', { name: 'Show menu' });
    expect(showMenuBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(showMenuBtn);
    expect(shell).not.toHaveClass('is-sidebar-hidden');
    expect(screen.getByText('Vanshavali')).toBeInTheDocument();

    unmount();

    render(
      <LanguageProvider>
        <ProfilePage session={adminSession} onNavigate={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Personal & Family Details/i })).toBeInTheDocument();
    });

    const profileLink = screen.getByRole('link', { name: 'Profile' });
    expect(profileLink).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Match Maker' })).toHaveAttribute('href', '/match-maker');
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /asha account menu/i })).toBeInTheDocument();
  });

  it('renders family tree Unmarried, Divorced, and Widowed members in vertical scroll sections and handles save & interest actions', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/match-maker') {
        return jsonResponse({
          currentUserLinkedMemberId: 1,
          counts: { all: 3, unmarried: 1, divorced: 1, widowed: 1, saved: 0, interested: 0, mutual: 0, confirmedIntent: 2 },
          items: [
            {
              memberId: 101,
              treeId: 1,
              treeName: 'Rao Lineage',
              name: 'Ananya Joshi',
              gender: 'female',
              age: 28,
              ageVerified: true,
              dob: '1998-05-12',
              maritalStatus: 'Unmarried',
              intentToMarry: true,
              isSelf: false,
              canManage: true,
              occupation: 'Product designer',
              education: 'M.Des',
              languages: 'Marathi, English',
              lookingFor: 'A long-term relationship',
              aboutMe: 'I’m a product designer who enjoys weekend hikes, books and cooking for friends.',
              city: 'Pune, Maharashtra',
              birthplace: 'Pune',
              bloodGroup: 'O+',
              phone: null,
              email: null,
              isSaved: false,
              isInterested: false,
              isMutualMatch: false,
              photos: [
                { url: '/match-maker/ananya-main.jpg', alt: 'Ananya photo 1' },
                { url: '/match-maker/ananya-thumb-2.jpg', alt: 'Ananya photo 2' },
              ],
            },
            {
              memberId: 102,
              treeId: 1,
              treeName: 'Rao Lineage',
              name: 'Kavya Menon',
              gender: 'female',
              age: 34,
              ageVerified: true,
              dob: '1992-03-14',
              maritalStatus: 'Divorced',
              intentToMarry: true,
              isSelf: false,
              canManage: false,
              occupation: 'Architect',
              education: 'M.Arch',
              languages: 'Malayalam, English',
              lookingFor: 'A thoughtful partner',
              aboutMe: 'Restoring heritage courtyards.',
              city: 'Kochi',
              birthplace: 'Thrissur',
              bloodGroup: '',
              phone: null,
              email: null,
              isSaved: false,
              isInterested: false,
              isMutualMatch: false,
              photos: [],
            },
            {
              memberId: 103,
              treeId: 1,
              treeName: 'Rao Lineage',
              name: 'Sunita Verma',
              gender: 'female',
              age: 37,
              ageVerified: true,
              dob: '1989-11-02',
              maritalStatus: 'Widowed',
              intentToMarry: null,
              isSelf: false,
              canManage: false,
              occupation: 'Professor',
              education: 'Ph.D.',
              languages: 'Hindi, English',
              lookingFor: 'Companionship and shared values',
              aboutMe: 'Literature lover and gardener.',
              city: 'Jaipur',
              birthplace: 'Udaipur',
              bloodGroup: '',
              phone: null,
              email: null,
              isSaved: false,
              isInterested: false,
              isMutualMatch: false,
              photos: [],
            },
          ],
          hiddenItems: [],
        });
      }
      if (url === '/api/v1/match-maker/members/101/save' && init?.method === 'POST') {
        return jsonResponse({ memberId: 101, isSaved: true });
      }
      if (url === '/api/v1/match-maker/members/101/interest' && init?.method === 'POST') {
        return jsonResponse({ memberId: 101, isInterested: true, isMutualMatch: false, phone: null, email: null });
      }
      if (url.startsWith('/api/v1/notifications')) {
        return jsonResponse({ unreadCount: 0, items: [] });
      }
      return jsonResponse({}, 404);
    });

    render(
      <LanguageProvider>
        <MatchMakerPage session={adminSession} onNavigate={vi.fn()} onSignedOut={vi.fn()} />
      </LanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Ananya Joshi, 28/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Family trees' })).toHaveAttribute('href', '/family-tree');
    const mmLink = screen.getByRole('link', { name: 'Match Maker' });
    expect(mmLink).toHaveClass('is-active');
    expect(mmLink).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
    expect(document.querySelector('a[href="#dashboard-email"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /asha account menu/i })).toBeInTheDocument();

    // Sections rendered vertically on All tab
    expect(screen.getByRole('heading', { name: /Unmarried/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Divorced/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Widowed/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Kavya Menon, 34/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Sunita Verma, 37/i })).toBeInTheDocument();

    // Gallery photo switching inside the vertical card
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    // Save & Express interest on Ananya
    const saveBtns = screen.getAllByRole('button', { name: /Save$/i });
    await user.click(saveBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Saved/i, pressed: true })).toBeInTheDocument();
    });

    const interestBtns = screen.getAllByRole('button', { name: /Express interest/i });
    await user.click(interestBtns[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Interest expressed/i })).toHaveAttribute('aria-pressed', 'true');
    });

    // Switch to Divorced section tab
    await user.click(screen.getByRole('tab', { name: /Divorced/i }));
    expect(screen.getByRole('heading', { name: /Kavya Menon, 34/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Ananya Joshi, 28/i })).not.toBeInTheDocument();
  });
});

describe('InviteShareActions member onboarding message', () => {
  it('copies the full onboarding invitation message with ReferNo and registration URL', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    render(<InviteShareActions referNo="VSH-4037-A4LW" memberName="Rohan" />);

    await user.click(screen.getByRole('button', { name: /Copy Invite/i }));

    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain('Hi! I’m inviting you to join our family tree on *Vanshavali*. Here’s how to get started.');
    expect(copied).toContain('*1. Create your account*');
    expect(copied).toContain('use *VSH-4037-A4LW*');
    expect(copied).toContain('/register?referno=VSH-4037-A4LW');
    expect(copied).toContain('*2. Sign in and open our tree*');
    expect(copied).toContain('*3. Add relatives and link them*');
    expect(copied).toContain('Please keep your password private.');

    const waLink = screen.getByRole('link', { name: /Send via WhatsApp/i });
    const href = waLink.getAttribute('href') ?? '';
    expect(href).toContain(encodeURIComponent('*1. Create your account*'));
    expect(href).toContain(encodeURIComponent('*VSH-4037-A4LW*'));
  });
});
