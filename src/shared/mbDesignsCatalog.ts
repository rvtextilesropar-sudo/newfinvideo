import type { MBEpic, MBHookMood, MBMoodThemeId } from './mbRahasyaTypes';

export type MBDesignLayoutStyle =
  | 'full_bleed_cinematic'
  | 'portrait_focus'
  | 'hook_punch_poster'
  | 'relic_macro'
  | 'duo_clash'
  | 'scroll_archive';

export interface MBDesignTemplate {
  designKey: string;
  templateId: string;
  displayName: string;
  epic: MBEpic;
  themeId: MBMoodThemeId;
  layoutStyle: MBDesignLayoutStyle;
  preferredCharacters: string[];
  description: string;
  isLightTheme: boolean;
}

export interface MBHookSeedItem {
  phraseKey: string;
  epic: MBEpic;
  mood: MBHookMood;
  language: 'hi' | 'hinglish';
  text: string;
  textHinglish?: string;
}

const LAYOUT_SPECS: Array<{ id: MBDesignLayoutStyle; label: string; desc: string }> = [
  { id: 'full_bleed_cinematic', label: 'Documentary Frame', desc: 'Full-bleed 16:9 / 9:16 editorial photo with clean lower-third caption' },
  { id: 'portrait_focus', label: 'Case Study Cover', desc: 'Focused subject composition with high-contrast headline placement' },
  { id: 'hook_punch_poster', label: 'YouTube Thumbnail', desc: 'Bold 2–4 word thumbnail layout engineered for click-through contrast' },
  { id: 'relic_macro', label: 'Archive & Data Macro', desc: 'Ledger, vault, and currency detail frame for concept explanations' },
  { id: 'duo_clash', label: 'Corporate Rivalry Split', desc: 'Dual-entity framing built for company vs. company stories' },
  { id: 'scroll_archive', label: 'Filing & Source Card', desc: 'Editorial citation frame referencing SEC, RBI, or historical records' },
];

const SERIES_THEME_PAIRS: Array<{
  epic: MBEpic;
  themeId: MBMoodThemeId;
  namePrefix: string;
  subjects: string[];
  isLight: boolean;
}> = [
  { epic: 'empires', themeId: 'wallstreet_obsidian', namePrefix: 'Wall Street Obsidian', subjects: ['wall_street', 'corporate_war'], isLight: false },
  { epic: 'empires', themeId: 'bullion_amber', namePrefix: 'Bullion Reserve', subjects: ['central_bank', 'wall_street'], isLight: false },
  { epic: 'crises', themeId: 'crisis_crimson', namePrefix: 'Crisis Broadsheet', subjects: ['market_crash', 'archive_history'], isLight: false },
  { epic: 'crises', themeId: 'archive_slate', namePrefix: 'Archive Monograph', subjects: ['archive_history', 'central_bank'], isLight: false },
  { epic: 'india', themeId: 'dalal_indigo', namePrefix: 'Dalal Street Dusk', subjects: ['indian_market', 'corporate_war'], isLight: false },
  { epic: 'india', themeId: 'reserve_emerald', namePrefix: 'Reserve Emerald', subjects: ['central_bank', 'indian_market'], isLight: false },
];

export const MB_DESIGN_CATALOG: MBDesignTemplate[] = SERIES_THEME_PAIRS.flatMap((pair) =>
  LAYOUT_SPECS.map((layout) => {
    const templateId = `fin_${pair.themeId}_${layout.id}`;
    return {
      designKey: `fin_design:${templateId}`,
      templateId,
      displayName: `${pair.namePrefix} — ${layout.label}`,
      epic: pair.epic,
      themeId: pair.themeId,
      layoutStyle: layout.id,
      preferredCharacters: pair.subjects,
      description: layout.desc,
      isLightTheme: pair.isLight,
    };
  })
);

