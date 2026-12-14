export const SITE = {
  name: "TextSwap",
  tagline: "Edit text in image.",
  description:
    "TextSwap matches the font, color, layout and perspective of text in your menu, poster or flyer, so you can change the words without Photoshop.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  contactEmail: "support@textswap.example",
} as const;

export const CREDITS_PER_EDIT = 20;

/** Placeholder pricing: confirm against real model cost before launch. */
export const PLANS = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    note: "1 edit when you sign up. No card.",
    features: ["20 credits to start", "Uploads up to 3 MB", "PNG, JPG, WebP"],
    highlighted: false,
  },
  {
    id: "starter",
    name: "Starter",
    price: "$4.99",
    note: "One-time. 100 credits = 5 edits.",
    features: ["Uploads up to 10 MB", "HD and Full HD export", "Credits never expire"],
    highlighted: true,
  },
  {
    id: "studio",
    name: "Studio",
    price: "$19.99",
    note: "One-time. 500 credits = 25 edits.",
    features: ["Uploads up to 10 MB", "HD, Full HD and 4K export", "Credits never expire"],
    highlighted: false,
  },
] as const;

export const FAQ = [
  {
    q: "Which files can I upload?",
    a: "PNG, JPG and WebP. Free accounts can upload up to 3 MB. Paid accounts can upload up to 10 MB.",
  },
  {
    q: "Will the new text really match the old font?",
    a: "TextSwap detects the font, weight, color, spacing and perspective, then matches it to the closest bundled or Google font. If the match is weak, we say so and mark it as approximate. You can always override it.",
  },
  {
    q: "What if my new text is longer than the old text?",
    a: "It wraps to the box width first. If it still does not fit, the size shrinks slightly (never below 85%), then the area grows downward if there is empty space. If it would hit something else, we warn you and suggest shorter text.",
  },
  {
    q: "Do you keep my images?",
    a: "Your original is deleted from our storage after the edit is processed. Your finished edit stays in your account so you can download it again.",
  },
  {
    q: "What can't I edit?",
    a: "Official documents such as certificates, diplomas, transcripts, ID cards, passports, licenses, receipts, invoices, bank statements and contracts. TextSwap is for your own menus, posters, flyers and ads. Every result is labeled as AI-edited.",
  },
  {
    q: "What happens if an edit fails?",
    a: "Credits are refunded automatically. If the result does not match the text you asked for after two retries, you are not charged.",
  },
  {
    q: "Is this a subscription?",
    a: "No. Credit packs are a one-time payment. Nothing renews.",
  },
] as const;
