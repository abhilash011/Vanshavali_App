import { createContext, createElement, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export type AppLanguage = 'en' | 'hi' | 'mr';

export const LANGUAGE_OPTIONS: readonly { code: AppLanguage; short: string; label: string }[] = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'hi', short: 'हि', label: 'हिन्दी' },
  { code: 'mr', short: 'म', label: 'मराठी' },
];

const STORAGE_KEY = 'vanshavali.lang';

const MESSAGES = {
  en: {
    overview: 'Overview',
    familyTrees: 'Family trees',
    matchMaker: 'Match Maker',
    profile: 'Profile',
    emailStatus: 'Email status',
    visitWebsite: 'Visit the website',
    dashboard: 'Dashboard',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    notifications: 'Notifications',
    markAllRead: 'Mark all read',
    noNotifications: 'No notifications yet.',
    searchPlaceholder: 'Search members...',
    memorials: 'Memorials',
    fitScreen: 'Fit Screen',
    relationsFrom: 'Relations From',
    addMember: '+ Add Member',
    relationFinder: '🔗 Relation Finder',
    familyMap: '🗺 Family Map',
    milestones: '🎂 Milestones',
    deletedMembers: '🗑 Deleted Members',
    tools: '☰ Tools',
    hideTools: 'Hide panel',
    newTree: '+ New Tree',
    treeSettings: '⚙ Tree Settings',
    importBtn: '⬆ Import JSON / GED',
    exports: 'Exports',
    refresh: '↻ Refresh',
    printPdf: '🖨 Print / Save PDF',
    returnMainTree: '← Return to Main Tree',
    showingLineage: 'Showing Lineage:',
    claimTitle: 'Claim your family tree profile',
    claimDesc: 'Already registered? Enter your invitation ReferNo to link your account to your family tree.',
    deactivateTitle: 'Deactivate account',
    deactivateDesc: 'Sign out on all devices and deactivate your account. An administrator can reactivate it later.',
    attachmentsTitle: 'Photos & Documents',
  },
  hi: {
    overview: 'अवलोकन',
    familyTrees: 'वंशावली वृक्ष',
    matchMaker: 'मैच मेकर',
    profile: 'प्रोफ़ाइल',
    emailStatus: 'ईमेल स्थिति',
    visitWebsite: 'वेबसाइट देखें',
    dashboard: 'डैशबोर्ड',
    signOut: 'साइन आउट',
    signingOut: 'साइन आउट हो रहा है…',
    notifications: 'सूचनाएँ',
    markAllRead: 'सभी पढ़ा हुआ चिह्नित करें',
    noNotifications: 'अभी कोई सूचना नहीं है।',
    searchPlaceholder: 'सदस्य खोजें...',
    memorials: 'स्मृतियाँ',
    fitScreen: 'स्क्रीन में फिट करें',
    relationsFrom: 'संबंध दृष्टिकोण',
    addMember: '+ सदस्य जोड़ें',
    relationFinder: '🔗 संबंध खोजें',
    familyMap: '🗺 परिवार मानचित्र',
    milestones: '🎂 जन्मदिन व स्मृति',
    deletedMembers: '🗑 हटाए गए सदस्य',
    tools: '☰ टूल',
    hideTools: 'पैनल छिपाएँ',
    newTree: '+ नया वृक्ष',
    treeSettings: '⚙ वृक्ष सेटिंग्स',
    importBtn: '⬆ JSON / GED आयात',
    exports: 'निर्यात (Export)',
    refresh: '↻ रीफ़्रेश',
    printPdf: '🖨 प्रिंट / PDF सहेजें',
    returnMainTree: '← मुख्य वंशावली पर लौटें',
    showingLineage: 'वंश क्रम:',
    claimTitle: 'अपना वंशावली प्रोफ़ाइल जोड़ें',
    claimDesc: 'पहले से पंजीकृत हैं? अपने परिवार के वृक्ष से जुड़ने के लिए अपना ReferNo दर्ज करें।',
    deactivateTitle: 'खाता निष्क्रिय करें',
    deactivateDesc: 'सभी डिवाइस से साइन आउट करें और अपना खाता निष्क्रिय करें।',
    attachmentsTitle: 'फ़ोटो और दस्तावेज़',
  },
  mr: {
    overview: 'आढावा',
    familyTrees: 'वंशावळ वृक्ष',
    matchMaker: 'मॅच मेकर',
    profile: 'प्रोफाइल',
    emailStatus: 'ईमेल स्थिती',
    visitWebsite: 'वेबसाइट पहा',
    dashboard: 'डॅशबोर्ड',
    signOut: 'साइन आउट',
    signingOut: 'साइन आउट होत आहे…',
    notifications: 'सूचना',
    markAllRead: 'सर्व वाचलेले करा',
    noNotifications: 'अद्याप कोणतीही सूचना नाही.',
    searchPlaceholder: 'सदस्य शोधा...',
    memorials: 'स्मृती',
    fitScreen: 'स्क्रीनमध्ये बसवा',
    relationsFrom: 'नातेसंबंध केंद्र',
    addMember: '+ सदस्य जोडा',
    relationFinder: '🔗 नाते शोधा',
    familyMap: '🗺 कुटुंब नकाशा',
    milestones: '🎂 वाढदिवस व स्मृती',
    deletedMembers: '🗑 हटवलेले सदस्य',
    tools: '☰ साधने',
    hideTools: 'पॅनेल लपवा',
    newTree: '+ नवीन वृक्ष',
    treeSettings: '⚙ वृक्ष सेटिंग्ज',
    importBtn: '⬆ JSON / GED आयात',
    exports: 'निर्यात (Export)',
    refresh: '↻ रीफ्रेश',
    printPdf: '🖨 प्रिंट / PDF जतन करा',
    returnMainTree: '← मुख्य वंशावळीवर जा',
    showingLineage: 'वंश शाखा:',
    claimTitle: 'तुमचे वंशावळ प्रोफाइल जोडा',
    claimDesc: 'आधीच नोंदणी केली आहे का? कुटुंब वृक्षाशी जोडण्यासाठी तुमचा ReferNo टाका.',
    deactivateTitle: 'खाते बंद करा',
    deactivateDesc: 'सर्व डिव्हाइसवरून साइन आउट करा आणि तुमचे खाते तात्पुरते बंद करा.',
    attachmentsTitle: 'फोटो आणि कागदपत्रे',
  },
} as const;

