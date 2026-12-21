// Guide pages and FAQ (FINDABLE-LISTINGS-BRIEF section 7).
// Plain data plus string helpers, with no React, so the website server (web-server.js)
// can import it too and send these pages as full HTML to Google and AI assistants.
//
// DRAFTS: a page with approved: false is only shown to admins, with a DRAFT banner,
// is marked noindex, and is left out of the sitemap and llms.txt.
// When Adam approves a page's wording, set approved: true and update `updated`.
//
// HELD ITEMS: a step or question with `hold: 'reason'` is Adam's wording that doesn't
// match the site yet, or is waiting on his solicitor. Admins see it with the reason;
// the public page, Google's copy and the structured data leave it out until the hold
// is removed. Don't change Adam's wording to make it fit: tell him what's different.
//
// The FAQ and "How Houzeey works" steps are Adam's approved wording, word for word
// (HOUZEEY-HOW-IT-WORKS-AND-QA.md, December 2026).
//
// CONDITIONAL ANSWERS: a question with `needs: 'agentNetwork'` shows `a` only when that is true
// (at least 10 approved buyer's agents, from GET /api/growth/network); otherwise it shows `without`.
//
// Text: [words](/path) is a link, *words* is emphasis.
// A block of text is a string (one paragraph) or a list of paragraphs and { ol: [...] } lists.

const ID_HOLD = 'Not true yet: the ID photos people uploaded before Didit are still stored. Remove this hold once Adam has confirmed "delete now" and they are deleted.'
const REFERRAL_HOLD = 'Not true yet: Houzeey has no referral partners or advertisers and earns no referral fees (Settle Easy pays none). Release this once a paid partner is signed up.'

