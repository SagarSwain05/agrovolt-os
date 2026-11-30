import type { Triplet } from './core';

// Server status: top wake bar + public /status page
export const OS10: Record<string, Triplet> = {
    // Top bar
    'srv.bar.asleep': ['The AgroVolt server is asleep — start it to continue', 'AgroVolt सर्वर सो रहा है — आगे बढ़ने के लिए इसे चालू करें', 'AgroVolt ସର୍ଭର ଶୋଇଛି — ଆଗକୁ ବଢ଼ିବା ପାଇଁ ଏହାକୁ ଚାଲୁ କରନ୍ତୁ'],
    'srv.bar.slow': ['The server is responding slowly — it may be waking up', 'सर्वर धीरे जवाब दे रहा है — शायद चालू हो रहा है', 'ସର୍ଭର ଧୀରେ ଉତ୍ତର ଦେଉଛି — ବୋଧହୁଏ ଚାଲୁ ହେଉଛି'],
    'srv.bar.waking': ['Starting the server… {s}s (usually 30–60 s)', 'सर्वर चालू हो रहा है… {s} सेकंड (आमतौर पर 30–60 सेकंड)', 'ସର୍ଭର ଚାଲୁ ହେଉଛି… {s} ସେକେଣ୍ଡ (ସାଧାରଣତଃ 30–60 ସେ.)'],
    'srv.bar.ready': ['Server is ready — you can continue', 'सर्वर तैयार है — आप आगे बढ़ सकते हैं', 'ସର୍ଭର ପ୍ରସ୍ତୁତ — ଆପଣ ଆଗକୁ ବଢ଼ିପାରିବେ'],
    'srv.bar.failed': ['Could not reach the server. Check your internet and try again.', 'सर्वर तक नहीं पहुँच सके। इंटरनेट जाँचें और फिर कोशिश करें।', 'ସର୍ଭରରେ ପହଞ୍ଚି ହେଲା ନାହିଁ। ଇଣ୍ଟରନେଟ ଯାଞ୍ଚ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'],
    'srv.wake': ['Wake server', 'सर्वर चालू करें', 'ସର୍ଭର ଚାଲୁ କରନ୍ତୁ'],
    'srv.retry': ['Try again', 'फिर कोशिश करें', 'ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ'],
    'srv.statusLink': ['Status', 'स्थिति', 'ସ୍ଥିତି'],
    'srv.systemStatus': ['System status', 'सिस्टम स्थिति', 'ସିଷ୍ଟମ ସ୍ଥିତି'],

    // /status page
    'srv.kicker': ['Live system status', 'लाइव सिस्टम स्थिति', 'ଲାଇଭ ସିଷ୍ଟମ ସ୍ଥିତି'],
    'srv.title1': ['Is everything', 'क्या सब कुछ', 'ସବୁକିଛି କ'],
    'srv.title2': ['up and running?', 'ठीक से चल रहा है?', 'ଠିକ୍ ଚାଲୁଛି?'],
    'srv.sub': ['Checked every 20 seconds from your browser. The API server sleeps after 15 idle minutes to save resources — wake it with one tap.', 'हर 20 सेकंड में आपके ब्राउज़र से जाँच। संसाधन बचाने के लिए API सर्वर 15 मिनट खाली रहने पर सो जाता है — एक टैप में चालू करें।', 'ପ୍ରତି 20 ସେକେଣ୍ଡରେ ଆପଣଙ୍କ ବ୍ରାଉଜରରୁ ଯାଞ୍ଚ। ସମ୍ବଳ ବଞ୍ଚାଇବାକୁ API ସର୍ଭର 15 ମିନିଟ ଖାଲି ରହିଲେ ଶୋଇଯାଏ — ଗୋଟିଏ ଟାପରେ ଚାଲୁ କରନ୍ତୁ।'],
    'srv.overall.up': ['All systems operational', 'सभी सिस्टम चालू हैं', 'ସମସ୍ତ ସିଷ୍ଟମ ଚାଲୁ'],
    'srv.overall.partial': ['Running — some services not configured', 'चालू — कुछ सेवाएँ कॉन्फ़िगर नहीं हैं', 'ଚାଲୁ — କିଛି ସେବା କନଫିଗର ହୋଇନାହିଁ'],
    'srv.overall.asleep': ['Server is asleep or unreachable', 'सर्वर सो रहा है या पहुँच से बाहर है', 'ସର୍ଭର ଶୋଇଛି କିମ୍ବା ପହଞ୍ଚ ବାହାରେ'],
    'srv.overall.waking': ['Server is starting…', 'सर्वर चालू हो रहा है…', 'ସର୍ଭର ଚାଲୁ ହେଉଛି…'],
    'srv.overall.checking': ['Checking…', 'जाँच हो रही है…', 'ଯାଞ୍ଚ ହେଉଛି…'],
    'srv.checkedAgo': ['checked {s}s ago', '{s} सेकंड पहले जाँचा', '{s} ସେ. ପୂର୍ବେ ଯାଞ୍ଚ'],
    'srv.checkNow': ['Check now', 'अभी जाँचें', 'ଏବେ ଯାଞ୍ଚ'],
    'srv.footer': ['Waking usually takes 30–60 seconds.', 'चालू होने में आमतौर पर 30–60 सेकंड लगते हैं।', 'ଚାଲୁ ହେବାକୁ ସାଧାରଣତଃ 30–60 ସେକେଣ୍ଡ ଲାଗେ।'],
    'srv.uptime': ['API up for {m} min · response {ms} ms', 'API {m} मिनट से चालू · जवाब {ms} ms', 'API {m} ମିନିଟ ଧରି ଚାଲୁ · ଉତ୍ତର {ms} ms'],
    'srv.st.online': ['Online', 'चालू', 'ଚାଲୁ'],
    'srv.st.asleep': ['Asleep', 'सो रहा है', 'ଶୋଇଛି'],
    'srv.st.starting': ['Starting', 'चालू हो रहा है', 'ଚାଲୁ ହେଉଛି'],
    'srv.st.off': ['Not configured', 'कॉन्फ़िगर नहीं', 'କନଫିଗର ନାହିଁ'],
    'srv.st.down': ['Down', 'बंद', 'ବନ୍ଦ'],
    'srv.svc.web': ['Website', 'वेबसाइट', 'ୱେବସାଇଟ୍'],
    'srv.svc.api': ['API server', 'API सर्वर', 'API ସର୍ଭର'],
    'srv.svc.db': ['Database', 'डेटाबेस', 'ଡାଟାବେସ୍'],
    'srv.svc.ai': ['Sahayak AI assistant', 'सहायक AI', 'ସହାୟକ AI'],
    'srv.svc.email': ['High-risk email alerts', 'उच्च जोखिम ईमेल सूचनाएं', 'ଅଧିକ ବିପଦ ଇମେଲ ସୂଚନା'],
    'srv.svc.vision': ['Crop, panel & grain vision', 'फसल, पैनल और अनाज जाँच', 'ଫସଲ, ପ୍ୟାନେଲ ଓ ଶସ୍ୟ ଯାଞ୍ଚ'],
    'srv.svc.mandi': ['Live mandi prices', 'लाइव मंडी भाव', 'ଲାଇଭ ମଣ୍ଡି ଦର'],
    'srv.svc.iot': ['IoT field nodes', 'IoT फ़ील्ड नोड', 'IoT ଫିଲ୍ଡ ନୋଡ୍'],
    'srv.back': ['Back to AgroVolt OS', 'AgroVolt OS पर वापस', 'AgroVolt OS କୁ ଫେରନ୍ତୁ'],
};
