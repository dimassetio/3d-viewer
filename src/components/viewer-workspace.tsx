'use client';

import { useState } from 'react';
import { Box, Undo2 } from 'lucide-react';
import Viewer from './viewer';
import AssemblyWorkspace from './assembly-workspace';

export default function ViewerWorkspace() {
  const [assembling, setAssembling] = useState(false);

  return <div className="workspace-shell">
    {assembling ? <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="Forma beranda"><span className="brand-symbol"><Box size={23} strokeWidth={1.6} /></span><span>forma<span className="brand-period">.</span></span></a>
        <span className="header-divider" /><div className="product-name">Rakit dua model <span className="version-badge">BETA</span></div>
        <div className="header-right"><button className="button button-secondary header-upload" onClick={() => setAssembling(false)}><Undo2 size={16} /> Kembali ke satu model</button></div>
      </header>
      <AssemblyWorkspace />
    </div> : <div className="mode-layout"><div className="viewer-panes"><Viewer onAssemble={() => setAssembling(true)} /></div></div>}
  </div>;
}
