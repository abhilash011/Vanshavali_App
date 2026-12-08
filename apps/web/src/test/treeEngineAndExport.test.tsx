import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider, useLanguage } from '../i18n/translations';
import {
  assignCoordinates,
  buildVisualTree,
  calcAgeYears,
  collectLinks,
  getRelationship,
  isDeceased,
} from '../pages/family-tree/treeEngine';
import { exportTreeAsGedcom, parseGedcomToImportMembers } from '../pages/family-tree/treeExport';
import type { FamilyMember } from '../pages/family-tree/types';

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

function TranslationProbe() {
  const { lang, setLang, t, tRelation } = useLanguage();
  return (
    <div>
      <span data-testid="lang">{lang}</span>
      <span data-testid="profile">{t('profile')}</span>
      <span data-testid="father">{tRelation('Father')}</span>
      <button type="button" onClick={() => setLang('hi')}>
        Switch HI
      </button>
      <button type="button" onClick={() => setLang('mr')}>
        Switch MR
      </button>
    </div>
  );
}

describe('treeEngine & family tree graph calculations', () => {
  it('identifies deceased members and computes age accurately', () => {
    const living = makeMember({ id: '1', name: 'Asha', gender: 'female', status: 'Living', dob: '1990-05-10' });
    const deceasedFlag = makeMember({ id: '2', name: 'Ravi', status: 'Deceased', dob: '1950-01-01', dod: '2020-01-01' });
    const deceasedByDate = makeMember({ id: '3', name: 'Meera', gender: 'female', status: 'Living', dod: '2019-03-04' });

    expect(isDeceased(living)).toBe(false);
    expect(isDeceased(deceasedFlag)).toBe(true);
    expect(isDeceased(deceasedByDate)).toBe(true);
    expect(calcAgeYears('1950-01-01', '2020-01-01')).toBe(70);
    expect(calcAgeYears('1950-06-15', '2020-01-01')).toBe(69);
    expect(calcAgeYears('', '2020-01-01')).toBeNull();
  });

  it('builds hierarchy, coordinates, and spouse/parent-child links including Divorced partnership metadata', () => {
    const members: FamilyMember[] = [
      makeMember({
        id: '1',
        name: 'Prakash Kulkarni',
        gender: 'male',
        dob: '1965-03-10',
        pids: ['2'],
        partnerships: [
          { partnerId: '2', relationshipType: 'Divorced', startDate: '1986-01-01', endDate: '1988-08-12', isCurrent: false },
        ],
      }),
      makeMember({ id: '2', name: 'Sunita Kulkarni', gender: 'female', dob: '1968-07-22', pids: ['1'] }),
      makeMember({ id: '3', name: 'Rohan Kulkarni', gender: 'male', dob: '1994-11-02', fid: '1', mid: '2' }),
    ];

    const root = buildVisualTree(members, '1');
    expect(root).not.toBeNull();
    expect(root?.spouses.map((s) => s.id)).toEqual(['2']);
    expect(root?.children.map((c) => c.primary.id)).toEqual(['3']);

    const positions = assignCoordinates(root);
    expect(Object.keys(positions).sort()).toEqual(['1', '2', '3']);
    expect(positions['2'].x).toBeGreaterThan(positions['1'].x);
    expect(positions['3'].y).toBeGreaterThan(positions['1'].y);

    const links = collectLinks(root, positions);
    const divorcedLink = links.find((l) => l.kind === 'spouse' && l.ids.includes('2'));
    expect(divorcedLink).toMatchObject({
      relationshipType: 'Divorced',
      startDate: '1986-01-01',
      endDate: '1988-08-12',
      isCurrent: false,
    });
    const childLink = links.find((l) => l.kind === 'parent-child' && l.ids.includes('3'));
    expect(childLink?.d).toBeTruthy();
  });

  it('computes relationships accurately across generations and reports disconnected members', () => {
    const grandpa = makeMember({ id: '1', name: 'Dada Rao', gender: 'male', pids: ['2'] });
    const grandma = makeMember({ id: '2', name: 'Nani Rao', gender: 'female', pids: ['1'] });
    const father = makeMember({ id: '3', name: 'Suresh Rao', gender: 'male', fid: '1', mid: '2', pids: ['4'] });
    const mother = makeMember({ id: '4', name: 'Anita Rao', gender: 'female', pids: ['3'] });
    const son = makeMember({ id: '5', name: 'Vikram Rao', gender: 'male', fid: '3', mid: '4' });
    const daughter = makeMember({ id: '6', name: 'Priya Rao', gender: 'female', fid: '3', mid: '4' });
    const outsider = makeMember({ id: '99', name: 'Unlinked Guest', gender: 'male' });

    const all = [grandpa, grandma, father, mother, son, daughter, outsider];

    expect(getRelationship(all, '5', '5').label).toBe('Me');
    expect(getRelationship(all, '5', '3').label).toBe('Father');
    expect(getRelationship(all, '5', '4').label).toBe('Mother');
    expect(getRelationship(all, '3', '4').label).toBe('Wife');
    expect(getRelationship(all, '5', '6').label).toBe('Sister');
    expect(getRelationship(all, '5', '1').label).toBe('Paternal Grandfather');
    expect(getRelationship(all, '5', '99').label).toBe('Unconnected');
  });
});

