import { LEGAL_ENTITY, LEGAL_UPDATED, SUPPORT_EMAIL } from '../siteConfig'
import './Legal.css'

export default function Privacy() {
  return (
    <div className="legal-page">
      <div className="container">
        <div className="legal-card">
          <h1>Privacy Policy</h1>
          <p className="legal-updated">Last updated: {LEGAL_UPDATED}</p>

          <div className="legal-content">
            <p>{LEGAL_ENTITY} ("Houzeey") is committed to protecting your privacy. This policy describes how we collect, use, store and disclose your personal information in accordance with the Privacy Act 1988 (Cth) and the Australian Privacy Principles (APPs).</p>

            <h2>1. What we collect</h2>
            <p>We collect information you provide directly:</p>
            <ul>
              <li><strong>Account data:</strong> name, email address, phone number and buyer or seller account role</li>
              <li><strong>Listing data:</strong> property address, photos, description, price</li>
              <li><strong>Solicitor details:</strong> the name, firm, contact details and licence number of the solicitor or conveyancer you add, and any review response from earlier listings</li>
              <li><strong>Identity verification:</strong> the result of your ID check (verified or not), the check's reference number and the date. Houzeey does not keep copies of your ID document or selfie.</li>
              <li><strong>Transaction data:</strong> offer amounts and property-sale communications</li>
              <li><strong>Communications:</strong> messages sent through the platform</li>
              <li><strong>Saved searches and email choices:</strong> the suburbs, price and home size you save in Smart Match, and whether you asked us to email you matching homes</li>
              <li><strong>Sharing:</strong> links to social media posts you send us so we can confirm your share</li>
              <li><strong>Buyer&apos;s agents:</strong> if you join our buyer&apos;s agent network, your name, agency, licence number, email, phone and the areas you cover. We use these only to check your licence and email you listings, and you can unsubscribe at any time</li>
              <li><strong>Live open homes:</strong> questions and answers typed in a Houzeey Live chat, and any reports you send about a live open home. Houzeey does not record Houzeey Live video</li>
              <li><strong>Technical data:</strong> IP address, browser type, device information, session logs</li>
            </ul>

            <h2>2. How we use your information</h2>
            <ul>
              <li>Operating and improving the Houzeey platform</li>
              <li>Verifying your identity and preventing fraud</li>
              <li>Facilitating property transactions between users</li>
              <li>Sending transactional emails (booking confirmations, offer updates)</li>
              <li>Sending marketing communications (with your consent — you can opt out at any time)</li>
              <li>Complying with legal obligations</li>
              <li>Resolving disputes and enforcing our Terms</li>
            </ul>

            <h2>3. Who we share it with</h2>
            <p>We do not sell your personal information. We may share it with:</p>
            <ul>
              <li><strong>Other users:</strong> Your name, listing data, and publicly visible profile information is shown to other users as necessary for transactions</li>
              <li><strong>Service providers:</strong> Cloud hosting (Railway), email delivery (Google) and live video for Houzeey Live (Cloudflare, which carries the video between the owner and invited buyers while it is live and does not keep a recording), and social media scheduling (Buffer, which we use to post listings to Houzeey's Facebook and Instagram pages: it receives the listing photo, suburb, price and listing code, never the owner's name or contact details) — subject to data processing agreements</li>
              <li><strong>Law enforcement:</strong> Where required by law, court order or to prevent fraud/harm</li>
            </ul>

            <h2>4. Identity and legal review</h2>
            <p>ID checks are carried out by our verification partner, Didit (didit.me). When you do the check, you give your ID document and a selfie to Didit, not to Houzeey. Didit checks them, including against Australian government records, and tells Houzeey only whether you passed. Didit stores this information in the European Union (Ireland) under its own privacy policy. Solicitor or conveyancer contact details and attestations are used to request and record review of a private-sale listing. Houzeey does not independently verify professional registration through the invitation link. Do not include confidential legal advice in a listing or review note.</p>

            <h2>5. Data retention</h2>
            <ul>
              <li>Account data: kept while your account is open. When you delete your account (from your profile on the website, or Account in the app), your account, listings, saved homes, messages and sign-ins are deleted straight away. If an offer or settlement involving you is already under way, that record is kept for the other party, with your name, email and phone removed</li>
              <li>Property listing and legal-review records: retained while needed to operate the service, resolve disputes and meet legal obligations</li>
              <li>Messages and live open home chat: 2 years</li>
              <li>Marketing contacts: until you unsubscribe or request deletion</li>
            </ul>

            <h2>6. Your rights</h2>
            <p>Under the Privacy Act, you have the right to:</p>
            <ul>
              <li>Access the personal information we hold about you</li>
              <li>Request correction of inaccurate data</li>
              <li>Request deletion of your data (subject to retention obligations)</li>
              <li>Opt out of marketing communications at any time</li>
              <li>Lodge a complaint with the Office of the Australian Information Commissioner (OAIC)</li>
            </ul>

            <h2>7. Security</h2>
            <p>We implement industry-standard security including encrypted data transmission (HTTPS), bcrypt password hashing, JWT authentication, and database access controls. No system is 100% secure; if you believe your account has been compromised, contact us immediately.</p>

            <h2>8. Cookies</h2>
            <p>We use session-based authentication stored in localStorage. We do not use third-party advertising cookies.</p>

            <h2>9. Children</h2>
            <p>Houzeey is not intended for users under 18. We do not knowingly collect data from minors.</p>

            <h2>10. Changes</h2>
            <p>We'll notify users of material changes to this policy via email or prominent notice on the platform.</p>

            <h2>11. Contact us</h2>
            <p>Privacy queries: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a><br />
            {LEGAL_ENTITY}, Australia</p>
          </div>
        </div>
      </div>
    </div>
  )
}
