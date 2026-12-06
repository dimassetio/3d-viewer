'use client';

import { useState } from 'react';
import Viewer from './viewer';
import AssemblyWorkspace from './assembly-workspace';

export default function ViewerWorkspace() {
  const [assembling, setAssembling] = useState(false);

  return <div className="workspace-shell">
    <div className="mode-bar"><div><strong>Forma</strong><span>Inspeksi model 3D</span></div><div className="mode-actions">
      <button className={`button ${assembling ? 'button-secondary' : 'button-primary'}`} aria-pressed={assembling} onClick={() => setAssembling(!assembling)}>{assembling ? 'Kembali ke satu model' : 'Rakit dua model'}</button>
    </div></div>
    {assembling ? <AssemblyWorkspace /> : <div className="mode-layout"><div className="viewer-panes"><Viewer /></div></div>}
  </div>;
}
