import type { Triplet } from './core';

// Demo hardening: integration-status badges, indicative-figures label, MP policy fields
export const OS7: Record<string, Triplet> = {
    'integ.label': ['Integration status', 'इंटीग्रेशन स्थिति', 'ଇଣ୍ଟିଗ୍ରେସନ ସ୍ଥିତି'],
    'integ.agristack': ['Modular adapter ready (self-declared ID / direct e-NAM link until public API sandbox access)', 'मॉड्यूलर एडैप्टर तैयार (सार्वजनिक API सैंडबॉक्स मिलने तक स्व-घोषित ID / सीधा e-NAM लिंक)', 'ମଡ୍ୟୁଲାର ଆଡାପ୍ଟର ପ୍ରସ୍ତୁତ (API ସାଣ୍ଡବକ୍ସ ପର୍ଯ୍ୟନ୍ତ ସ୍ୱ-ଘୋଷିତ ID / ସିଧା e-NAM ଲିଙ୍କ)'],
    'integ.enam': ['Modular adapter ready (self-declared ID / direct e-NAM link until public API sandbox access)', 'मॉड्यूलर एडैप्टर तैयार (सार्वजनिक API सैंडबॉक्स मिलने तक स्व-घोषित ID / सीधा e-NAM लिंक)', 'ମଡ୍ୟୁଲାର ଆଡାପ୍ଟର ପ୍ରସ୍ତୁତ (API ସାଣ୍ଡବକ୍ସ ପର୍ଯ୍ୟନ୍ତ ସ୍ୱ-ଘୋଷିତ ID / ସିଧା e-NAM ଲିଙ୍କ)'],
    'integ.p2p': ['Financial settlement ledger live (physical wheeling pending DISCOM sandbox)', 'वित्तीय निपटान खाता लाइव (भौतिक व्हीलिंग DISCOM सैंडबॉक्स के बाद)', 'ଆର୍ଥିକ ସମାଧାନ ଖାତା ଲାଇଭ୍ (ଭୌତିକ ହୁଇଲିଂ DISCOM ସାଣ୍ଡବକ୍ସ ପରେ)'],
    'integ.dmrv': ['Audit-ready FPO bundle (registry listing via CCTS/Verra project developer)', 'ऑडिट-तैयार FPO बंडल (CCTS/Verra प्रोजेक्ट डेवलपर के ज़रिए रजिस्ट्री लिस्टिंग)', 'ଅଡିଟ୍-ପ୍ରସ୍ତୁତ FPO ବଣ୍ଡଲ (CCTS/Verra ଡେଭଲପର ମାଧ୍ୟମରେ ରେଜିଷ୍ଟ୍ରି)'],
    'integ.arrivals': ['Crowdsourced FPO/farmer arrival signals', 'FPO/किसानों से जुटाए गए आवक संकेत', 'FPO/ଚାଷୀଙ୍କ ଠାରୁ ଆମଦାନି ସଙ୍କେତ'],
    'integ.voice': ['Low-bandwidth cloud STT (architected for on-device Whisper/Indic swap)', 'कम-बैंडविड्थ क्लाउड STT (ऑन-डिवाइस Whisper/Indic मॉडल के लिए तैयार ढाँचा)', 'କମ୍-ବ୍ୟାଣ୍ଡୱିଡଥ୍ କ୍ଲାଉଡ୍ STT (ଅନ୍-ଡିଭାଇସ୍ Whisper/Indic ପାଇଁ ପ୍ରସ୍ତୁତ)'],
    'common.indicative': ['Indicative figures — verify on official state portal', 'सांकेतिक आँकड़े — आधिकारिक राज्य पोर्टल पर सत्यापित करें', 'ସାଙ୍କେତିକ ତଥ୍ୟ — ସରକାରୀ ରାଜ୍ୟ ପୋର୍ଟାଲରେ ଯାଞ୍ଚ କରନ୍ତୁ'],
    'feas.regFee': ['Registration fee', 'पंजीकरण शुल्क', 'ପଞ୍ଜୀକରଣ ଶୁଳ୍କ'],
    'feas.refundable': ['refundable if site not approved', 'साइट मंज़ूर न होने पर वापस', 'ସାଇଟ୍ ଅନୁମୋଦିତ ନହେଲେ ଫେରସ୍ତ'],
    'feas.warranty': ['Free maintenance', 'मुफ़्त रखरखाव', 'ମାଗଣା ରକ୍ଷଣାବେକ୍ଷଣ'],
    'ud.efci': ['EFCI — plant, machinery, building (₹)', 'EFCI — संयंत्र, मशीनरी, भवन (₹)', 'EFCI — ପ୍ଲାଣ୍ଟ, ମେସିନାରୀ, ଭବନ (₹)'],
    'ud.termLoan': ['Term loan (₹)', 'सावधि ऋण (₹)', 'ଅବଧି ଋଣ (₹)'],
    'ud.infra': ['Infrastructure cost (₹)', 'अधोसंरचना लागत (₹)', 'ଭିତ୍ତିଭୂମି ଖର୍ଚ୍ଚ (₹)'],
    'ud.ownerCat': ['Entrepreneur category', 'उद्यमी वर्ग', 'ଉଦ୍ୟୋଗୀ ବର୍ଗ'],
    'ud.cat.general': ['General', 'सामान्य', 'ସାଧାରଣ'],
    'ud.cat.women': ['Woman entrepreneur', 'महिला उद्यमी', 'ମହିଳା ଉଦ୍ୟୋଗୀ'],
    'ud.cat.scst': ['SC / ST entrepreneur', 'अनुसूचित जाति / जनजाति उद्यमी', 'SC / ST ଉଦ୍ୟୋଗୀ'],
    'ud.r.need.efci': ['enter EFCI (land & working capital excluded)', 'EFCI भरें (ज़मीन और कार्यशील पूंजी शामिल नहीं)', 'EFCI ଦିଅନ୍ତୁ (ଜମି ଓ କାର୍ଯ୍ୟକାରୀ ପୁଞ୍ଜି ବାଦ)'],
    'ud.r.need.term_loan': ['enter the term loan amount', 'सावधि ऋण राशि भरें', 'ଋଣ ରାଶି ଦିଅନ୍ତୁ'],
    'ud.r.need.infrastructure_cost': ['enter infrastructure cost', 'अधोसंरचना लागत भरें', 'ଭିତ୍ତିଭୂମି ଖର୍ଚ୍ଚ ଦିଅନ୍ତୁ'],
};
