import { activeWorld, withWorld } from "./mondo.ts";
import "./studio.css";

export function StudioNav({ section, project }: { section: "editor" | "dex" | "risorse"; project?: string }) {
  const world = activeWorld();
  const studioPage = (page: string) => withWorld(new URL(page, document.baseURI)).href;
  return (
    <header className="studio-nav">
      <div className="studio-nav-inner">
        <a className="brand" href="./index.html"><span className="brand-mark" aria-hidden="true" />PoketRole</a>
        <nav className="studio-links" aria-label="Navigazione principale">
          <a href={world ? studioPage("index.html") : "./index.html"}>{world ? "Il mondo" : "Tutti i mondi"}</a>
          <a href={studioPage("editor.html")} aria-current={section === "editor" ? "page" : undefined}>Editor mappe</a>
          <a href={studioPage("dex.html")} aria-current={section === "dex" ? "page" : undefined}>Dex</a>
          <a href={studioPage("risorse.html")} aria-current={section === "risorse" ? "page" : undefined}>Risorse</a>
        </nav>
        {project && <div className="project-label" title={project}><span className="project-dot" aria-hidden="true" /><span>{project}</span></div>}
      </div>
    </header>
  );
}
