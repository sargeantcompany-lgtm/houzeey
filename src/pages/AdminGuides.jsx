import { Link } from 'react-router-dom'
import { GUIDE_PAGES } from '../guidePages'
import './GuidePage.css'

// Lists the guide pages so Adam can open each draft and check its wording.
export default function AdminGuides() {
  return (
    <div className="admin-guides">
      <p className="muted">
        Draft pages are only visible to admins and are hidden from Google. Open each one and check the wording.
        When a page is approved, ask your developer to switch it to live.
      </p>
      <table className="guide-admin-table">
        <thead><tr><th>Page</th><th>Address</th><th>Status</th><th>Checked by</th></tr></thead>
        <tbody>
          {GUIDE_PAGES.map(g => (
            <tr key={g.path}>
              <td>{g.title}</td>
              <td><Link to={g.path}>{g.path}</Link></td>
              <td>{g.approved ? 'Live' : 'Draft'}</td>
              <td>{g.checkBy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
