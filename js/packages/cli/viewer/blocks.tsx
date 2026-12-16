import { buildings } from '@vim3d/buildings';
import { patterns } from '@vim3d/patterns';
import { streets } from '@vim3d/streets';
import { plants } from '@vim3d/plants';
import { createBlockRegistry } from '@vim3d/react';
import { type BlockProps, composeRegistry, DocumentRenderer } from 'blocks-renderer';
import type { UIDocument } from 'blocks-schema';
import { blockRegistry as texRegistry } from 'latex2react';
import { Children, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { addStyle, onSceneChange } from './shared';

type Payload = { document: UIDocument } | { diagnostics: { message: string; source?: { file: string; line: number } }[] };

addStyle(`
  .page { display: grid; grid-template-rows: auto 1fr; height: 100%; }
  .page header { padding: 16px 24px; border-bottom: 1px solid #222837; display: flex; gap: 24px; align-items: center; flex-wrap: wrap; }
  .page h1 { margin: 0; font-size: 16px; font-weight: 600; }
  .page code { color: #8aa0c8; font-size: 12px; }
  .caption { flex: 1; min-width: 240px; }
  .viewport { min-height: 0; }
`);

function Page({ props, children }: BlockProps) {
  const [caption, scene] = Children.toArray(children);
  return (
    <div className="page">
      <header>
        <div>
          <h1>{String(props.title ?? '')}</h1>
          <code>latex2js:Tex · vim3d:Scene</code>
        </div>
        <div className="caption">{caption}</div>
      </header>
      <section className="viewport">{scene}</section>
    </div>
  );
}

const registry = composeRegistry({ 'vim3d-cli:Page': Page }, texRegistry, createBlockRegistry({ contexts: buildings(plants(streets(patterns()))) }));

function View() {
  const [payload, setPayload] = useState<Payload>();
  const [revision, setRevision] = useState(0);
  useEffect(() => onSceneChange(() => setRevision(next => next + 1)), []);
  useEffect(() => {
    let active = true;
    fetch('/document.json').then(response => response.json()).then(next => { if (active) setPayload(next); });
    return () => { active = false; };
  }, [revision]);
  if (!payload) return null;
  if ('diagnostics' in payload) {
    return (
      <pre role="alert" className="vim3d-diagnostics">
        {payload.diagnostics.map(({ source, message }) => (source ? `${source.file}:${source.line}: ` : '') + message).join('\n')}
      </pre>
    );
  }
  return <DocumentRenderer document={payload.document} registry={registry} />;
}

createRoot(document.getElementById('root')!).render(<View />);
