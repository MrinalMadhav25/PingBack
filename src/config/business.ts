/**
 * Everything the bot knows about the business. To use PingBack for another business, edit this
 * file and run the seed. After the first seed, FAQs are read from the database.
 */
export const business = {
  name: "Sugarloom Bakes",
  about: "Home bakery in Mumbai. Custom cakes, made to order.",
  cakesPerHalfKg: [
    { name: "Butterscotch", price: 600 },
    { name: "Chocolate truffle", price: 700 },
    { name: "Fresh fruit", price: 750 },
    { name: "Red velvet", price: 800 },
  ],
  egglessExtraPerHalfKg: 50,
  minimumCakeSize: "half kg",
  otherProducts: [
    { name: "Theme cakes", price: 1400, unit: "per kg, starting price. The team confirms it after seeing the design" },
    { name: "Cupcakes", price: 360, unit: "for 6" },
    { name: "Brownies", price: 400, unit: "for 6" },
  ],
  hours: { opens: 10, closes: 20, closedWeekday: "Monday", text: "10 AM to 8 PM, Tuesday to Sunday. Closed on Mondays" },
  notice: { regularCakes: "24 hours", themeCakes: "3 days" },
  delivery: { withinKm: 10, fee: 60, freeAbove: 1500, pickup: "Free, during opening hours" },
  payment: "50 percent advance by UPI confirms an order. A team member collects it. The bot never takes payment",
  cancellation: "Full refund 48 hours or more before. After that, the advance is kept",
  allergens: "The kitchen handles nuts, gluten, dairy, and eggs, so no product can be promised allergen-free",
} as const;

/** Every amount the bot may mention. FAQ amounts are added from the database. */
export const businessAmounts: number[] = [
  ...business.cakesPerHalfKg.flatMap(({ price }) => [price, price + business.egglessExtraPerHalfKg]),
  business.egglessExtraPerHalfKg,
  ...business.otherProducts.map(({ price }) => price),
  business.delivery.fee,
  business.delivery.freeAbove,
];

/** Only the advance. Any other percentage in a reply is refused as an invented discount. */
export const allowedPercents = [50];

export type Language = "en" | "hi" | "hinglish";

/** Sent without the AI. */
export const fixedTexts: Record<"fallback" | "textOnly" | "handover" | "handoverAllergy" | "endAbusive" | "endUseless" | "endLimit", Record<Language, string>> = {
  fallback: {
    en: "Thanks for your message! Let me check this with our team and get back to you here.",
    hi: "आपके मैसेज के लिए धन्यवाद! मैं हमारी टीम से पूछकर आपको यहीं बताती हूँ।",
    hinglish: "Aapke message ke liye thank you! Main team se check karke aapko yahin batati hoon.",
  },
  textOnly: {
    en: "Sorry, I can only read text here. Could you type it for me?",
    hi: "माफ़ कीजिए, मैं यहाँ सिर्फ़ टेक्स्ट पढ़ सकती हूँ। क्या आप लिखकर बता सकते हैं?",
    hinglish: "Sorry, main yahan sirf text padh sakti hoon. Kya aap type karke bata sakte hain?",
  },
  handover: {
    en: "Let me get someone from our team to help you with this. They will reply to you here.",
    hi: "मैं इसमें मदद के लिए हमारी टीम के किसी सदस्य को बता रही हूँ। वे आपको यहीं जवाब देंगे।",
    hinglish: "Main isme help ke liye hamari team ko bata rahi hoon. Woh aapko yahin reply karenge.",
  },
  handoverAllergy: {
    en: "Our kitchen handles nuts, gluten, dairy, and eggs, so we cannot promise allergen-free food. Someone from our team will reply to you here about this.",
    hi: "हमारी रसोई में नट्स, ग्लूटेन, डेयरी और अंडे इस्तेमाल होते हैं, इसलिए हम एलर्जी से सुरक्षित होने का वादा नहीं कर सकते। हमारी टीम का कोई सदस्य आपको यहीं जवाब देगा।",
    hinglish: "Hamari kitchen mein nuts, gluten, dairy aur eggs use hote hain, isliye hum allergen-free ka promise nahi kar sakte. Hamari team aapko yahin reply karegi.",
  },
  endAbusive: {
    en: "I am ending this chat here because of the language used. You can write to us again after 24 hours.",
    hi: "इस तरह की भाषा के कारण मैं यह बातचीत यहीं समाप्त कर रही हूँ। आप 24 घंटे बाद हमें फिर से लिख सकते हैं।",
    hinglish: "Is tarah ki language ki wajah se main yeh chat yahin khatam kar rahi hoon. Aap 24 ghante baad humein phir se likh sakte hain.",
  },
  endUseless: {
    en: "I can only help with our cakes and orders, so I will stop here for now. To continue, just send START.",
    hi: "मैं सिर्फ़ हमारे केक और ऑर्डर में मदद कर सकती हूँ, इसलिए अभी यहीं रुकती हूँ। आगे बात करने के लिए START लिखकर भेजें।",
    hinglish: "Main sirf hamare cakes aur orders mein help kar sakti hoon, isliye abhi yahin rukti hoon. Aage baat karne ke liye START bhejein.",
  },
  endLimit: {
    en: "We have chatted a lot today, so I will stop here for now. Please write to us again tomorrow.",
    hi: "आज हमारी काफ़ी बातचीत हो गई है, इसलिए मैं अभी यहीं रुकती हूँ। कृपया कल फिर से लिखें।",
    hinglish: "Aaj hamari kaafi baat ho gayi hai, isliye main abhi yahin rukti hoon. Please kal phir se likhein.",
  },
};