export type TranslationKey = keyof typeof MESSAGES.en;

const RELATION_MAP: Record<AppLanguage, Record<string, string>> = {
  en: {},
  hi: {
    Self: 'स्वयं',
    Father: 'पिता',
    Mother: 'माता',
    Husband: 'पति',
    Wife: 'पत्नी',
    Spouse: 'जीवनसाथी',
    Partner: 'साथी',
    Son: 'पुत्र',
    Daughter: 'पुत्री',
    Child: 'संतान',
    Brother: 'भाई',
    Sister: 'बहन',
    Sibling: 'भाई/बहन',
    Grandfather: 'दादा / नाना',
    Grandmother: 'दादी / नानी',
    Grandson: 'पोता / नाती',
    Granddaughter: 'पोती / नातिन',
    Uncle: 'चाचा / ताऊ / मामा',
    Aunt: 'चाची / बुआ / मौसी',
    Nephew: 'भतीजा / भांजा',
    Niece: 'भतीजी / भांजी',
    Cousin: 'चचेरा/ममेरा भाई-बहन',
    'Father-in-law': 'ससुर',
    'Mother-in-law': 'सास',
    'Son-in-law': 'दामाद',
    'Daughter-in-law': 'बहू',
    'Brother-in-law': 'जीजा / साला / देवर',
    'Sister-in-law': 'भाभी / ननद / साली',
  },
  mr: {
    Self: 'स्वतः',
    Father: 'वडील',
    Mother: 'आई',
    Husband: 'पती',
    Wife: 'पत्नी',
    Spouse: 'जोडीदार',
    Partner: 'जोडीदार',
    Son: 'मुलगा',
    Daughter: 'मुलगी',
    Child: 'अपत्य',
    Brother: 'भाऊ',
    Sister: 'बहीण',
    Sibling: 'भावंड',
    Grandfather: 'आजोबा',
    Grandmother: 'आजी',
    Grandson: 'नातू',
    Granddaughter: 'नात',
    Uncle: 'काका / मामा',
    Aunt: 'काकू / मावशी / आत्या',
    Nephew: 'पुतण्या / भाचा',
    Niece: 'पुतणी / भाची',
    Cousin: 'चुलत/मामे भावंड',
    'Father-in-law': 'सासरे',
    'Mother-in-law': 'सासू',
    'Son-in-law': 'जावई',
    'Daughter-in-law': 'सून',
    'Brother-in-law': 'मेहुणा / दीर',
    'Sister-in-law': 'वहिनी / नणंद',
  },
};

type LanguageContextValue = {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: (key: TranslationKey) => string;
  tRelation: (label: string) => string;
};

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key) => MESSAGES.en[key],
  tRelation: (label) => label,
});

function readStoredLanguage(): AppLanguage {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'hi' || val === 'mr' || val === 'en') return val;
  } catch {
    // ignore storage failures
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readStoredLanguage);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage failures
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback((key: TranslationKey) => MESSAGES[lang][key] ?? MESSAGES.en[key], [lang]);

  const tRelation = useCallback(
    (label: string) => {
      if (lang === 'en') return label;
      const direct = RELATION_MAP[lang][label];
      if (direct) return direct;
      for (const [eng, localized] of Object.entries(RELATION_MAP[lang])) {
        if (label.includes(eng)) {
          return `${localized} (${label})`;
        }
      }
      return label;
    },
    [lang],
  );

  return createElement(
    LanguageContext.Provider,
    { value: { lang, setLang, t, tRelation } },
    children,
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
