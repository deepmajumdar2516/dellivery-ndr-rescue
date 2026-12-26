import { formatDateReadable } from "@/lib/utils/dates";
import type { DeliverySlot, SupportedLanguage } from "@/types/domain";

const SLOT_LABELS: Record<SupportedLanguage, Record<DeliverySlot, string>> = {
  en: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" },
  hinglish: { morning: "Subah (Morning)", afternoon: "Dopahar (Afternoon)", evening: "Shaam (Evening)" },
  hi: { morning: "सुबह", afternoon: "दोपहर", evening: "शाम" },
  ta: { morning: "காலை", afternoon: "மதியம்", evening: "மாலை" },
};

export function slotLabel(lang: SupportedLanguage, slot: DeliverySlot): string {
  return SLOT_LABELS[lang]?.[slot] ?? SLOT_LABELS.en[slot];
}

export function greetingForTone(lang: SupportedLanguage, tone = "polite_concise"): string {
  const warm = tone === "warm_friendly";
  const map: Record<SupportedLanguage, string> = {
    en: warm ? "Hi there! Thanks for shopping with" : "Hello from Dellivery regarding your order from",
    hinglish: warm ? "Namaste! Aapka order" : "Namaste, Dellivery se aapke order",
    hi: warm ? "नमस्ते! आपके ऑर्डर" : "नमस्ते, Dellivery की ओर से आपके ऑर्डर",
    ta: warm ? "வணக்கம்! உங்கள் ஆர்டர்" : "வணக்கம், Dellivery-இல் இருந்து உங்கள் ஆர்டர்",
  };
  return map[lang] ?? map.en;
}