export type StartingFaq = { seedKey: string; question: string; answer: string; alwaysHandover?: boolean };

export const startingFaqs: StartingFaq[] = [
  {
    seedKey: "products",
    question: "What cakes do you make?",
    answer:
      "Chocolate truffle, butterscotch, red velvet, and fresh fruit, plus custom theme cakes, cupcakes, and brownies.",
  },
  {
    seedKey: "cake-prices",
    question: "How much is a cake?",
    answer: "Per half kg: butterscotch Rs 600, chocolate truffle Rs 700, fresh fruit Rs 750, red velvet Rs 800.",
  },
  { seedKey: "eggless", question: "Do you make eggless cakes?", answer: "Yes, for Rs 50 extra per half kg." },
  { seedKey: "smallest", question: "What is the smallest cake?", answer: "Half a kg." },
  {
    seedKey: "theme-prices",
    question: "How much are theme cakes?",
    answer: "From Rs 1,400 per kg. The team confirms the price after seeing the design.",
  },
  {
    seedKey: "cupcakes-brownies",
    question: "Do you sell cupcakes and brownies?",
    answer: "Yes. Cupcakes are Rs 360 for 6 and brownies are Rs 400 for 6.",
  },
  {
    seedKey: "notice",
    question: "How early should I order?",
    answer: "At least 24 hours for regular cakes and 3 days for theme cakes.",
  },
  {
    seedKey: "same-day",
    question: "Can I get a cake today?",
    answer:
      "Regular cakes need 24 hours. The team can tell you if anything is possible sooner, but we cannot promise it.",
  },
  {
    seedKey: "hours",
    question: "When are you open?",
    answer: "10 AM to 8 PM, Tuesday to Sunday. Closed on Mondays.",
  },
  {
    seedKey: "location",
    question: "Where are you?",
    answer: "We are a home bakery in Mumbai. The team shares the pickup address after confirming the order.",
  },
  {
    seedKey: "delivery",
    question: "Do you deliver?",
    answer: "Yes, within 10 km for Rs 60, and free above Rs 1,500.",
  },
  { seedKey: "pickup", question: "Can I pick it up?", answer: "Yes, pickup is free during opening hours." },
  {
    seedKey: "payment",
    question: "How do I pay?",
    answer: "A 50 percent advance by UPI confirms the order. A team member will share the details.",
  },
  {
    seedKey: "cancellation",
    question: "What if I cancel?",
    answer: "Full refund if you cancel 48 hours or more before. After that, the advance is kept.",
  },
  {
    seedKey: "allergies",
    question: "Is it safe for allergies?",
    answer:
      "Our kitchen handles nuts, gluten, dairy, and eggs, so we cannot promise allergen-free food. A team member will help you.",
    alwaysHandover: true,
  },
];
