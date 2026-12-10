import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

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
    familyTrees: 'Family Tree',
    milestones: 'Milestones',
    matchMaker: 'Match Maker',
    profile: 'Profile',
    signIn: 'Sign In',
    createAccount: 'Create Account',
    signOut: 'Sign out',
    notifications: 'Notifications',
    markAllRead: 'Mark all read',
    noNotifications: 'No notifications yet.',
    searchPlaceholder: 'Search members…',
    memorials: 'Memorials',
    fitScreen: 'Fit View',
    relationsFrom: 'Relations From',
    addMember: '+ Add Member',
    relationFinder: 'Relation Finder',
    familyMap: 'Family Locations',
    deletedMembers: 'Deleted Members',
    tools: 'Tree Tools',
    newTree: '+ New Tree',
    treeSettings: 'Tree Settings',
    importBtn: 'Import JSON / GED',
    exportGed: 'Export GEDCOM',
    exportJson: 'Export JSON',
    refresh: 'Refresh',
    hideTools: 'Hide',
    exports: 'Exports',
    minimap: 'Minimap',
    returnMainTree: 'Return to Main Tree',
    showingLineage: 'Showing Lineage:',
    claimTitle: 'Claim your family tree profile',
    claimDesc: 'Enter your invitation ReferNo to link your account to your family tree.',
    deactivateTitle: 'Deactivate account',
    deactivateDesc: 'Sign out everywhere and deactivate your account. An administrator can reactivate it later.',
    attachmentsTitle: 'Photos & Documents',
    updatesTitle: 'App Version & Updates',
    checkUpdates: 'Check for Updates',
    installUpdate: 'Install Update',
  },
  hi: {
    overview: 'अवलोकन',
    familyTrees: 'वंशावली वृक्ष',
    milestones: 'उत्सव व स्मृति',
    matchMaker: 'मैच मेकर',
    profile: 'प्रोफ़ाइल',
    signIn: 'साइन इन',
    createAccount: 'खाता बनाएं',
    signOut: 'साइन आउट',
    notifications: 'सूचनाएं',
    markAllRead: 'सभी पढ़ी मानें',
    noNotifications: 'अभी कोई सूचना नहीं है।',
    searchPlaceholder: 'सदस्य खोजें…',
    memorials: 'स्मृतियाँ',
    fitScreen: 'स्क्रीन फ़िट',
    relationsFrom: 'संबंध दृष्टिकोण',
    addMember: '+ सदस्य जोड़ें',
    relationFinder: 'रिश्ता खोजें',
    familyMap: 'पारिवारिक स्थान',
    deletedMembers: 'हटाए गए सदस्य',
    tools: 'टूल्स',
    newTree: '+ नया वृक्ष',
    treeSettings: 'वृक्ष सेटिंग्स',
    importBtn: 'JSON / GED आयात',
    exportGed: 'GEDCOM निर्यात',
    exportJson: 'JSON निर्यात',
    refresh: 'रीफ़्रेश',
    hideTools: 'छुपाएं',
    exports: 'निर्यात',
    minimap: 'मिनीमैप',
    returnMainTree: 'मुख्य वृक्ष पर लौटें',
    showingLineage: 'वंश दृश्य:',
    claimTitle: 'अपना परिवार प्रोफ़ाइल जोड़ें',
    claimDesc: 'अपना आमंत्रण ReferNo दर्ज करके खाते को पारिवारिक वृक्ष से जोड़ें।',
    deactivateTitle: 'खाता निष्क्रिय करें',
    deactivateDesc: 'सभी उपकरणों से साइन आउट करें और खाता निष्क्रिय करें।',
    attachmentsTitle: 'फ़ोटो और दस्तावेज़',
    updatesTitle: 'ऐप संस्करण और अपडेट',
    checkUpdates: 'अपडेट जांचें',
    installUpdate: 'अपडेट इंस्टॉल करें',
  },
  mr: {
    overview: 'आढावा',
    familyTrees: 'वंशावळ वृक्ष',
    milestones: 'सण व स्मृती',
    matchMaker: 'मॅच मेकर',
    profile: 'प्रोफाइल',
    signIn: 'साइन इन',
    createAccount: 'खाते तयार करा',
    signOut: 'साइन आउट',
    notifications: 'सूचना',
    markAllRead: 'सर्व वाचले',
    noNotifications: 'अद्याप कोणतीही सूचना नाही.',
    searchPlaceholder: 'सदस्य शोधा…',
    memorials: 'स्मृती',
    fitScreen: 'स्क्रीन फिट',
    relationsFrom: 'नातेसंबंध केंद्र',
    addMember: '+ सदस्य जोडा',
    relationFinder: 'नाते शोधा',
    familyMap: 'कौटुंबिक ठिकाणे',
    deletedMembers: 'हटवलेले सदस्य',
    tools: 'साधने',
    newTree: '+ नवीन वृक्ष',
    treeSettings: 'वृक्ष सेटिंग्ज',
    importBtn: 'JSON / GED आयात',
    exportGed: 'GEDCOM निर्यात',
    exportJson: 'JSON निर्यात',
    refresh: 'रिफ्रेश',
    hideTools: 'लपवा',
    exports: 'निर्यात',
    minimap: 'मिनीमॅप',
    returnMainTree: 'मुख्य वृक्षावर परत जा',
    showingLineage: 'वंश दर्शक:',
    claimTitle: 'तुमचे कौटुंबिक प्रोफाइल जोडा',
    claimDesc: 'तुमचे ReferNo टाकून खाते वंशावळ वृक्षाशी जोडा.',
    deactivateTitle: 'खाते निष्क्रिय करा',
    deactivateDesc: 'सर्व उपकरणांवरून साइन आउट करा आणि खाते निष्क्रिय करा.',
    attachmentsTitle: 'फोटो आणि कागदपत्रे',
    updatesTitle: 'अ‍ॅप आवृत्ती व अपडेट्स',
    checkUpdates: 'अपडेट तपासा',
    installUpdate: 'अपडेट इंस्टॉल करा',
  },
} as const;