export const GUIDE_PAGES = [
  {
    path: '/sell-my-own-home',
    kind: 'howto',
    approved: false,
    checkBy: 'Adam',
    updated: '19 December 2026',
    title: 'How do I sell my own home in Australia without an agent?',
    description: 'How selling your own home with Houzeey works, step by step: ID check, listing, local ads, interested buyers, inspections, offers and handing over to your solicitor.',
    answer: [
      'Houzeey lets Australian owners sell their own home. The owner stays in control, buyers come to them, and their solicitor or conveyancer handles the legal side once an offer is accepted.',
    ],
    steps: [
      { name: 'Sign up', text: 'Download Houzeey and create a free account.' },
      { name: 'Verify your ID', hold: ID_HOLD,
        text: 'Your ID is checked by Didit, our identity verification partner. Houzeey doesn\'t keep your ID documents. Every seller is verified, so buyers know they\'re dealing with the real owner.' },
      { name: 'List your home', text: 'The listing wizard walks you through it: photos, a video tour and your home\'s details. Add your solicitor\'s details now or later, or choose a solicitor who handles owner sales from our list. Then publish.' },
      { name: 'Get seen locally', text: 'Every home is posted on Houzeey\'s social media pages. This happens for every listing, whether you share it or not.' },
      { name: 'Share to unlock more buyers (optional)', text: 'Share your listing and tag @houzeey with your listing code. Each share unlocks more reach:',
        list: [
          'Share 1: your home is sent to buyer\'s agents.',
          'Share 2: your home is featured in our weekly new-in-nearby-suburbs post.',
          'Share 3: your home is emailed to the Houzeey buyer database.',
        ] },
      { name: 'Buyers watch the video tour', text: 'Buyers look through your home on video first, any time, before anyone sets foot inside.' },
      { name: 'Buyers register their interest', text: 'A buyer who likes it taps "Register your interest", verifies their ID with Didit, and answers the standard questions: Is their finance approved? Are they ready to settle in 30, 60 or 90 days? Is their purchase subject to selling their own home? You can add your own questions too. You see a list of serious buyers, not tyre-kickers. Registering interest is not an offer and doesn\'t bind anyone.' },
      { name: 'Live open house or private inspection',
        text: 'You invite the interested buyers to a live open house: you walk through the home on camera at a set time, and buyers ask questions in the chat. You can add a replay afterwards. Buyers who want to see it in person request a private inspection time, and you choose whether to confirm it.' },
      { name: 'Offers and negotiating', text: 'Buyers make offers in the app. You accept, reject or send a counter-offer, all in writing, with no agent in the middle. Messages with buyers stay in the app, so you never have to hand out your mobile number. Once you accept an offer, everything after that is handled by solicitors.' },
      { name: 'Accept, and your solicitor takes over', text: 'Everything after you accept an offer is handled by the solicitor or conveyancer you appoint: the contract, the seller disclosure statement, ID checks, anti-money-laundering (AML) checks and the safety of the deal, with the buyer\'s deposit held in a trust account. A deal checklist in the app tracks everything through to settlement.' },
    ],
    sections: [
      { heading: 'What does it cost?', paragraphs: ['Houzeey is free to use.'] },
      { heading: 'Rules in your state', paragraphs: [
        'Each state has its own disclosure rules and cooling-off period. Read the [Queensland guide](/sell-my-own-home/queensland) and check the rules for your state with your solicitor or conveyancer.',
      ] },
    ],
  },
  {
    path: '/sell-my-own-home/queensland',
    kind: 'article',
    approved: true, // 21 December 2026: no solicitor, go ahead (Aslam). Rules checked against Queensland law as at today.
    checkBy: 'Adam',
    updated: '21 December 2026',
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
    approved: true, // Adam, 20 December 2026: every claim true today
    checkBy: 'Adam',
    updated: '20 December 2026',
    title: 'How much commission will I save by selling my own home?',
    description: 'Estimate the agent commission you would save by selling privately: your sale price times the commission rate you were quoted.',
    answer: [
      'Multiply your expected sale price by the commission rate an agent quoted you. Type both into the calculator below to see the estimate.',
    ],
    sections: [
      { heading: 'What the estimate leaves out', paragraphs: [
        'Agents often quote commission before GST, so tick the GST box if your quote does. Many agents also charge separately for marketing, which this estimate does not include.',
        'Selling yourself still has costs, such as your solicitor or conveyancer. Houzeey is free to use.',
      ] },
    ],
    note: 'This is an estimate only. Your real saving depends on the price you sell for and the fees you were quoted.',
  },
  {
    path: '/how-to-price-your-home',
    kind: 'article',
    approved: true, // Adam, 20 December 2026: every claim true today
    checkBy: 'Adam (wording from question 8 of his Q&A)',
    updated: '20 December 2026',
    title: 'How do I work out the right price for my home?',
    description: 'How to work out your asking price without giving your details to anyone: a free online estimate, its confidence level, recent nearby sales, homes for sale now, and a price range.',
    answer: [
      'Here\'s how to work it out, without giving your details to anyone:',
      { ol: [
        'Get an idea of your home\'s value with a free estimate site such as OnTheHouse. You don\'t need to give your name or number to see it. Check before you list, as some sites hide the estimate once a home is for sale.',
        'Check the estimate\'s confidence level. High confidence gives you a good starting range. Low confidence means there\'s less data near you, so lean more on the next steps.',
        'Look at homes like yours that sold nearby recently: same bedrooms, similar land and condition.',
        'Look at what\'s for sale now. That\'s your competition.',
        'Adjust for what the estimates can\'t see, like renovations, views or a pool.',
        'Set a price range, then let buyer interest on your listing help you check it.',
      ] },
      'For unusual or high-value homes, consider a registered valuer.',
    ],
    sections: [
      { heading: 'Choose how to show your price', paragraphs: [
        'On Houzeey you can show a fixed price, a price range, or ask buyers to contact you. You can change it later from My listings.',
      ] },
    ],
  },
  {
    path: '/faq',
    kind: 'faq',
    approved: false,
    checkBy: 'Adam. Question 4 is held until Houzeey has a paid referral partner',
    updated: '19 December 2026',
    title: 'Questions owners ask about selling on Houzeey',
    description: 'Answers to the questions owners ask first about selling their home on Houzeey: buyers, sharing, cost, listing, inspections, offers, price, legal and safety, help and ID checks.',
    answer: [
      'Houzeey lets Australian owners sell their own home. These are the questions homeowners ask first.',
    ],
    faqs: [
      { q: 'Will buyers see my home?',
        a: 'Yes. Every home is posted on Houzeey\'s social media pages. Our Buyer Smart Match system matches your home with buyers in our database who are looking for a home like yours, and Houzeey is linked to buyer\'s agents around the country.' },
      { q: 'Do I have to share it on social media?', a: 'No. Your home is still posted on Houzeey\'s social media pages. Sharing your listing and tagging @houzeey is optional, and each share unlocks more reach: share 1 sends it to buyer\'s agents, share 2 features it in our weekly new-in-nearby-suburbs post, and share 3 emails it to the Houzeey buyer database.' },
      { q: 'What does it cost?', a: 'Houzeey is free to use.' },
      { q: 'If it\'s free, how does Houzeey make money?', hold: REFERRAL_HOLD,
        a: 'Houzeey runs on modern technology, which keeps our costs low, so we don\'t charge you to sell. Instead, we earn a referral fee from trusted partners: conveyancers, removalists, mortgage brokers and advertisers. We only ever recommend them, and using them is always your choice.' },
      { q: 'How easy is it to list?', a: 'Verify your ID once with Didit, our ID verification partner, then the listing wizard walks you through it: photos, a video tour and your home\'s details. Add your solicitor\'s details now or later, or choose a solicitor who handles owner sales from our list. Then publish.' },
      { q: 'How do inspections work?', a: 'Anyone can watch your video tour. To register their interest in your home, buyers verify their ID with Didit, so every buyer who books an inspection or joins a live open house is ID-checked. Your buyers come qualified, with these questions already answered: Is their finance approved? Are they ready to settle in 30, 60 or 90 days? Is their purchase subject to selling their own home? These are the standard questions, but as the owner you can set other questions you\'d like answered before an inspection. When a buyer feels like the right fit, they request an inspection time and you choose whether to confirm it. You can also invite serious buyers to a live open house in the app, where they ask questions in the chat.' },
      { q: 'How do offers and negotiating work?', a: 'Buyers make offers in the app. You can accept, reject or send a counter-offer, all in writing, with no agent in the middle. Once you accept an offer, it goes to your solicitor, and a deal checklist tracks everything through to settlement.' },
      { q: 'Stuck on what price to ask?', a: [
        'Here\'s how to work it out, without giving your details to anyone:',
        { ol: [
          'Get an idea of your home\'s value with a free estimate site such as OnTheHouse. You don\'t need to give your name or number to see it. Check before you list, as some sites hide the estimate once a home is for sale.',
          'Check the estimate\'s confidence level. High confidence gives you a good starting range. Low confidence means there\'s less data near you, so lean more on the next steps.',
          'Look at homes like yours that sold nearby recently: same bedrooms, similar land and condition.',
          'Look at what\'s for sale now. That\'s your competition.',
          'Adjust for what the estimates can\'t see, like renovations, views or a pool.',
          'Set a price range, then let buyer interest on your listing help you check it.',
        ] },
        'For unusual or high-value homes, consider a registered valuer.',
      ] },
      { q: 'What about the contract, the legal side and my safety?', a: [
        '*The contract:* your solicitor or conveyancer handles it, just like any sale. Many already prepare the contract and the seller disclosure statement, so selling with Houzeey adds little or nothing to their work.',
        '*Your safety:* once an offer is accepted, your solicitor or conveyancer takes over. The buyer\'s deposit is held in a trust account, IDs are checked, and anti-money-laundering (AML) checks are done.',
      ] },
      { q: 'What if I get stuck?', a: 'Send a support ticket in the app and we\'ll reply by email within 1 business day. Your solicitor or conveyancer is there for the legal side.' },
      { q: 'How are IDs checked, and what do you keep?', hold: ID_HOLD,
        a: 'Every seller has their ID checked, and so does every buyer who registers interest, before any inspection or live open house. Anyone can watch a video tour without an ID check. We use Didit, a trusted identity verification partner, to do the checks. Houzeey doesn\'t hold any ID documents. We keep your verified name and contact details, and what you add in the app, such as your listing, buyer profile, messages and offers.' },
    ],
  },
]

