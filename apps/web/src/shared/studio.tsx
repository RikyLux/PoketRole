import "./studio.css";

export function StudioNav({ section, project }: { section: "editor" | "risorse"; project?: string }) {
  return (
    <header className="studio-nav">
      <div className="studio-nav-inner">
        <a className="brand" href="./index.html"><span className="brand-mark" aria-hidden="true" />PoketRole</a>
        <nav className="studio-links" aria-label="Navigazione principale">
          <a href="./index.html">Home</a>
          <a href="./editor.html" aria-current={section === "editor" ? "page" : undefined}>Editor mappe</a>
          <a href="./risorse.html" aria-current={section === "risorse" ? "page" : undefined}>Risorse</a>
        </nav>
        {project && <div className="project-label" title={project}><span className="project-dot" aria-hidden="true" /><span>{project}</span></div>}
      </div>
    </header>
  );
}