export function buildInitialMessage(params: {
  lang: SupportedLanguage;
  brandName: string;
  awb: string;
  reasonCode: string;
  courierRemark?: string | null;
  codAmount?: number;
  itemName?: string;
  tone?: string;
  validDates: string[];
}): string {
  const { lang, brandName, awb, reasonCode, courierRemark, codAmount, itemName, tone, validDates } = params;
  const itemSuffix = itemName ? ` (${itemName})` : "";
  const datesPreview = validDates.slice(0, 3).map(formatDateReadable).join(", ");
  const greet = greetingForTone(lang, tone);
  const remarkLower = (courierRemark ?? "").toLowerCase();

  if (reasonCode === "ADDRESS_ISSUE") {
    if (lang === "hi") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी पते से जुड़ी समस्या के कारण नहीं हो पाई। कृपया अपना पूरा पता (मकान/फ्लैट नंबर), पास का लैंडमार्क और 6 अंकों का पिनकोड भेजें।`;
    }
    if (lang === "hinglish") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) deliver nahi ho paya kyunki address incomplete/galat tha. Kripya apna house/flat number, landmark aur 6-digit pincode bhej dijiye.`;
    }
    if (lang === "ta") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) முகவரி சிக்கலால் டெலிவரி செய்ய முடியவில்லை. தயவுசெய்து முழு முகவரி (வீட்டு எண்), அருகிலுள்ள அடையாளம் (landmark) மற்றும் 6 இலக்க பின்கோடை அனுப்புங்கள்.`;
    }
    const hint = remarkLower.includes("pincode")
      ? "the pincode did not match"
      : remarkLower.includes("landmark")
        ? "the courier needed a nearby landmark"
        : "the address appeared incomplete or incorrect";
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). Our delivery attempt failed because ${hint}. Please share your complete address (house/flat no.), a nearby landmark, and the 6-digit pincode so we can update it.`;
  }

  if (reasonCode === "COD_NOT_READY") {
    const amt = codAmount ? ` (₹${codAmount})` : "";
    if (lang === "hi") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी कैश${amt} तैयार न होने के कारण नहीं हो सकी। क्या आप ऑनलाइन (UPI/prepaid) भुगतान लिंक चाहते हैं, या दूसरा डिलीवरी समय चुनना चाहेंगे?`;
    }
    if (lang === "hinglish") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) COD cash${amt} ready na hone ki wajah se deliver nahi hua. Kya aap online (prepaid/UPI) pay karna chahte hain ya naya delivery slot schedule karein?`;
    }
    if (lang === "ta") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) ரொக்கம்${amt} தயாராக இல்லாததால் டெலிவரி செய்யப்படவில்லை. ஆன்லைன் (UPI/prepaid) மூலம் செலுத்த விரும்புகிறீர்களா அல்லது புதிய டெலிவரி நேரத்தை தேர்வு செய்கிறீர்களா?`;
    }
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). Our delivery attempt was unsuccessful because COD cash${amt} was not ready. Would you like to switch to online prepaid (UPI link) or schedule another delivery slot?`;
  }

  if (reasonCode === "CUSTOMER_REFUSED") {
    const notOrdered = remarkLower.includes("not ordered");
    if (lang === "hi") {
      return notOrdered
        ? `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी के समय बताया गया कि आपने यह ऑर्डर नहीं किया था। कृपया पुष्टि करें, क्या आप इस ऑर्डर को पहचानते हैं या इसे रद्द (RTO) कर दें?`
        : `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी स्वीकार नहीं की गई। क्या आप इसे दोबारा डिलीवर करवाना चाहेंगे या रद्द (RTO) करने की पुष्टि करते हैं?`;
    }
    if (lang === "hinglish") {
      return notOrdered
        ? `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) ke liye bataya gaya ki yeh order aapne nahi kiya tha. Kripya confirm karein - kya aap ise pehchante hain ya hum cancel (RTO) kar dein?`
        : `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) ki delivery refuse hui thi. Kya aap dobara delivery chahte hain ya order cancel (RTO) kar dein?`;
    }
    if (lang === "ta") {
      return notOrdered
        ? `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) நீங்கள் ஆர்டர் செய்யவில்லை என தெரிவிக்கப்பட்டது. இதை நீங்கள் அடையாளம் காண்கிறீர்களா அல்லது ரத்து (RTO) செய்யவா?`
        : `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) டெலிவரி மறுக்கப்பட்டது. மீண்டும் டெலிவரி வேண்டுமா அல்லது ரத்து (RTO) செய்ய வேண்டுமா?`;
    }
    return notOrdered
      ? `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). The courier noted that this order was not recognized. Could you please confirm if you placed this order (or a family member did), or would you like us to return/cancel it (RTO)?`
      : `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). Our courier noted the delivery was refused. Would you like to schedule another attempt or confirm cancellation (RTO)?`;
  }

  if (reasonCode === "CUSTOMER_NOT_REACHABLE" || reasonCode === "FUTURE_DELIVERY_REQUESTED") {
    if (lang === "hi") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी आज पूरी नहीं हो पाई। क्या आप दोबारा डिलीवरी चाहते हैं? कृपया पसंदीदा तारीख (${datesPreview}) और समय (सुबह/दोपहर/शाम) बताएं। बंद करने के लिए STOP लिखें।`;
    }
    if (lang === "hinglish") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) ka delivery attempt unsuccessful raha. Kya aap naya delivery attempt schedule karna chahte hain? Kripya date (${datesPreview}) aur slot (morning/afternoon/evening) batayein. Band karne ke liye STOP likhein.`;
    }
    if (lang === "ta") {
      return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) டெலிவரி முயற்சி தோல்வியடைந்தது. மீண்டும் டெலிவரி வேண்டுமா? தயவுசெய்து தேதி (${datesPreview}) மற்றும் நேரம் (காலை/மதியம்/மாலை) தெரிவிக்கவும். நிறுத்த STOP என அனுப்பவும்.`;
    }
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). We couldn't complete your delivery on the last attempt. Would you like to schedule a re-attempt? Please share a preferred date (${datesPreview}) and slot (morning, afternoon, or evening). Reply STOP to opt out.`;
  }

  // Generic/Other NDR reason - ask a relevant clarification referencing actual reason.
  const readableReason = reasonCode.replace(/_/g, " ").toLowerCase();
  if (lang === "hi") {
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) की डिलीवरी '${readableReason}' के कारण नहीं हो सकी। कृपया बताएं कि क्या आप नया समय चुनना चाहते हैं, पता अपडेट करना चाहते हैं, या ऑर्डर रद्द करना चाहते हैं?`;
  }
  if (lang === "hinglish") {
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) '${readableReason}' ki wajah se deliver nahi ho paya. Kripya batayein - kya aap reschedule, address update, online payment, ya cancel karna chahte hain?`;
  }
  if (lang === "ta") {
    return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}) '${readableReason}' காரணமாக டெலிவரி செய்யப்படவில்லை. புதிய தேதி, முகவரி மாற்றம் அல்லது ரத்து எது வேண்டும் என்று கூறவும்.`;
  }
  return `${greet} ${brandName}${itemSuffix} (AWB: ${awb}). Your delivery could not be completed (${readableReason}${courierRemark ? `: ${courierRemark}` : ""}). Could you let us know what went wrong and whether you'd like to reschedule, update your address, pay online, or cancel?`;
}