export type TranslationKey = keyof typeof MESSAGES.en;

const RELATION_LABELS: Record<AppLanguage, Record<string, string>> = {
  en: {},
  hi: {
    Me: 'मैं (स्वयं)',
    Father: 'पिता',
    Mother: 'माता',
    Son: 'पुत्र',
    Daughter: 'पुत्री',
    Husband: 'पति',
    Wife: 'पत्नी',
    Spouse: 'जीवनसाथी',
    Brother: 'भाई',
    Sister: 'बहन',
    'Paternal Grandfather': 'दादाजी',
    'Paternal Grandmother': 'दादीजी',
    'Maternal Grandfather': 'नानाजी',
    'Maternal Grandmother': 'नानीजी',
    Grandson: 'पोता / नाती',
    Granddaughter: 'पोती / नातिन',
    'Father-in-law': 'ससुर',
    'Mother-in-law': 'सास',
    Unconnected: 'असंबद्ध',
  },
  mr: {
    Me: 'मी (स्वतः)',
    Father: 'वडील',
    Mother: 'आई',
    Son: 'मुलगा',
    Daughter: 'मुलगी',
    Husband: 'पती',
    Wife: 'पत्नी',
    Spouse: 'जोडीदार',
    Brother: 'भाऊ',
    Sister: 'बहीण',
    'Paternal Grandfather': 'आजोबा',
    'Paternal Grandmother': 'आजी',
    'Maternal Grandfather': 'आजोबा (मामाचे)',
    'Maternal Grandmother': 'आजी (मामाची)',
    Grandson: 'नातू',
    Granddaughter: 'नात',
    'Father-in-law': 'सासरे',
    'Mother-in-law': 'सासू',
    Unconnected: 'जोडलेले नाही',
  },
};

type LanguageContextValue = {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  t: (key: TranslationKey) => string;
  tRelation: (label: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>('en');

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === 'hi' || stored === 'mr' || stored === 'en') {
        setLangState(stored);
      }
    });
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const t = useCallback(
    (key: TranslationKey) => MESSAGES[lang][key] ?? MESSAGES.en[key],
    [lang],
  );

  const tRelation = useCallback(
    (label: string) => RELATION_LABELS[lang][label] ?? label,
    [lang],
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, tRelation }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