export const findGuide = path => GUIDE_PAGES.find(g => g.path === String(path || '').replace(/\/$/, ''))
export const publishedGuides = () => GUIDE_PAGES.filter(g => g.approved)

// The page without its held steps and questions, with conditional answers resolved:
// what the public and Google see. flags = { agentNetwork: true/false }.
export function publicView(g, flags = {}) {
  return {
    ...g,
    steps: g.steps && g.steps.filter(s => !s.hold),
    faqs: g.faqs && g.faqs.filter(f => !f.hold).map(f => (f.needs && !flags[f.needs] ? { ...f, a: f.without } : f)),
  }
}

// A block of text as a list: strings are paragraphs, { ol: [...] } are numbered lists.
export const blocks = b => (Array.isArray(b) ? b : [b])

// Splits "see [the guide](/x) *now*" into text, link and emphasis parts.
export function textParts(text) {
  const out = []
  const re = /\[([^\]]+)\]\((\/[^)\s]*)\)|\*([^*]+)\*/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    // A link to a guide that's still a draft is shown as plain words, so the public never hits a missing page.
    const draft = m[2] && GUIDE_PAGES.find(g => g.path === m[2] && !g.approved)
    out.push(m[3] !== undefined ? { text: m[3], em: true } : draft ? { text: m[1] } : { text: m[1], href: m[2] })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

