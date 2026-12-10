import { Link } from "react-router-dom";
import { Button } from "../components/ui.jsx";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-medium text-brand-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-ink-900">This page does not exist</h1>
      <p className="mt-2 text-sm text-ink-500">The link may be outdated, or the page was moved.</p>
      <div className="mt-6">
        <Link to="/"><Button variant="secondary">Back to home</Button></Link>
      </div>
    </div>
  );
}
