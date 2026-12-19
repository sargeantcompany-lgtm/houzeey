// Guide pages and FAQ (FINDABLE-LISTINGS-BRIEF section 7).
// Plain data plus string helpers, with no React, so the website server (web-server.js)
// can import it too and send these pages as full HTML to Google and AI assistants.
//
// DRAFTS: a page with approved: false is only shown to admins, with a DRAFT banner,
// is marked noindex, and is left out of the sitemap and llms.txt.
// When Adam approves a page's wording, set approved: true and update `updated`.
// Only describe features that work in Houzeey today. Facts only, no promises.
//
// Links inside text use [words](/path).

export const GUIDE_PAGES = [
  {
    path: '/sell-my-own-home',
    kind: 'howto',
    approved: false,
    checkBy: 'Adam',
    updated: '19 December 2026',
    title: 'How do I sell my own home in Australia without an agent?',
    description: 'How selling your own home works in Australia, step by step: price, solicitor, listing, buyers, offers and settlement.',
    answer: [
      'You can sell your own home in every Australian state without a real estate agent. You set the price, show buyers through and agree the offer yourself, and a solicitor or conveyancer prepares the contract and handles settlement.',
    ],
    steps: [
      { name: 'Work out your price', text: 'Look at what similar homes nearby have sold for recently. An independent valuation gives you a figure to show buyers. See [how to price your home](/how-to-price-your-home).' },
      { name: 'Choose a solicitor or conveyancer', text: 'They prepare the contract and any disclosure documents your state requires. On Houzeey you can add one when you list or later, by picking from Houzeey’s list or adding your own. You need one before you can accept an offer.' },
      { name: 'Verify your identity', text: 'Scan your passport or driver’s licence and take a selfie. It takes about two minutes and is done by our verification partner, Didit. Your home is only shown publicly once you are verified.' },
      { name: 'List your home', text: 'The listing form has five steps: address and details, photos and video, price, your solicitor, and review. Your home goes live when you publish it. Listing is free and there is no commission.' },
      { name: 'Let buyers find it', text: 'Your home gets its own page that Google can find, and a listing code buyers can search for. You choose whether to show your house number. Buyers who saved a search that matches your home are told when it is listed.' },
      { name: 'Meet buyers who are ready', text: 'Before a buyer can register interest, they verify their identity with Didit and answer the standard questions: is their finance approved, can they settle in 30, 60 or 90 days, and do they need to sell first. You can add up to five questions of your own. Buyers request an inspection time and you choose whether to confirm it. You can also invite buyers to a live open home on Zoom, Google Meet or YouTube, and add a replay link afterwards.' },
      { name: 'Agree an offer', text: 'Buyers make offers on Houzeey with the price, deposit, settlement date and any conditions. You can accept, decline or counter, and every step is saved with the date and time. See [how much commission you could save](/how-much-commission-will-i-save).' },
      { name: 'Hand over to the solicitors', text: 'When you accept an offer, both sides add their solicitor or conveyancer and Houzeey emails them the agreed terms. You can follow each step to settlement on a shared checklist. Nothing is legally binding until contracts are signed and exchanged.' },
    ],
    sections: [
      { heading: 'What does it cost?', paragraphs: [
        'Listing on Houzeey is free and there is no commission. You pay your own solicitor or conveyancer, and anything else you choose, such as a valuation or a photographer.',
      ] },
      { heading: 'Rules in your state', paragraphs: [
        'Each state has its own disclosure rules and cooling-off period. Read the [Queensland guide](/sell-my-own-home/queensland) and check the rules for your state with your solicitor or conveyancer.',
      ] },
    ],
  },
  {
    path: '/sell-my-own-home/queensland',
    kind: 'article',
    approved: false,
    checkBy: 'Adam and his solicitor',
    updated: '19 December 2026',
    title: 'What do I need to sell my own home in Queensland?',
    description: 'What a Queensland owner needs to sell privately: the Form 2 seller disclosure statement, certificates, contract, cooling-off and settlement.',
    answer: [
      'In Queensland, you must give the buyer a seller disclosure statement (Form 2) and the prescribed certificates before they sign the contract. Your solicitor or conveyancer prepares these and the contract of sale for you.',
    ],
    sections: [
      { heading: 'The seller disclosure statement', paragraphs: [
        'Since 1 August 2025, sellers in Queensland must give buyers a Form 2 seller disclosure statement before the contract is signed. It covers things like the title, easements, zoning, rates, pool safety and, for units and townhouses, body corporate details.',
        'It comes with prescribed certificates, such as a title search, the registered plan, and recent rates and water notices. If it is missing or wrong, the buyer may be able to end the contract before settlement.',
      ] },
      { heading: 'The contract', paragraphs: [
        'Your solicitor or conveyancer prepares the contract of sale and checks the disclosure statement with you. Agreeing an offer on Houzeey records the terms, but nothing is legally binding until the contract is signed.',
      ] },
      { heading: 'Cooling-off', paragraphs: [
        'Buyers in Queensland usually have a five business day cooling-off period after they receive the signed contract. A buyer who ends the contract during cooling-off may have to pay a small termination amount set by law.',
      ] },
      { heading: 'Other things to check', paragraphs: [
        'If your property has a pool, you need a pool safety certificate, or the right notice if you do not have one.',
        'Your home must have smoke alarms that meet Queensland’s current rules.',
        'The Australian Taxation Office requires a clearance certificate from Australian resident sellers, or the buyer must withhold part of the price. Ask your solicitor or conveyancer about this early.',
      ] },
      { heading: 'Selling on Houzeey in Queensland', paragraphs: [
        'You can list before you choose a solicitor or conveyancer, but you need one before you accept an offer. Engage them early so the disclosure statement is ready before buyers want to sign. Read the [step-by-step guide](/sell-my-own-home) to see how the rest works.',
      ] },
    ],
    note: 'General information only, not legal advice. Rules change, so confirm the current requirements with a Queensland solicitor or conveyancer.',
  },
  {
    path: '/how-much-commission-will-i-save',
    kind: 'calculator',
    approved: false,
    checkBy: 'Adam',
    updated: '19 December 2026',
    title: 'How much commission will I save by selling my own home?',
    description: 'Estimate the agent commission you would save by selling privately: your sale price times the commission rate you were quoted.',
    answer: [
      'Multiply your expected sale price by the commission rate an agent quoted you. Type both into the calculator below to see the estimate.',
    ],
    sections: [
      { heading: 'What the estimate leaves out', paragraphs: [
        'Agents often quote commission before GST, so tick the GST box if your quote does. Many agents also charge separately for marketing, which this estimate does not include.',
        'Selling yourself still has costs, such as your solicitor or conveyancer. Listing on Houzeey is free and there is no commission.',
      ] },
    ],
    note: 'This is an estimate only. Your real saving depends on the price you sell for and the fees you were quoted.',
  },
  {
    path: '/how-to-price-your-home',
    kind: 'article',
    approved: false,
    checkBy: 'Adam',
    updated: '19 December 2026',
    title: 'How do I work out the right price for my home?',
    description: 'How to price your home when you sell it yourself: comparable sales, adjusting for differences, valuations and showing the price.',
    answer: [
      'Look at what similar homes near you have sold for in the last three to six months, then adjust for differences in size, condition and features. An independent valuation gives you a figure you can show buyers.',
    ],
    sections: [
      { heading: 'Find comparable sales', paragraphs: [
        'Look for homes that sold recently in your suburb with the same number of bedrooms and a similar land size, parking and condition. Sold prices matter more than asking prices.',
      ] },
      { heading: 'Adjust for the differences', paragraphs: [
        'If your home has something the others did not, such as a renovated kitchen, a pool or a bigger block, it may be worth more. If it needs work, it may be worth less.',
      ] },
      { heading: 'Get an independent valuation', paragraphs: [
        'A registered valuer inspects your home and gives you a written figure. It costs a fee, and it gives you something objective to point to when you talk to buyers.',
      ] },
      { heading: 'Choose how to show your price', paragraphs: [
        'On Houzeey you can show a fixed price, a price range, or ask buyers to contact you. You can change it later from My listings.',
      ] },
      { heading: 'Watch the first few weeks', paragraphs: [
        'Well-priced homes usually attract the most interest soon after they are listed. If buyers are watching your video but few register interest or make offers, your price may be too high.',
      ] },
    ],
  },
  {
    path: '/faq',
    kind: 'faq',
    approved: false,
    checkBy: 'Adam (replace with the wording from your doc, word for word)',
    updated: '19 December 2026',
    title: 'Questions owners ask about selling on Houzeey',
    description: 'Answers to the questions owners ask about selling their home on Houzeey: listing, buyers, inspections, offers, costs and privacy.',
    answer: [
      'Houzeey lets you sell your home yourself, with no agent and no commission. Here are the questions owners ask most.',
    ],
    faqs: [
      { q: 'What is Houzeey?', a: 'Houzeey is an Australian website and app where owners list and sell their own homes, without an agent. Buyers find your home, watch your video tour, register their interest and make offers on Houzeey.' },
      { q: 'Why sell without an agent?', a: 'You keep the commission, you set the price, and you talk to buyers directly. A solicitor or conveyancer still prepares the contract and handles settlement.' },
      { q: 'Are the buyers real?', a: 'Every buyer verifies their identity with our verification partner, Didit, before they can register interest in your home. Sellers are verified too, so buyers know your listing is real.' },
      { q: 'Do I need a solicitor?', a: 'Yes, but not straight away. You can list your home first and add your solicitor or conveyancer later, by picking from Houzeey’s list or adding your own. You need one before you can accept an offer.' },
      { q: 'How easy is it to list?', a: 'Verify your identity, which takes about two minutes. Then the listing form walks you through five steps: address and details, photos and video, price, your solicitor, and review. Your home goes live when you publish it.' },
      { q: 'How do inspections work?', a: 'Buyers watch your video tour, then register their interest and answer the standard questions about finance, settlement and whether they need to sell first, plus up to five questions of your own. They request an inspection time and you choose whether to confirm it. You can also invite buyers to a live open home on Zoom, Google Meet or YouTube.' },
      { q: 'What happens when I accept an offer?', a: 'You and the buyer each add your solicitor or conveyancer, and Houzeey emails them the agreed terms. You can follow each step to settlement on a shared checklist. Nothing is legally binding until contracts are signed and exchanged.' },
      { q: 'How do I negotiate with buyers?', a: 'Buyers make offers on Houzeey with the price, deposit, settlement date and any conditions. You can accept, decline or counter, and every step is saved with the date and time. You can download a letter of offer as a PDF.' },
      { q: 'What does it cost?', a: 'Listing on Houzeey is free and there is no commission. You pay your own solicitor or conveyancer.' },
      { q: 'Where do I get help?', a: 'Go to the [Support](/support) page to read common questions, send us a request and follow its progress. The [Guides](/guides) page has step-by-step help on pricing, open homes, negotiating and contracts.' },
      { q: 'What information do you keep about me?', a: 'We keep your verified name and contact details, and what you add in the app, such as your listing, buyer profile, messages and offers. Your ID documents and selfie stay with Didit; we only keep whether your check passed. Read our [Privacy Policy](/privacy).' },
    ],
  },
]