export const templates = {
  askSlot(lang: SupportedLanguage, validDates: string[], hadDate?: string | null, hadSlot?: DeliverySlot | null): string {
    const dates = validDates.map(formatDateReadable).join(", ");
    if (lang === "hi") {
      if (hadDate && !hadSlot) return `${formatDateReadable(hadDate)} के लिए कौन सा समय सही रहेगा, सुबह, दोपहर या शाम?`;
      if (hadSlot && !hadDate) return `${slotLabel(lang, hadSlot)} स्लॉट ठीक है। कृपया तारीख चुनें (रविवार छोड़कर): ${dates}।`;
      return `कृपया डिलीवरी के लिए अपनी पसंदीदा तारीख (${dates}) और समय (सुबह/दोपहर/शाम) बताएं।`;
    }
    if (lang === "hinglish") {
      if (hadDate && !hadSlot) return `${formatDateReadable(hadDate)} ke liye kaunsa slot theek rahega - subah (morning), dopahar (afternoon), ya shaam (evening)?`;
      if (hadSlot && !hadDate) return `${slotLabel(lang, hadSlot)} noted! Kripya date batayein (Sunday chhodkar): ${dates}.`;
      return `Kripya preferred delivery date (${dates}) aur slot (morning/afternoon/evening) batayein.`;
    }
    if (lang === "ta") {
      if (hadDate && !hadSlot) return `${formatDateReadable(hadDate)} அன்று எந்த நேரம் வசதியாக இருக்கும் - காலை, மதியம் அல்லது மாலை?`;
      if (hadSlot && !hadDate) return `${slotLabel(lang, hadSlot)} சரி. தயவுசெய்து தேதி கூறுங்கள் (ஞாயிறு தவிர): ${dates}.`;
      return `தயவுசெய்து டெலிவரி தேதி (${dates}) மற்றும் நேரம் (காலை/மதியம்/மாலை) தெரிவிக்கவும்.`;
    }
    if (hadDate && !hadSlot) return `Got it for ${formatDateReadable(hadDate)}. Which slot works best: morning, afternoon, or evening?`;
    if (hadSlot && !hadDate) return `${slotLabel(lang, hadSlot)} works. Please pick a valid date (no Sundays): ${dates}.`;
    return `Please share your preferred delivery date (${dates}) and time slot (morning, afternoon, or evening).`;
  },

  rejectSundayOrRange(lang: SupportedLanguage, requestedDate: string, validDates: string[], isSun: boolean): string {
    const options = validDates.map(formatDateReadable).join(", ");
    if (lang === "hi") {
      return isSun
        ? `क्षमा करें, रविवार (${formatDateReadable(requestedDate)}) को डिलीवरी नहीं होती। कृपया इन तारीखों में से चुनें: ${options}।`
        : `क्षमा करें, ${formatDateReadable(requestedDate)} के लिए डिलीवरी शेड्यूल नहीं हो सकती (केवल आज से 3 दिनों के अंदर, रविवार छोड़कर)। कृपया इनमें से चुनें: ${options}।`;
    }
    if (lang === "hinglish") {
      return isSun
        ? `Sorry, Sunday (${formatDateReadable(requestedDate)}) ko delivery nahi hoti. Kripya in valid dates mein se choose karein: ${options}.`
        : `Sorry, ${formatDateReadable(requestedDate)} available nahi hai (sirf aaj se 3 din tak, Sunday chhodkar). Kripya in dates mein se batayein: ${options}.`;
    }
    if (lang === "ta") {
      return isSun
        ? `மன்னிக்கவும், ஞாயிற்றுக்கிழமை (${formatDateReadable(requestedDate)}) டெலிவரி இல்லை. தயவுசெய்து இந்த தேதிகளில் ஒன்றை தேர்ந்தெடுக்கவும்: ${options}.`
        : `மன்னிக்கவும், ${formatDateReadable(requestedDate)} தேதியில் டெலிவரி செய்ய முடியாது. தயவுசெய்து இந்த தேதிகளில் ஒன்றை தேர்ந்தெடுக்கவும்: ${options}.`;
    }
    return isSun
      ? `Sorry, deliveries are not available on Sundays (${formatDateReadable(requestedDate)}). Please choose one of these available dates: ${options}.`
      : `Sorry, re-attempts can only be scheduled from today up to 3 days ahead (excluding Sundays). Please choose from: ${options}.`;
  },

  askMissingAddressFields(lang: SupportedLanguage, missing: string[]): string {
    if (lang === "hi") {
      const m = missing.join(", ");
      return `कृपया पूरा पता अपडेट करने के लिए यह जानकारी दें: ${m}।`;
    }
    if (lang === "hinglish") {
      const m = missing.join(", ");
      return `Address update karne ke liye kripya yeh details share karein: ${m}.`;
    }
    if (lang === "ta") {
      const m = missing.join(", ");
      return `முகவரியை புதுப்பிக்க தயவுசெய்து இவற்றை அனுப்புங்கள்: ${m}.`;
    }
    return `To update your address, please share the missing details: ${missing.join(", ")}.`;
  },

  invalidPincode(lang: SupportedLanguage, pincode: string): string {
    if (lang === "hi") return `पिनकोड "${pincode}" मान्य नहीं है। कृपया सही 6 अंकों का भारतीय पिनकोड भेजें।`;
    if (lang === "hinglish") return `Pincode "${pincode}" valid nahi hai (6 digits hona chahiye). Kripya sahi 6-digit pincode batayein.`;
    if (lang === "ta") return `பின்கோடு "${pincode}" செல்லுபடியாகாது. தயவுசெய்து சரியான 6 இலக்க பின்கோடை அனுப்பவும்.`;
    return `The pincode "${pincode}" is invalid. Please provide a valid 6-digit Indian pincode.`;
  },

  unserviceablePincode(lang: SupportedLanguage, pincode: string): string {
    if (lang === "hi") return `क्षमा करें, पिनकोड ${pincode} अभी हमारे डिलीवरी क्षेत्र में सेवा योग्य नहीं है। कृपया कोई दूसरा पिनकोड बताएं या ऑर्डर रद्द (RTO) करने का विकल्प चुनें।`;
    if (lang === "hinglish") return `Sorry, pincode ${pincode} abhi serviceable nahi hai. Kripya koi dusra serviceable pincode batayein ya RTO (cancel) confirm karein.`;
    if (lang === "ta") return `மன்னிக்கவும், பின்கோடு ${pincode} தற்போது சேவையில் இல்லை. வேறு பின்கோடு வழங்கவும் அல்லது ரத்து (RTO) செய்யலாம்.`;
    return `Sorry, pincode ${pincode} is currently not serviceable by Dellivery. Please share an alternate serviceable pincode or let us know if you'd like to cancel (RTO).`;
  },

  confirmReattempt(lang: SupportedLanguage, dateStr: string, slot: DeliverySlot): string {
    const d = formatDateReadable(dateStr);
    const s = slotLabel(lang, slot);
    if (lang === "hi") return `क्या मैं ${d} (${s}) के लिए आपकी डिलीवरी दोबारा शेड्यूल कर दूँ? पुष्टि करने के लिए "हाँ, सही है" लिखें।`;
    if (lang === "hinglish") return `Kya main ${d} (${s}) ke liye delivery reschedule confirm kar doon? Confirm karne ke liye "Haan sahi hai" likhein.`;
    if (lang === "ta") return `${d} (${s}) அன்று மீண்டும் டெலிவரி பதிவு செய்யவா? உறுதிப்படுத்த "ஆம், சரி" என அனுப்பவும்.`;
    return `Please confirm: should I schedule your delivery re-attempt for ${d} (${s})? Reply "Yes, correct" to confirm.`;
  },

  confirmAddress(lang: SupportedLanguage, line1: string, landmark: string, city: string, pincode: string, serviceable: boolean | null): string {
    const svcNote =
      serviceable === null
        ? lang === "hi"
          ? " (पिनकोड सेवा जांच अभी उपलब्ध नहीं थी)"
          : lang === "hinglish"
            ? " (pincode serviceability verify nahi ho saki)"
            : lang === "ta"
              ? " (பின்கோடு சேவை சரிபார்ப்பு கிடைக்கவில்லை)"
              : " (note: live pincode serviceability could not be verified)"
        : "";
    if (lang === "hi") return `कृपया इस नए पते की पुष्टि करें: ${line1}, लैंडमार्क: ${landmark}, ${city} - ${pincode}${svcNote}। सही होने पर "हाँ, सही है" लिखें।`;
    if (lang === "hinglish") return `Kripya naya address confirm karein: ${line1}, Landmark: ${landmark}, ${city} - ${pincode}${svcNote}. Sahi hai to "Haan sahi hai" likhein.`;
    if (lang === "ta") return `புதிய முகவரியை உறுதிப்படுத்தவும்: ${line1}, அடையாளம்: ${landmark}, ${city} - ${pincode}${svcNote}. சரியென்றால் "ஆம், சரி" என அனுப்பவும்.`;
    return `Please confirm your updated delivery address: ${line1}, Landmark: ${landmark}, ${city} - ${pincode}${svcNote}. Reply "Yes, correct" to confirm.`;
  },

  confirmPrepaid(lang: SupportedLanguage, codAmount: number): string {
    const amt = codAmount ? ` ₹${codAmount}` : "";
    if (lang === "hi") return `क्या आप इस ऑर्डर${amt} का भुगतान ऑनलाइन (Prepaid/UPI) करना चाहते हैं? मैं पेमेंट लिंक भेज दूँगा। पुष्टि करने के लिए "हाँ, सही है" लिखें।`;
    if (lang === "hinglish") return `Kya aap is order${amt} ko online prepaid (UPI) mein switch karna chahte hain? Confirm hone par main payment link bhej dunga. "Haan sahi hai" likhein.`;
    if (lang === "ta") return `இந்த ஆர்டருக்கு${amt} ஆன்லைன் (Prepaid/UPI) கட்டண இணைப்பை அனுப்பவா? உறுதிப்படுத்த "ஆம், சரி" என அனுப்பவும்.`;
    return `Please confirm: would you like to switch this order${amt} to prepaid online payment so we can send you a payment link? Reply "Yes, correct" to confirm.`;
  },

  confirmRto(lang: SupportedLanguage): string {
    if (lang === "hi") return `कृपया पुष्टि करें: क्या आप वाकई इस ऑर्डर को रद्द करके वापस भेजना (RTO) चाहते हैं? पुष्टि करने के लिए "हाँ, सही है" लिखें।`;
    if (lang === "hinglish") return `Kripya confirm karein: kya aap is order ko cancel karke return (RTO) karna chahte hain? Confirm karne ke liye "Haan sahi hai" likhein.`;
    if (lang === "ta") return `தயவுசெய்து உறுதிப்படுத்தவும்: இந்த ஆர்டரை ரத்து செய்து திருப்பி அனுப்ப (RTO) வேண்டுமா? உறுதிப்படுத்த "ஆம், சரி" என அனுப்பவும்.`;
    return `Please confirm: would you like us to cancel this order and initiate Return to Origin (RTO)? Reply "Yes, correct" to confirm.`;
  },

  successReattempt(lang: SupportedLanguage, dateStr: string, slot: DeliverySlot): string {
    const d = formatDateReadable(dateStr);
    const s = slotLabel(lang, slot);
    if (lang === "hi") return `धन्यवाद! आपकी डिलीवरी ${d} (${s}) के लिए सफलतापूर्वक शेड्यूल हो गई है।`;
    if (lang === "hinglish") return `Done! Aapki delivery ${d} (${s}) ke liye successfully schedule ho gayi hai.`;
    if (lang === "ta") return `நன்றி! உங்கள் டெலிவரி ${d} (${s}) அன்று வெற்றிகரமாக பதிவு செய்யப்பட்டது.`;
    return `Confirmed! Your delivery re-attempt has been scheduled for ${d} (${s}).`;
  },

  successAddress(lang: SupportedLanguage, line1: string, landmark: string, pincode: string): string {
    if (lang === "hi") return `धन्यवाद! आपका पता सफलतापूर्वक अपडेट हो गया है: ${line1}, ${landmark}, ${pincode}।`;
    if (lang === "hinglish") return `Done! Aapka address update ho gaya hai: ${line1}, Landmark: ${landmark}, ${pincode}.`;
    if (lang === "ta") return `நன்றி! உங்கள் முகவரி வெற்றிகரமாக புதுப்பிக்கப்பட்டது: ${line1}, ${landmark}, ${pincode}.`;
    return `Confirmed! Your delivery address has been updated to: ${line1}, Landmark: ${landmark}, ${pincode}.`;
  },

  successPrepaid(lang: SupportedLanguage, paymentLink: string | null): string {
    const linkPart = paymentLink ? ` ${paymentLink}` : "";
    if (lang === "hi") return `आपका ऑर्डर प्रीपेड के लिए अपडेट हो गया है। कृपया इस लिंक से भुगतान करें:${linkPart}`;
    if (lang === "hinglish") return `Done! Online payment link generate ho gaya hai. Kripya yahan se pay karein:${linkPart}`;
    if (lang === "ta") return `உங்கள் ஆர்டர் ஆன்லைன் கட்டணத்திற்கு மாற்றப்பட்டது. இந்த இணைப்பில் செலுத்தவும்:${linkPart}`;
    return `Confirmed! Your shipment has been switched to prepaid. Please complete payment using this link:${linkPart}`;
  },

  successRto(lang: SupportedLanguage): string {
    if (lang === "hi") return `आपका अनुरोध दर्ज कर लिया गया है और इस शिपमेंट को रद्द/वापसी (RTO) के लिए अपडेट कर दिया गया है।`;
    if (lang === "hinglish") return `Aapka cancellation confirm ho gaya hai aur shipment RTO ke liye mark kar diya gaya hai. Dhanyavaad.`;
    if (lang === "ta") return `உங்கள் ரத்து கோரிக்கை ஏற்கப்பட்டது. இந்த ஆர்டர் திருப்பி அனுப்புவதற்கு (RTO) பதிவு செய்யப்பட்டது.`;
    return `Understood. Your shipment has been marked for cancellation / Return to Origin (RTO). Thank you for letting us know.`;
  },

  tmsFailure(lang: SupportedLanguage): string {
    if (lang === "hi") return `क्षमा करें, अभी हमारे डिलीवरी सिस्टम में तकनीकी समस्या के कारण यह अपडेट पूरा नहीं हो सका। मैंने आपकी जानकारी हमारी सहायता टीम को भेज दी है, कृपया चिंता न करें।`;
    if (lang === "hinglish") return `Sorry, technical issue ki wajah se abhi TMS update confirm nahi ho paya. Maine aapka case hamari ops team ko flag kar diya hai, woh jaldi aapse contact karenge.`;
    if (lang === "ta") return `மன்னிக்கவும், தொழில்நுட்ப கோளாறு காரணமாக இந்த மாற்றத்தை இப்போது உறுதி செய்ய முடியவில்லை. எங்கள் ஆதரவு குழு இதை சரிபார்த்து உதவும்.`;
    return `Sorry, I couldn't confirm this update with our delivery system right now due to a technical issue. I have flagged this for our operations team to complete manually - no duplicate action will be taken.`;
  },

  optOut(lang: SupportedLanguage): string {
    if (lang === "hi") return `आपकी इच्छा का सम्मान करते हुए, हमने आपको ऑप्ट-आउट कर दिया है। आपको अब और स्वचालित संदेश नहीं भेजे जाएंगे।`;
    if (lang === "hinglish") return `Aapko opt-out kar diya gaya hai. Ab aapko koi aur automated message nahi bheja jayega.`;
    if (lang === "ta") return `நீங்கள் தானியங்கி செய்திகளிலிருந்து நீக்கப்பட்டீர்கள். இனி செய்திகள் அனுப்பப்படாது.`;
    return `You have been opted out. We will not send you any further automated messages regarding this shipment.`;
  },

  abusePoliteClose(lang: SupportedLanguage): string {
    if (lang === "hi") return `असुविधा के लिए हम क्षमा चाहते हैं। मैं यह बातचीत यहीं समाप्त कर रहा हूँ; किसी भी सहायता के लिए आप हमारी सपोर्ट टीम (ops desk) से संपर्क कर सकते हैं। मैंने इस केस को समीक्षा के लिए टीम को भेज दिया है।`;
    if (lang === "hinglish") return `Asuvidha ke liye sorry. Main is conversation ko yahin close kar raha hoon. Kisi bhi help ke liye hamari ops support team se sampark kar sakte hain - maine aapka case team ko flag kar diya hai.`;
    if (lang === "ta") return `ஏற்பட்ட சிரமத்திற்கு மன்னிக்கவும். இந்த உரையாடலை இத்துடன் முடித்துக் கொள்கிறேன். உதவிக்கு எங்கள் ஆதரவு குழுவை (ops team) தொடர்பு கொள்ளலாம்.`;
    return `I'm sorry for the frustration. I'm closing this automated chat politely without making any changes to your order. If you'd like assistance, our operations support team is happy to help - I've flagged this case for human review.`;
  },

  noPromise(lang: SupportedLanguage): string {
    if (lang === "hi") return `मैं छूट (discount), रिफंड या मुफ़्त डिलीवरी का वादा नहीं कर सकता। हालाँकि, मैं आपकी डिलीवरी को दोबारा शेड्यूल करने, ऑनलाइन पेमेंट लिंक देने, या ऑर्डर रद्द/वापसी (RTO) करने में मदद कर सकता हूँ।`;
    if (lang === "hinglish") return `Sorry, main discount, refund ya free delivery offer/promise nahi kar sakta. Agar aap chahein toh main delivery reschedule kar sakta hoon ya order return (RTO) mark kar sakta hoon.`;
    if (lang === "ta") return `மன்னிக்கவும், என்னால் தள்ளுபடி (discount), பணம் திரும்பப் பெறுதல் (refund) அல்லது இலவச டெலிவரி வழங்க முடியாது. மீண்டும் டெலிவரி பதிவு செய்யவோ அல்லது ரத்து (RTO) செய்யவோ உதவ முடியும்.`;
    return `I cannot promise or offer any discount, refund, or free delivery. However, I can help schedule a new delivery attempt, update your address, send a prepaid link, or cancel/return (RTO) the shipment - let me know which you prefer.`;
  },

  redirect(lang: SupportedLanguage): string {
    if (lang === "hi") return `मैं केवल आपकी Dellivery शिपमेंट डिलीवरी में मदद कर सकता हूँ। कृपया बताएं, क्या आप डिलीवरी का समय बदलना, पता अपडेट करना, या ऑर्डर रद्द करना चाहते हैं?`;
    if (lang === "hinglish") return `Main sirf aapki delivery ke baare mein help kar sakta hoon. Kripya batayein - kya aap delivery reschedule, address update, online payment, ya cancel karna chahte hain?`;
    if (lang === "ta") return `நான் உங்கள் டெலிவரி குறித்து மட்டுமே உதவ முடியும். புதிய தேதி, முகவரி மாற்றம் அல்லது ரத்து, எது தேவை என்று சொல்லுங்கள்.`;
    return `I can only help with your Dellivery shipment delivery. Would you like to schedule a re-attempt, update your address, pay online, or cancel the order?`;
  },

  reminder(lang: SupportedLanguage, awb: string, brandName: string): string {
    if (lang === "hi") return `एक विनम्र रिमाइंडर: आपके ${brandName} ऑर्डर (AWB: ${awb}) की डिलीवरी आपके जवाब की प्रतीक्षा में है। कृपया नया समय या पता बताएं, या बंद करने के लिए STOP लिखें।`;
    if (lang === "hinglish") return `Gentle reminder: aapke ${brandName} order (AWB: ${awb}) ke liye humein aapka reply nahi mila. Kripya apni preference batayein taaki hum delivery arrange kar sakein, ya STOP likhein.`;
    if (lang === "ta") return `சிறிய நினைவூட்டல்: உங்கள் ${brandName} ஆர்டர் (AWB: ${awb}) குறித்து பதில் தேவை. டெலிவரி தேதி அல்லது முகவரியை தெரிவிக்கவும்; நிறுத்த STOP என அனுப்பவும்.`;
    return `Gentle reminder: we haven't heard back about your ${brandName} shipment (AWB: ${awb}). Please reply with your preferred delivery option so we can assist you before the order returns, or reply STOP to opt out.`;
  },

  brandActionDisabled(lang: SupportedLanguage, actionType: string): string {
    if (lang === "hi") return `क्षमा करें, इस ब्रांड के लिए ${actionType} की अनुमति स्वचालित चैट में नहीं है। मैंने आपका केस हमारी सहायता टीम को भेज दिया है।`;
    if (lang === "hinglish") return `Sorry, is brand ke liye ${actionType} automated chat se allowed nahi hai. Maine ops team ko hand off kar diya hai.`;
    if (lang === "ta") return `மன்னிக்கவும், இந்த பிராண்டிற்கு ${actionType} தானியங்கி சேவையில் அனுமதிக்கப்படவில்லை. எங்கள் ஆதரவு குழு உதவும்.`;
    return `Sorry, ${actionType} is not enabled for automated chat on this brand. I've escalated your request to our operations desk to assist you.`;
  },

  deniedOrAskAgain(lang: SupportedLanguage): string {
    if (lang === "hi") return `कोई बात नहीं, मैंने कोई बदलाव नहीं किया है। कृपया अपनी सही जानकारी (तारीख/समय या पूरा पता) दोबारा बताएं।`;
    if (lang === "hinglish") return `Koi baat nahi, maine koi change nahi kiya. Kripya apni updated preference (date/slot ya address) batayein.`;
    if (lang === "ta") return `பரவாயில்லை, எந்த மாற்றமும் செய்யவில்லை. தயவுசெய்து சரியான விவரங்களை மீண்டும் தெரிவிக்கவும்.`;
    return `No problem - I haven't made any change yet. Please share your preferred date/slot, updated address, or let me know how you'd like to proceed.`;
  },
};
