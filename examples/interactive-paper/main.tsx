import { blockRegistry as sceneRegistry } from '@vim3d/react';
import { composeRegistry, DocumentRenderer, type BlockProps } from 'blocks-renderer';
import type { UIDocument } from 'blocks-schema';
import { blockRegistry as texRegistry } from 'latex2react';
import { Children, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { demoDocument } from './graph';
import './style.css';

function Layout({ props, children }: BlockProps) {
  const [formula, plot, scene] = Children.toArray(children);
  return (
    <div className="panels">
      <section>
        <h2>TeX formula</h2>
        <code>latex2js:Tex</code>
        <div className="formula">{formula}</div>
        <p>Horizontal position of the plot's vertex and the cube.</p>
      </section>
      <section>
        <h2>2D graph</h2>
        <code>latex2js:Tex</code>
        <div className="plot" key={String(props.plotRevision)}>{plot}</div>
        <p>The parabola's vertex moves to the computed position.</p>
      </section>
      <section>
        <h2>Vim3D scene</h2>
        <code>scene:orbit</code>
        <div className="viewport">{scene}</div>
      </section>
    </div>
  );
}

const registry = composeRegistry({ 'demo:Layout': Layout }, texRegistry, sceneRegistry);

function Demo() {
  const [a, setA] = useState(2);
  const [doc, setDocument] = useState<UIDocument>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    demoDocument(a).then(
      next => { if (active) { setDocument(next); setError(undefined); } },
      failure => { if (active) setError(String(failure)); },
    );
    return () => { active = false; };
  }, [a]);
  return (
    <main>
      <header>
        <p className="eyebrow">Vim3D · Local integration demo</p>
        <h1>One value, three views</h1>
        <p>Drag the slider to update the equation, shift the 2D curve, and move the cube.</p>
      </header>
      <label className="control" htmlFor="shared-a">
        <span>Shared value <i>a</i> <output htmlFor="shared-a">{a}</output></span>
        <input id="shared-a" type="range" min={0} max={10} value={a} onChange={e => setA(e.currentTarget.valueAsNumber)} />
      </label>
      {error ? <p role="alert">{error}</p> : doc && <DocumentRenderer document={doc} registry={registry} />}
      <footer>Controls (JS) → graph output → graph input → paper (web)</footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