export const plainText = text => textParts(text).map(p => p.text).join('')
const plainBlocks = b => blocks(b).map(x => (typeof x === 'string' ? plainText(x) : x.ol.map((t, i) => `${i + 1}. ${plainText(t)}`).join(' '))).join(' ')
const stepPlain = s => [plainText(s.text), ...(s.list || []).map(plainText)].join(' ')

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const richHtml = text => textParts(text).map(p => (p.href ? `<a href="${esc(p.href)}">${esc(p.text)}</a>` : p.em ? `<em>${esc(p.text)}</em>` : esc(p.text))).join('')
const blocksHtml = b => blocks(b).map(x => (typeof x === 'string' ? `<p>${richHtml(x)}</p>` : '<ol>' + x.ol.map(t => `<li>${richHtml(t)}</li>`).join('') + '</ol>')).join('')

// The public page as plain HTML, for crawlers. React replaces it when the app starts.
export function guideHtml(page, flags = {}) {
  const g = publicView(page, flags)
  const parts = [`<main class="guide-ssr"><h1>${esc(g.title)}</h1>`, `<p><small>Last updated ${esc(g.updated)}</small></p>`]
  parts.push(blocksHtml(g.answer))
  if (g.steps) parts.push('<ol>' + g.steps.map(s => `<li><h2>${esc(s.name)}</h2><p>${richHtml(s.text)}</p>`
    + (s.list ? '<ul>' + s.list.map(t => `<li>${richHtml(t)}</li>`).join('') + '</ul>' : '') + '</li>').join('') + '</ol>')
  if (g.faqs) parts.push(g.faqs.map(f => `<h2>${esc(f.q)}</h2>${blocksHtml(f.a)}`).join(''))
  for (const s of g.sections || []) parts.push(`<h2>${esc(s.heading)}</h2>` + blocksHtml(s.paragraphs))
  if (g.note) parts.push(`<p><em>${esc(g.note)}</em></p>`)
  parts.push('</main>')
  return parts.join('')
}

// Structured data: FAQPage for the FAQ, HowTo for the step-by-step guide, Article for the rest.
export function guideJsonLd(page, site, flags = {}) {
  const g = publicView(page, flags)
  const url = `${site}${g.path}`
  if (g.kind === 'faq') {
    return { '@context': 'https://schema.org', '@type': 'FAQPage', url, mainEntity: g.faqs.map(f => ({
      '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: plainBlocks(f.a) },
    })) }
  }
  if (g.kind === 'howto') {
    return { '@context': 'https://schema.org', '@type': 'HowTo', name: g.title, description: g.description, url,
      step: g.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: stepPlain(s) })) }
  }
  return { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, url,
    publisher: { '@type': 'Organization', name: 'Houzeey', url: site } }
}