describe('treeExport GEDCOM export and round-trip import', () => {
  it('parses GEDCOM individuals, families, memorial fields, and parent/spouse links', () => {
    const ged = [
      '0 HEAD',
      '1 GEDC',
      '2 VERS 5.5.1',
      '0 @I1@ INDI',
      '1 NAME Prakash /Kulkarni/',
      '1 SEX M',
      '1 BIRT',
      '2 DATE 10 MAR 1955',
      '2 PLAC Pune',
      '1 DEAT',
      '2 DATE 05 JAN 2021',
      '2 PLAC Mumbai',
      '2 CAUS Natural causes',
      '1 OCCU Engineer',
      '1 NOTE Patriarch note',
      '0 @I2@ INDI',
      '1 NAME Sunita /Kulkarni/',
      '1 SEX F',
      '0 @I3@ INDI',
      '1 NAME Rohan /Kulkarni/',
      '1 SEX M',
      '0 @F1@ FAM',
      '1 HUSB @I1@',
      '1 WIFE @I2@',
      '1 CHIL @I3@',
      '0 TRLR',
    ].join('\n');

    const imported = parseGedcomToImportMembers(ged);
    expect(imported).toHaveLength(3);

    const p1 = imported.find((m) => m.name === 'Prakash Kulkarni');
    const p2 = imported.find((m) => m.name === 'Sunita Kulkarni');
    const p3 = imported.find((m) => m.name === 'Rohan Kulkarni');

    expect(p1).toMatchObject({
      status: 'Deceased',
      dob: '1955-03-10',
      dod: '2021-01-05',
      birthplace: 'Pune',
      passingPlace: 'Mumbai',
      causeOfDeath: 'Natural causes',
      occupation: 'Engineer',
    });
    expect(p1?.pids).toContain(p2?.id);
    expect(p3).toMatchObject({
      fid: p1?.id,
      mid: p2?.id,
    });
  });

  it('triggers GEDCOM file download without throwing', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-gedcom');
    const members: FamilyMember[] = [
      makeMember({ id: '1', name: 'Asha Rao', gender: 'female', dob: '1988-02-14', pids: ['2'] }),
      makeMember({ id: '2', name: 'Dev Rao', gender: 'male', pids: ['1'] }),
    ];

    exportTreeAsGedcom(members, 'Rao Family');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(urlSpy).toHaveBeenCalledTimes(1);
  });
});

describe('i18n LanguageProvider & translations', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders English defaults and switches to Hindi and Marathi with localStorage persistence', () => {
    render(
      <LanguageProvider>
        <TranslationProbe />
      </LanguageProvider>,
    );

    expect(screen.getByTestId('lang')).toHaveTextContent('en');
    expect(screen.getByTestId('profile')).toHaveTextContent('Profile');
    expect(screen.getByTestId('father')).toHaveTextContent('Father');

    act(() => {
      screen.getByRole('button', { name: 'Switch HI' }).click();
    });
    expect(screen.getByTestId('lang')).toHaveTextContent('hi');
    expect(localStorage.getItem('vanshavali.lang')).toBe('hi');
    expect(screen.getByTestId('father').textContent).not.toBe('Father');

    act(() => {
      screen.getByRole('button', { name: 'Switch MR' }).click();
    });
    expect(screen.getByTestId('lang')).toHaveTextContent('mr');
    expect(localStorage.getItem('vanshavali.lang')).toBe('mr');
  });
});
