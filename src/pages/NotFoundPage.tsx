import { Link } from "react-router";
import { asset } from "../lib/asset";

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center sm:px-6">
      <img src={asset("/assets/crewmates/gray.webp")} alt="" aria-hidden className="bob h-36 w-auto" />
      <h1 className="display mt-8 text-5xl text-ink">Verdwaald in de ruimte</h1>
      <p className="mt-3 text-ink-soft">Deze pagina was niet de impostor. Ze bestaat gewoon niet.</p>
      <Link to="/" className="btn btn-primary mt-8">Terug naar de hub</Link>
    </div>
  );
}
