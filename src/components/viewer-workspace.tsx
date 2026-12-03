'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Viewer from './viewer';
import type { ModelInfo, ViewerEngine } from '@/lib/viewer-engine';
import { combinedBounds, composeComparison, downloadCanvas } from '@/lib/comparison';

export type ModelSummary = ModelInfo & { name: string; bytes: number };

export default function ViewerWorkspace() {
  const [comparing, setComparing] = useState(false);
  const [active, setActive] = useState<'A'|'B'>('A');
  const [synced, setSynced] = useState(true);
  const sync = useRef(true);
  const engines = useRef<{ A: ViewerEngine | null; B: ViewerEngine | null }>({ A:null, B:null });
  const [a, setA] = useState<ModelSummary | null>(null);
  const [b, setB] = useState<ModelSummary | null>(null);
  const [panelHost, setPanelHost] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const panes = useRef<HTMLDivElement>(null);

  const registerA = useCallback((engine: ViewerEngine | null) => {
    engines.current.A = engine;
    if (engine) engine.onCameraChange = camera => { if (sync.current) engines.current.B?.applyCamera(camera); };
  }, []);
  const registerB = useCallback((engine: ViewerEngine | null) => {
    engines.current.B = engine;
    if (engine) engine.onCameraChange = camera => { if (sync.current) engines.current.A?.applyCamera(camera); };
  }, []);
  const fitBoth = useCallback(() => {
    const { A, B } = engines.current;
    if (!A || !B) return;
    const bounds = combinedBounds([A.getBounds(), B.getBounds()]);
    if (bounds.isEmpty()) return;
    const reference = A.getAspect() < B.getAspect() ? A : B;
    reference.fit('perspective', bounds);
    const camera = reference.cameraState(); A.applyCamera(camera); B.applyCamera(camera);
  }, []);
  useEffect(() => { if (comparing && synced) { const frame = requestAnimationFrame(fitBoth); return () => cancelAnimationFrame(frame); } }, [a?.dimensions, b?.dimensions, comparing, synced, fitBoth]);
  useEffect(() => {
    if (!comparing || !synced || !panes.current) return;
    let frame = 0;
    const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fitBoth); });
    observer.observe(panes.current);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [comparing, synced, fitBoth]);
  const captureBoth = async () => {
    if (!engines.current.A || !engines.current.B || !a || !b) { setError('Buka model A dan B sebelum menyimpan gambar perbandingan.'); return; }
    setCapturing(true); setError(null);
    try {
      const left = await engines.current.A.capture(), right = await engines.current.B.capture();
      await downloadCanvas(await composeComparison(left, right, [a.name,b.name]), 'forma-perbandingan.png');
    } catch { setError('Gambar perbandingan gagal disimpan. Coba kembali.'); }
    finally { setCapturing(false); }
  };

  return <div className={`workspace-shell ${comparing ? 'comparison-mode' : ''}`}>
    <div className="comparison-bar"><div><strong>Forma</strong><span>Inspeksi model 3D</span></div><div className="comparison-actions">
      {comparing && <><label className="checkbox-label"><input type="checkbox" checked={synced} onChange={event => { sync.current = event.target.checked; setSynced(event.target.checked); }} />Sinkronkan kamera</label><button className="button button-secondary" onClick={fitBoth}>Fit kedua model</button><button className="button button-secondary" disabled={!a || !b || capturing} onClick={() => void captureBoth()}>Simpan perbandingan PNG</button></>}
      <button className={`button ${comparing ? 'button-secondary' : 'button-primary'}`} aria-pressed={comparing} onClick={() => { setComparing(!comparing); setActive('A'); if (comparing) { setB(null); engines.current.B = null; } }}> {comparing ? 'Kembali ke satu model' : 'Bandingkan dua model'}</button>
    </div></div>
    {comparing && <div className="comparison-summary" aria-label="Ringkasan perbandingan">{[['A',a],['B',b]].map(([slot, value]) => { const model = value as ModelSummary | null; return <div key={slot as string}><strong>Model {slot as string}</strong><span>{model?.name ?? 'Belum ada model'}</span><small>{model ? `${model.dimensions.map(n=>n.toLocaleString('id-ID',{ maximumFractionDigits:2 })).join(' × ')} mm · ${model.objects.length} objek · ${model.triangles.toLocaleString('id-ID')} segitiga` : 'Pilih file atau buka dari riwayat pada panel aktif.'}</small></div>; })}</div>}
    {error && <div className="workspace-error" role="alert">{error}<button onClick={() => setError(null)}>Tutup</button></div>}
    <div className="comparison-layout">
      <div className="viewer-panes" ref={panes}>
        <Viewer slot="A" comparison={comparing} active={active === 'A'} onActivate={() => setActive('A')} panelHost={panelHost} registerEngine={registerA} onModel={setA} onCompareCapture={comparing ? captureBoth : undefined} />
        {comparing && <Viewer slot="B" comparison active={active === 'B'} onActivate={() => setActive('B')} panelHost={panelHost} registerEngine={registerB} onModel={setB} onCompareCapture={captureBoth} />}
      </div>
      {comparing && <div className="comparison-panel-host" ref={setPanelHost} />}
    </div>
  </div>;
}
