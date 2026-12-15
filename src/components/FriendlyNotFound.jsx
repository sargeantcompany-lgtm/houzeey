import { Link } from 'react-router-dom'

export default function FriendlyNotFound({
  title = "We couldn't find that property",
  text = "It may have been removed by its owner, or it isn't live yet.",
  linkTo = '/buy',
  linkText = 'Browse properties',
}) {
  return (
    <div className="container empty">
      <h1>{title}</h1>
      <p>{text}</p>
      <Link className="btn btn-primary" to={linkTo}>{linkText}</Link>
    </div>
  )
}
