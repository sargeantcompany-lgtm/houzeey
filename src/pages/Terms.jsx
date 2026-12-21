import { LEGAL_ENTITY, LEGAL_UPDATED, SUPPORT_EMAIL } from '../siteConfig'
import './Legal.css'

export default function Terms() {
  return (
    <div className="legal-page">
      <div className="container">
        <div className="legal-card">
          <h1>Terms of Service</h1>
          <p className="legal-updated">Last updated: {LEGAL_UPDATED}</p>

          <div className="legal-content">
            <div className="legal-notice">
              <strong>Important Disclaimer:</strong> Houzeey is a private-sale property listing platform. Houzeey is <em>not</em> a licensed real estate agent, does not provide legal advice, and is not affiliated with REA Group (realestate.com.au) or Domain Holdings Australia. Listings are supplied by private sellers; buyers and sellers should obtain their own legal advice and confirm property information independently.
            </div>

            <h2>1. About Houzeey</h2>
            <p>{LEGAL_ENTITY} ("Houzeey", "we", "our") operates an online platform that connects Australian property buyers and private owners selling their homes. Agency and buyer-agent listings are not accepted. By using the platform, you agree to these Terms.</p>
            <p>Houzeey is an advertising platform. Owners create and control their own listings and deal directly with buyers. Houzeey does not act as agent for owners or buyers, does not negotiate for them, and does not receive commission on a sale.</p>

            <h2>2. Eligibility</h2>
            <p>You must be 18 years or older and legally capable of entering contracts under Australian law to use Houzeey. By registering, you confirm this.</p>

            <h2>3. Account Responsibilities</h2>
            <p>You are responsible for maintaining the confidentiality of your account and all activity under it. You must provide accurate, current information. Houzeey reserves the right to suspend accounts that violate these Terms or are used fraudulently.</p>

            <h2>4. Listings</h2>
            <p>By creating a listing, you confirm:</p>
            <ul>
              <li>You are the legal owner of the property or have authority to list it</li>
              <li>All information provided is accurate and not misleading</li>
              <li>You will comply with all applicable Australian consumer law obligations</li>
              <li>You will not list properties you do not have rights over</li>
              <li>You will add a solicitor or conveyancer before you accept an offer (except in NSW, where you need one before you advertise)</li>
              <li>In NSW, your contract of sale has been prepared by a solicitor or licensed conveyancer, with the required documents attached, before your home is advertised, and buyers can ask to see it</li>
            </ul>
            <p>Houzeey publishes homes in Queensland, New South Wales and Victoria only. In other states, listings can be saved as private drafts until Houzeey opens there. A listing is published once the owner&apos;s identity has been verified and, in NSW, once the owner confirms that the contract of sale is ready. Until then it stays a private draft that only the owner can see, and it is never shown to buyers, posted or emailed. Houzeey does not independently verify ownership, title, source documents or the truth of listing information. Houzeey may remove listings at its discretion without notice if they breach these Terms or applicable laws.</p>

            <h2>5. Offers and Transactions</h2>
            <p>Houzeey provides tools for submitting, negotiating and accepting offers. However, an offer submitted through Houzeey is <em>not</em> legally binding until a formal contract is signed by both parties and witnessed appropriately. Houzeey's letter of offer tool is for indicative purposes only and does not constitute a binding contract of sale.</p>

            <h2>6. Solicitors and Conveyancers</h2>
            <p>Each party chooses and engages their own solicitor or conveyancer. Houzeey may show a list of firms that owners can choose from. Firms on the list are independent of Houzeey, Houzeey does not check their registration, and being on the list is not legal advice from Houzeey or a substitute for a buyer&apos;s own due diligence and legal advice.</p>
            <p>The solicitors and conveyancers on Houzeey&apos;s list are suggestions only. You&apos;re free to use any solicitor or conveyancer you choose. Each firm on the list is independent of Houzeey and is responsible for its own advice and work. Houzeey isn&apos;t a law firm and doesn&apos;t give legal advice, and Houzeey isn&apos;t responsible for any firm&apos;s advice, work, fees or terms. Please check fees and terms with the firm directly. Houzeey doesn&apos;t send your details to a firm unless you ask it to.</p>

            <h2>7. Payments</h2>
            <p>Houzeey does not hold deposit or settlement funds in connection with a property sale. Buyers and sellers must arrange payments and settlement through their own legal and financial representatives.</p>

            <h2>8. Identity Verification</h2>
            <p>Sellers verify their identity before listing, and buyers verify before registering interest, requesting an inspection or joining a live open home. ID checks are carried out by our verification partner, Didit. Houzeey receives only the result of the check and does not keep copies of your ID documents.</p>

            <h2>9. Prohibited Conduct</h2>
            <p>You must not:</p>
            <ul>
              <li>Post fraudulent, misleading or deceptive listings</li>
              <li>Engage in property fraud, scams or similar conduct</li>
              <li>Harass, threaten or abuse other users, including in messages, comments and live open home chats</li>
              <li>Post objectionable content, including hateful, discriminatory, sexual or violent material</li>
              <li>Record or share another person&apos;s live open home without the owner&apos;s permission</li>
              <li>Attempt to circumvent the platform's security measures</li>
              <li>Use automated scraping tools without written permission</li>
              <li>Use the platform for money laundering or other illegal purposes</li>
            </ul>
            <p>Houzeey has no tolerance for objectionable content or abusive users. You can report a listing, message, comment or person, and block another user, from the Houzeey app or through the support form. We review reports within 24 hours and may remove content or suspend accounts that break these Terms.</p>

            <h2>10. Limitation of Liability</h2>
            <p>To the maximum extent permitted by law, Houzeey's liability for any claim is limited to the greater of AUD $100 or the fees paid by you to Houzeey in the 3 months preceding the claim. We are not liable for any property transaction that does not proceed or for losses arising from relying on platform content.</p>

            <h2>11. Intellectual Property</h2>
            <p>All platform content, design and code is owned by {LEGAL_ENTITY}. Property photos and descriptions remain the property of the listing owner but you grant Houzeey a licence to display them on the platform and to post them, with your home's suburb, price and listing code, on Houzeey's own social media pages (such as Facebook and Instagram) while your home is listed. These posts never show your name, contact details or street address.</p>

            <h2>12. Governing Law</h2>
            <p>These Terms are governed by the laws of Queensland, Australia. Any disputes will be subject to the exclusive jurisdiction of Queensland courts.</p>

            <h2>13. Changes to These Terms</h2>
            <p>We may update these Terms from time to time. Continued use of the platform after changes constitutes acceptance of the updated Terms.</p>

            <h2>14. Contact</h2>
            <p>For legal enquiries: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
          </div>
        </div>
      </div>
    </div>
  )
}