export const MB_HOOK_CATALOG: MBHookSeedItem[] = [
  // Question Hooks (10)
  { phraseKey: 'FIN_Q_01', epic: 'crises', mood: 'question', language: 'hi', text: 'दुनिया का सबसे बड़ा मोबाइल ब्रांड Nokia सिर्फ़ पाँच साल में बाज़ार से क्यों ग़ायब हो गया?' },
  { phraseKey: 'FIN_Q_02', epic: 'crises', mood: 'question', language: 'hi', text: 'क्या आपको पता है कि 1991 में भारत को अपना सोना विदेश क्यों गिरवी रखना पड़ा था?' },
  { phraseKey: 'FIN_Q_03', epic: 'empires', mood: 'question', language: 'hi', text: 'Blockbuster ने सिर्फ़ 50 मिलियन डॉलर में Netflix को ख़रीदने से इनकार क्यों किया था?' },
  { phraseKey: 'FIN_Q_04', epic: 'india', mood: 'question', language: 'hi', text: 'आख़िर हर महीने सैलरी बढ़ते हुए भी मध्यम वर्ग की बचत शून्य क्यों रह जाती है?' },
  { phraseKey: 'FIN_Q_05', epic: 'crises', mood: 'question', language: 'hinglish', text: 'Lehman Brothers 158 saal purana bank tha — phir ek hi weekend mein kaise doob gaya?' },
  { phraseKey: 'FIN_Q_06', epic: 'empires', mood: 'question', language: 'hinglish', text: 'Duniya ka sabse pehla trillion-dollar milestone kis company ne nahi, balki kis galti ne badla?' },
  { phraseKey: 'FIN_Q_07', epic: 'india', mood: 'question', language: 'hi', text: 'यूपीआई बिना यूज़र फ़ीस के भी दुनिया के सबसे बड़े पेमेंट नेटवर्क में कैसे बदल गया?' },
  { phraseKey: 'FIN_Q_08', epic: 'crises', mood: 'question', language: 'hi', text: 'क्या बैंक में जमा आपका पैसा सचमुच लॉकर की तरह वहाँ रखा रहता है?' },
  { phraseKey: 'FIN_Q_09', epic: 'empires', mood: 'question', language: 'hinglish', text: 'Vanderbilt family ke paas America ka sabse bada paisa tha — 50 saal mein ek bhi crorepati kyun nahi bacha?' },
  { phraseKey: 'FIN_Q_10', epic: 'india', mood: 'question', language: 'hi', text: 'एक छोटा-सा क्रेडिट कार्ड मिनिमम ड्यू बटन आपको दशकों के क़र्ज़ में कैसे फँसा देता है?' },

  // Twist / Reality Hooks (10)
  { phraseKey: 'FIN_T_01', epic: 'crises', mood: 'twist', language: 'hi', text: 'ज़्यादातर लोग सोचते हैं कि 2008 की मंदी सिर्फ़ मकानों के कारण आई थी — असली विस्फोट बॉन्ड मार्केट में छिपा था।' },
  { phraseKey: 'FIN_T_02', epic: 'india', mood: 'twist', language: 'hi', text: 'अगर आपकी सैलरी साल में 5% बढ़ी और महंगाई 7% है, तो असल में आपकी आमदनी घटी है।' },
  { phraseKey: 'FIN_T_03', epic: 'empires', mood: 'twist', language: 'hinglish', text: 'McDonald’s duniya ko burger bechne se zyada apni zameen aur kiraye se kamata hai.' },
  { phraseKey: 'FIN_T_04', epic: 'crises', mood: 'twist', language: 'hi', text: 'कोडक ने दुनिया का पहला डिजिटल कैमरा ख़ुद बनाया था — और फिर उसी को अपनी ही अलमारी में बंद कर दिया।' },
  { phraseKey: 'FIN_T_05', epic: 'empires', mood: 'twist', language: 'hinglish', text: 'Amir log salary par nahi, assets ke against low-interest credit aur compounding par wealth banate hain.' },
  { phraseKey: 'FIN_T_06', epic: 'india', mood: 'twist', language: 'hi', text: '20 साल का होम लोन जब ख़त्म होता है, तब आप घर की असली क़ीमत से कहीं ज़्यादा ब्याज चुका चुके होते हैं।' },
  { phraseKey: 'FIN_T_07', epic: 'crises', mood: 'twist', language: 'hi', text: 'एयरफ़ोर्स जैसी सुरक्षा वाला देश भी अपनी मुद्रा की विश्वसनीयता खोकर काग़ज़ को रद्दी बनते देख सकता है।' },
  { phraseKey: 'FIN_T_08', epic: 'empires', mood: 'twist', language: 'hinglish', text: 'Xerox ne mouse, GUI aur modern PC sab bana diya — lekin unhe bechne ka faisla nahi kiya.' },
  { phraseKey: 'FIN_T_09', epic: 'india', mood: 'twist', language: 'hi', text: 'सही समय पर बचत न होने की वजह अक्सर कम आय नहीं, बल्कि ‘लाइफ़स्टाइल क्रीप’ होती है।' },
  { phraseKey: 'FIN_T_10', epic: 'crises', mood: 'twist', language: 'hinglish', text: 'Har financial bubble ka end alag dikhta hai, lekin uski shuruat hamesha ek hi shabd se hoti hai — Is baar alag hai.' },

  // Human Stakes / Emotional Hooks (10)
  { phraseKey: 'FIN_E_01', epic: 'india', mood: 'emotional', language: 'hi', text: 'एक मेडिकल इमरजेंसी और एक महीने की अस्पताल पर्ची किसी भी मध्यम वर्गीय परिवार के दस साल मिटा सकती है।' },
  { phraseKey: 'FIN_E_02', epic: 'crises', mood: 'emotional', language: 'hi', text: 'बर्नी मैडॉफ़ के घोटाले में सिर्फ़ अमीर ही नहीं, हज़ारों रिटायर लोगों की जीवन भर की पेंशन राख हो गई।' },
  { phraseKey: 'FIN_E_03', epic: 'empires', mood: 'emotional', language: 'hinglish', text: '2008 mein Elon Musk ke paas itne paise bache the ki sirf ek hi company — Tesla ya SpaceX — bacha sakte the.' },
  { phraseKey: 'FIN_E_04', epic: 'india', mood: 'emotional', language: 'hi', text: 'कर्ज़ में डूबे पिता के एक फ़ैसले ने कैसे भारत के सबसे भरोसेमंद घरेलू ब्रांडों में से एक को जन्म दिया।' },
  { phraseKey: 'FIN_E_05', epic: 'india', mood: 'emotional', language: 'hinglish', text: 'Salary aane ke 10 din baad hi EMI, kiraya aur bill khaata khali kar dete hain — yeh kahani har dusre ghar ki hai.' },
  { phraseKey: 'FIN_E_06', epic: 'empires', mood: 'emotional', language: 'hi', text: 'नोकिया के अंतिम भाषण में सिर्फ़ व्यापार की हार नहीं थी, बल्कि समय को न पढ़ पाने की एक मानवीय पीड़ा थी।' },
  { phraseKey: 'FIN_E_07', epic: 'india', mood: 'emotional', language: 'hinglish', text: 'Sirf 50 rupaye ki shuruat se Patricia Narayan ne apna sangharsh badal kar ek misaal khadi ki.' },
  { phraseKey: 'FIN_E_08', epic: 'crises', mood: 'emotional', language: 'hi', text: '1929 के क्रैश के अगले दिन न्यूयॉर्क की सड़कों पर सिर्फ़ शेयर नहीं, लोगों का भविष्य बिक रहा था।' },
  { phraseKey: 'FIN_E_09', epic: 'india', mood: 'emotional', language: 'hi', text: 'सरकारी नौकरी और एफडी पर टिका हर घर अब महंगाई की नई गणित का सामना कर रहा है।' },
  { phraseKey: 'FIN_E_10', epic: 'empires', mood: 'emotional', language: 'hinglish', text: 'Chuck Feeney ne 8 billion dollar ki daulat kamayi — aur chupchaap saari daan kar di.' },

  // Mystery / Hidden Hooks (10)
  { phraseKey: 'FIN_M_01', epic: 'crises', mood: 'strange', language: 'hi', text: '1910 में अमेरिका के सबसे ताक़तवर बैंकर एक द्वीप पर गुप्त बैठक के लिए क्यों जमा हुए थे?' },
  { phraseKey: 'FIN_M_02', epic: 'crises', mood: 'strange', language: 'hinglish', text: 'Wirecard ke balance sheet mein 1.9 billion euro likhe the — par asal mein woh paisa kabhi tha hi nahi.' },
  { phraseKey: 'FIN_M_03', epic: 'crises', mood: 'strange', language: 'hi', text: '1637 में नीदरलैंड में एक फूल की गाँठ की क़ीमत एक आलीशान मकान के बराबर कैसे पहुँच गई?' },
  { phraseKey: 'FIN_M_04', epic: 'empires', mood: 'strange', language: 'hinglish', text: 'JPMorgan jaise bank se zyada duniya ke markets ko ek software Aladdin kyun jaanta hai?' },
  { phraseKey: 'FIN_M_05', epic: 'crises', mood: 'strange', language: 'hi', text: 'एक अकेले ट्रेडर निक लीसन ने 233 साल पुराने बेरिंग्स बैंक को कैसे दिवालिया कर दिया?' },
  { phraseKey: 'FIN_M_06', epic: 'india', mood: 'strange', language: 'hi', text: '1992 के मुंबई शेयर बाज़ार में सिर्फ़ बैंक रसीदों के ज़रिए हज़ारों करोड़ की लिक्विडिटी कैसे बनाई गई?' },
  { phraseKey: 'FIN_M_07', epic: 'crises', mood: 'strange', language: 'hinglish', text: '1971 ke ek Sunday evening TV address ne duniya ki saari currencies se gold ka tala tod diya.' },
  { phraseKey: 'FIN_M_08', epic: 'empires', mood: 'strange', language: 'hi', text: 'डायमंड असल में दुर्लभ हैं या एक कंपनी की सप्लाई रणनीति ने उन्हें महंगा बनाया?' },
  { phraseKey: 'FIN_M_09', epic: 'crises', mood: 'strange', language: 'hinglish', text: 'Bre-X ki gold mine mein sona nahi tha — phir geologists aur Wall Street sabne karodon kaise laga diye?' },
  { phraseKey: 'FIN_M_10', epic: 'empires', mood: 'strange', language: 'hi', text: 'दुनिया का सबसे बड़ा निजी निवेशक कौन है जिसके नाम के बिना आज कोई बड़ा सौदा मुश्किल है?' },

  // Breakthrough / Connection Hooks (20)
  { phraseKey: 'FIN_B_01', epic: 'india', mood: 'enthusiastic', language: 'hi', text: 'साइकिल पर डिटर्जेंट बेचकर करसनभाई पटेल ने बहुराष्ट्रीय दिग्गजों का एकाधिकार तोड़ दिया।' },
  { phraseKey: 'FIN_B_02', epic: 'empires', mood: 'enthusiastic', language: 'hinglish', text: '1981 mein sirf 250 dollar udhaar lekar shuru hui Infosys ne Bharat ka global IT chehra badal diya.' },
  { phraseKey: 'FIN_B_03', epic: 'india', mood: 'enthusiastic', language: 'hi', text: 'आनंद के किसानों के एक सहकारी आंदोलन ने भारत को दूध की कमी वाले देश से दुनिया का शीर्ष उत्पादक बना दिया।' },
  { phraseKey: 'FIN_B_04', epic: 'empires', mood: 'enthusiastic', language: 'hinglish', text: 'Zerodha ne bina VC funding ke zero-brokerage model se Bharat ka stock broking game palat diya.' },
  { phraseKey: 'FIN_B_05', epic: 'empires', mood: 'enthusiastic', language: 'hi', text: '1996 में Nvidia दिवालिया होने से सिर्फ़ एक महीने दूर थी — आज वही चिप दुनिया की एआई रीढ़ है।' },
  { phraseKey: 'FIN_B_06', epic: 'india', mood: 'connection', language: 'hi', text: '1991 के आर्थिक सुधारों ने जिस निजी उद्यम को खोला, उसी से आज का हर भारतीय स्टार्टअप निकला है।' },
  { phraseKey: 'FIN_B_07', epic: 'crises', mood: 'connection', language: 'hinglish', text: '1920 ke Charles Ponzi se lekar crypto ke modern frauds tak — scam ki psychology bilkul same hai.' },
  { phraseKey: 'FIN_B_08', epic: 'crises', mood: 'connection', language: 'hi', text: '1720 के साउथ सी बबल और 2000 के डॉट-कॉम क्रैश के बीच 280 साल का फ़र्क़ था, लेकिन लालच एक जैसा था।' },
  { phraseKey: 'FIN_B_09', epic: 'empires', mood: 'connection', language: 'hinglish', text: 'Standard Oil ke 1911 breakup se nikli companies aaj bhi global energy ki sabse badi taqat hain.' },
  { phraseKey: 'FIN_B_10', epic: 'india', mood: 'connection', language: 'hi', text: 'सूरत की हीरा कटिंग गलियों और मुंबई की टैक्सटाइल मिलों ने कैसे भारतीय पूँजी बाज़ार को दिशा दी?' },
];