export const findGuide = path => GUIDE_PAGES.find(g => g.path === String(path || '').replace(/\/$/, ''))
export const publishedGuides = () => GUIDE_PAGES.filter(g => g.approved)

// Splits "see [the guide](/x)" into text and link parts.
export function textParts(text) {
  const out = []
  const re = /\[([^\]]+)\]\((\/[^)\s]*)\)/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ text: m[1], href: m[2] })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

export const plainText = text => textParts(text).map(p => p.text).join('')

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const richHtml = text => textParts(text).map(p => (p.href ? `<a href="${esc(p.href)}">${esc(p.text)}</a>` : esc(p.text))).join('')

// The page as plain HTML, for crawlers. React replaces it when the app starts.
export function guideHtml(g) {
  const parts = [`<main class="guide-ssr"><h1>${esc(g.title)}</h1>`, `<p><small>Last updated ${esc(g.updated)}</small></p>`]
  for (const p of g.answer) parts.push(`<p>${richHtml(p)}</p>`)
  if (g.steps) parts.push('<ol>' + g.steps.map(s => `<li><h2>${esc(s.name)}</h2><p>${richHtml(s.text)}</p></li>`).join('') + '</ol>')
  if (g.faqs) parts.push(g.faqs.map(f => `<h2>${esc(f.q)}</h2><p>${richHtml(f.a)}</p>`).join(''))
  for (const s of g.sections || []) parts.push(`<h2>${esc(s.heading)}</h2>` + s.paragraphs.map(p => `<p>${richHtml(p)}</p>`).join(''))
  if (g.note) parts.push(`<p><em>${esc(g.note)}</em></p>`)
  parts.push('</main>')
  return parts.join('')
}

// Structured data: FAQPage for the FAQ, HowTo for the step-by-step guide, Article for the rest.
export function guideJsonLd(g, site) {
  const url = `${site}${g.path}`
  if (g.kind === 'faq') {
    return { '@context': 'https://schema.org', '@type': 'FAQPage', url, mainEntity: g.faqs.map(f => ({
      '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: plainText(f.a) },
    })) }
  }
  if (g.kind === 'howto') {
    return { '@context': 'https://schema.org', '@type': 'HowTo', name: g.title, description: g.description, url,
      step: g.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: plainText(s.text) })) }
  }
  return { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, url,
    publisher: { '@type': 'Organization', name: 'Houzeey', url: site } }
}
