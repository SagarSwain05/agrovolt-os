import type { Triplet } from './core';

// AgroVolt OS — habit engine, assisted onboarding (B2B2C), regional packs
export const OS6: Record<string, Triplet> = {
    'habit.streak': ['{n}-day streak', '{n} दिन लगातार', '{n} ଦିନ ଲଗାତାର'],
    'habit.best': ['Best: {n} days', 'सबसे अच्छा: {n} दिन', 'ସର୍ବୋତ୍ତମ: {n} ଦିନ'],
    'habit.money': ['Earned & saved this month', 'इस महीने कमाई और बचत', 'ଏହି ମାସ ରୋଜଗାର ଓ ସଞ୍ଚୟ'],
    'habit.part.solar': ['solar', 'सोलर', 'ସୋଲାର'], 'habit.part.carbon': ['carbon', 'कार्बन', 'କାର୍ବନ'], 'habit.part.p2p': ['power sales', 'बिजली बिक्री', 'ବିଦ୍ୟୁତ ବିକ୍ରି'],
    'habit.part.diesel': ['diesel saved', 'डीज़ल बचत', 'ଡିଜେଲ ସଞ୍ଚୟ'], 'habit.part.jobs': ['jobs', 'काम', 'କାମ'],
    'habit.f.daily': ['Daily', 'रोज़', 'ଦୈନିକ'], 'habit.f.weekly': ['Weekly', 'हर हफ़्ते', 'ସାପ୍ତାହିକ'], 'habit.f.seasonal': ['Seasonal', 'मौसमी', 'ଋତୁ'], 'habit.f.annual': ['Yearly', 'सालाना', 'ବାର୍ଷିକ'],
    'habit.k.feed': ['Listen to today\'s brief', 'आज की जानकारी सुनें', 'ଆଜିର ତଥ୍ୟ ଶୁଣନ୍ତୁ'],
    'habit.k.jobs': ['{n} open jobs nearby', 'पास में {n} खुले काम', 'ନିକଟରେ {n} କାମ'],
    'habit.k.lab': ['Practise a micro-lab', 'एक माइक्रो-लैब करें', 'ଏକ ଲ୍ୟାବ୍ କରନ୍ତୁ'],
    'habit.k.qc': ['Run a QC batch', 'QC बैच चलाएं', 'QC ବ୍ୟାଚ୍ ଚଲାନ୍ତୁ'],
    'habit.k.claims': ['Claim your subsidies', 'सब्सिडी का दावा करें', 'ସବସିଡି ଦାବି କରନ୍ତୁ'],
    'habit.k.scan': ['Scan panels & crop', 'पैनल और फसल स्कैन करें', 'ପ୍ୟାନେଲ ଓ ଫସଲ ସ୍କାନ୍'],
    'habit.k.harvest': ['Grade {crop} & plan the sale', '{crop} ग्रेड करें और बिक्री तय करें', '{crop} ଗ୍ରେଡ୍ ଓ ବିକ୍ରି ଯୋଜନା'],
    'habit.k.dpr': ['Solar plan & DPR', 'सोलर योजना और DPR', 'ସୋଲାର ଯୋଜନା ଓ DPR'],
    'habit.k.tenancy': ['Renew your lease agreement', 'बटाई समझौता नवीनीकृत करें', 'ଭାଗଚାଷ ଚୁକ୍ତି ନବୀକରଣ'],

    'assist.title': ['Register a farmer (assisted)', 'किसान का पंजीकरण (सहायता से)', 'କୃଷକ ପଞ୍ଜୀକରଣ (ସହାୟତାରେ)'],
    'assist.sub': ['For farmers without a smartphone or email: register them here with their spoken consent, then work for them at your counter. Every action is logged.', 'जिन किसानों के पास स्मार्टफ़ोन या ईमेल नहीं: उनकी बोली हुई सहमति से यहाँ पंजीकरण करें, फिर अपने काउंटर पर उनके लिए काम करें। हर कार्य दर्ज होता है।', 'ସ୍ମାର୍ଟଫୋନ୍ ନଥିବା କୃଷକଙ୍କୁ ସମ୍ମତି ସହ ପଞ୍ଜୀକରଣ କରନ୍ତୁ। ସବୁ କାମ ଲଗ୍ ହୁଏ।'],
    'assist.optional': ['optional', 'वैकल्पिक', 'ବୈକଳ୍ପିକ'],
    'assist.register': ['Register farmer', 'किसान पंजीकृत करें', 'କୃଷକ ପଞ୍ଜୀକରଣ'],
    'assist.mine': ['Farmers you registered ({n})', 'आपके पंजीकृत किसान ({n})', 'ଆପଣ ପଞ୍ଜୀକୃତ କୃଷକ ({n})'],
    'assist.actFor': ['Work for this farmer', 'इस किसान के लिए काम करें', 'ଏହି କୃଷକଙ୍କ ପାଇଁ କାମ'],
    'assist.banner': ['{op} is working for {farmer} (assisted session, logged)', '{op} {farmer} के लिए काम कर रहे हैं (सहायता सत्र, दर्ज)', '{op} {farmer}ଙ୍କ ପାଇଁ କାମ କରୁଛନ୍ତି'],
    'assist.end': ['Return to my account', 'मेरे खाते पर लौटें', 'ମୋ ଖାତାକୁ ଫେରନ୍ତୁ'],

    'pack.title': ['Regional pack', 'क्षेत्रीय पैक', 'ଆଞ୍ଚଳିକ ପ୍ୟାକ୍'],
    'pack.auto': ['Automatic (from my state)', 'स्वचालित (मेरे राज्य से)', 'ସ୍ୱୟଂଚାଳିତ (ମୋ ରାଜ୍ୟରୁ)'],
    'pack.note': ['The pack sets crops, soils, schemes, tariffs, mandis and storage for your agro-climatic zone.', 'पैक आपके कृषि-जलवायु क्षेत्र के लिए फसलें, मिट्टी, योजनाएँ, टैरिफ़, मंडियाँ और भंडारण तय करता है।', 'ପ୍ୟାକ୍ ଆପଣଙ୍କ ଅଞ୍ଚଳ ପାଇଁ ଫସଲ, ଯୋଜନା, ଟାରିଫ୍ ସ୍ଥିର କରେ।'],
};
