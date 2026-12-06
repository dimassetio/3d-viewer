'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Move3d, Rotate3d, Link2, Unlink2, Crosshair, X, Scan, RotateCcw, Grid2X2, LoaderCircle, AlertCircle, Camera, FolderOpen } from 'lucide-react';
import type { AssemblyEngine, AssemblyState, Slot, TransformMode } from '@/lib/assembly-engine';
import { downloadCanvas } from '@/lib/view-utils';

const SLOTS: Slot[] = ['A', 'B'];
const EXAMPLE = '/models/spiral_book_stand_A1_3arch_link.3mf';
const empty: AssemblyState = { loaded: { A: false, B: false }, names: { A: '', B: '' }, anchors: { A: false, B: false }, selected: null, picking: null, status: { state: 'none', distance: 0, angle: 0 } };
const number = (value: number, digits = 1) => value.toLocaleString('id-ID', { maximumFractionDigits: digits });

export default function AssemblyWorkspace() {
  const mount = useRef<HTMLDivElement>(null);
  const engine = useRef<AssemblyEngine | null>(null);
  const inputs = useRef<Record<Slot, HTMLInputElement | null>>({ A: null, B: null });
  const sequence = useRef<Record<Slot, number>>({ A: 0, B: 0 });
  const aborts = useRef<Record<Slot, AbortController | null>>({ A: null, B: null });
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Record<Slot, boolean>>({ A: false, B: false });
  const [phase, setPhase] = useState('');
  const [state, setState] = useState<AssemblyState>(empty);
  const [mode, setMode] = useState<TransformMode>('translate');
  const [snap, setSnap] = useState(0);
  const [grid, setGrid] = useState(true);
  const [distance, setDistance] = useState(60);

  useEffect(() => {
    let cancelled = false;
    let instance: AssemblyEngine | null = null;
    const sequences = sequence.current, controllers = aborts.current;
    import('@/lib/assembly-engine').then(({ AssemblyEngine }) => {
      if (cancelled || !mount.current) return;
      try {
        instance = new AssemblyEngine(mount.current, () => { setReady(false); setFatal('Koneksi grafis terputus. Muat ulang halaman untuk memulai kembali.'); });
        instance.onState = setState;
        engine.current = instance;
        setReady(true);
      } catch { setFatal('WebGL tidak tersedia. Gunakan browser modern dengan akselerasi hardware aktif.'); }
    }).catch(() => { if (!cancelled) setFatal('Ruang rakit gagal dimuat. Muat ulang halaman dan coba kembali.'); });
    return () => { cancelled = true; for (const slot of SLOTS) { sequences[slot]++; controllers[slot]?.abort(); } instance?.dispose(); engine.current = null; };
  }, []);

  const loadFile = useCallback(async (slot: Slot, file: File) => {
    if (!engine.current) return;
    const ticket = ++sequence.current[slot];
    aborts.current[slot]?.abort();
    const controller = new AbortController(); aborts.current[slot] = controller;
    setError(null); setBusy(current => ({ ...current, [slot]: true }));
    try {
      const { loadLocalModel } = await import('@/lib/model-loader');
      const parsed = await loadLocalModel(file, 'mm', value => { if (ticket === sequence.current[slot]) setPhase(value); }, controller.signal);
      if (ticket !== sequence.current[slot] || !engine.current) { const { disposeObject } = await import('@/lib/model'); disposeObject(parsed.root); return; }
      engine.current.addModel(slot, parsed, file.name);
    } catch (cause) {
      if (ticket !== sequence.current[slot] || (cause instanceof DOMException && cause.name === 'AbortError')) return;
      const message = cause instanceof Error ? cause.message : '';
      setError(/^(Format |File |Isi file |Arsip |Data XML |Satuan |Model memuat |Dimensi )/.test(message) ? message : 'File model tidak dapat dibaca. File mungkin rusak atau menggunakan fitur yang belum didukung.');
    } finally { if (ticket === sequence.current[slot]) setBusy(current => ({ ...current, [slot]: false })); }
  }, []);

  const loadExample = async () => {
    try {
      const response = await fetch(EXAMPLE);
      if (!response.ok) throw new Error('missing');
      const blob = await response.blob();
      await Promise.all(SLOTS.map(slot => loadFile(slot, new File([blob], 'spiral_book_stand_A1_3arch_link.3mf'))));
    } catch { setError('Model contoh gagal dibuka. Coba kembali.'); }
  };

  const both = state.loaded.A && state.loaded.B;
  const mover: Slot = state.selected ?? 'B';
  const working = busy.A || busy.B;
  const usable = ready && !working;
  const pick = (slot: Slot) => engine.current?.startPicking(state.picking === slot ? null : slot);
  const attach = () => { if (!engine.current?.attach(mover)) setError('Pilih bidang sambung di kedua model terlebih dahulu.'); };
  const status = state.status;
  const label = status.state === 'attached' ? 'Menempel' : status.state === 'apart' ? `Terpisah · ${number(status.distance)} mm` : both ? 'Belum ada bidang sambung' : 'Buka dua model';
  const capture = async () => {
    try { const canvas = await engine.current?.capture(); if (canvas) await downloadCanvas(canvas, 'forma-rakitan.png'); }
    catch { setError('Gambar tidak dapat disimpan. Coba kembali.'); }
  };

  return <div className="assembly" data-state={status.state}>
    <section className="viewport assembly-stage" aria-label="Ruang rakit dua model">
      <div className="viewport-heading"><span className="workspace-icon"><Link2 size={16} /></span><div><h1>Ruang rakit</h1><p>{both ? `${state.names.A} + ${state.names.B}` : 'Buka dua model untuk mencoba pasang dan lepas'}</p></div></div>
      <div className="canvas-mount" ref={mount} />
      {!both && !working && !fatal && <div className="assembly-hint"><Link2 size={34} strokeWidth={1.2} /><strong>Satu ruang, dua model</strong><span>Muat model A dan B di panel kanan, lalu geser atau putar salah satunya untuk mencoba sambungan.</span><button className="button button-primary" disabled={!ready} onClick={() => void loadExample()}><FolderOpen size={16} />Muat 2 unit sambung contoh</button></div>}
      {fatal && <div className="fatal-state" role="alert"><AlertCircle size={30} /><h2>Ruang rakit belum tersedia</h2><p>{fatal}</p><button className="button button-secondary" onClick={() => window.location.reload()}>Muat ulang</button></div>}
      {working && <div className="loading-overlay" role="status"><LoaderCircle size={30} className="spin" /><strong>Menyiapkan model Anda</strong><span>{phase}</span></div>}
      {error && <div className="error-toast" role="alert"><AlertCircle size={19} /><span>{error}</span><button aria-label="Tutup pesan kesalahan" onClick={() => setError(null)}><X size={16} /></button></div>}
      {state.picking && <div className="assembly-banner" role="status"><Crosshair size={15} />Klik bidang datar pada Model {state.picking} yang menjadi titik sambung <button onClick={() => engine.current?.startPicking(null)}>Batal</button></div>}
      {both && <div className={`assembly-status status-${status.state}`} role="status" aria-live="polite"><span />{label}</div>}
      <div className="viewport-bottom"><div className="viewport-toolbar" aria-label="Kontrol tampilan">
        <button disabled={!usable} title="Fit kedua model" aria-label="Fit kedua model" onClick={() => engine.current?.fit()}><Scan size={18} /><span>Fit</span></button>
        <button disabled={!usable || !both} title="Kembalikan posisi awal" aria-label="Kembalikan posisi awal" onClick={() => engine.current?.resetPositions()}><RotateCcw size={17} /></button><span className="toolbar-divider" />
        <button disabled={!ready} className={grid ? 'selected' : ''} aria-label="Tampilkan grid" aria-pressed={grid} onClick={() => { engine.current?.setGrid(!grid); setGrid(!grid); }}><Grid2X2 size={18} /></button>
        <button disabled={!usable || !(state.loaded.A || state.loaded.B)} aria-label="Simpan PNG" title="Simpan PNG" onClick={() => void capture()}><Camera size={18} /></button>
      </div></div>
    </section>

    <aside className="assembly-panel" aria-label="Panel rakit">
      <div className="sidebar-heading"><h2>Panel rakit</h2><Link2 size={17} /></div>
      {SLOTS.map(slot => <section key={slot} className="sidebar-section">
        <div className="section-title"><h3>MODEL {slot}</h3><span className={`slot-dot slot-${slot}`} /></div>
        <div className="assembly-model"><strong title={state.names[slot]}>{state.names[slot] || 'Belum ada model'}</strong></div>
        <div className="assembly-row">
          <button className="button button-secondary" disabled={!ready || busy[slot]} onClick={() => inputs.current[slot]?.click()}><Upload size={15} />{state.loaded[slot] ? 'Ganti' : 'Buka'}</button>
          <button className={`button ${state.selected === slot ? 'button-primary' : 'button-secondary'}`} disabled={!usable || !state.loaded[slot]} aria-pressed={state.selected === slot} onClick={() => engine.current?.select(state.selected === slot ? null : slot)}>{state.selected === slot ? 'Dipilih' : 'Pilih'}</button>
        </div>
        <div className="assembly-row">
          <button className={`button ${state.picking === slot ? 'button-primary' : 'button-secondary'}`} disabled={!usable || !state.loaded[slot]} aria-pressed={state.picking === slot} onClick={() => pick(slot)}><Crosshair size={15} />{state.anchors[slot] ? 'Ganti bidang sambung' : 'Pilih bidang sambung'}</button>
          {state.anchors[slot] && <button className="icon-button" aria-label={`Hapus bidang sambung ${slot}`} onClick={() => engine.current?.clearAnchor(slot)}><X size={15} /></button>}
        </div>
        <input ref={element => { inputs.current[slot] = element; }} className="sr-only" type="file" accept=".3mf,.stl,.obj" aria-label={`Pilih file untuk model ${slot}`} onChange={event => { const file = event.target.files?.[0]; if (file) void loadFile(slot, file); event.target.value = ''; }} />
      </section>)}

      <section className="sidebar-section">
        <div className="section-title"><h3>GERAKKAN</h3></div>
        <div className="assembly-row mode-switch" role="group" aria-label="Mode gerak">
          <button className={`button ${mode === 'translate' ? 'button-primary' : 'button-secondary'}`} aria-pressed={mode === 'translate'} disabled={!usable} onClick={() => { setMode('translate'); engine.current?.setMode('translate'); }}><Move3d size={15} />Geser</button>
          <button className={`button ${mode === 'rotate' ? 'button-primary' : 'button-secondary'}`} aria-pressed={mode === 'rotate'} disabled={!usable} onClick={() => { setMode('rotate'); engine.current?.setMode('rotate'); }}><Rotate3d size={15} />Putar</button>
        </div>
        <label className="field-label" htmlFor="assembly-snap">Langkah gerak</label>
        <select id="assembly-snap" value={snap} disabled={!usable} onChange={event => { const value = Number(event.target.value); setSnap(value); engine.current?.setSnap(value); }}>
          <option value={0}>Bebas</option><option value={1}>1 mm · 15°</option><option value={5}>5 mm · 15°</option><option value={10}>10 mm · 15°</option>
        </select>
        <p className="helper-text">Klik model untuk memilihnya, lalu tarik panah atau cincin pada model. Putar kamera dengan klik kiri pada ruang kosong.</p>
      </section>

      <section className="sidebar-section">
        <div className="section-title"><h3>PASANG &amp; LEPAS</h3></div>
        <p className="helper-text assembly-state-line">Status: <b className={`state-${status.state}`}>{label}</b>{status.state === 'apart' && status.angle > 2 && <> · selisih sudut {number(status.angle)}°</>}</p>
        <button className="button button-primary full" disabled={!usable || !both || !state.anchors.A || !state.anchors.B} onClick={attach}><Link2 size={15} />Tempelkan Model {mover}</button>
        <label className="field-label" htmlFor="assembly-distance">Jarak lepas: {distance} mm</label>
        <input id="assembly-distance" className="full-range" type="range" min="10" max="200" step="5" value={distance} onChange={event => setDistance(Number(event.target.value))} />
        <button className="button button-secondary full" disabled={!usable || !both} onClick={() => engine.current?.detach(mover, distance)}><Unlink2 size={15} />Lepaskan Model {mover}</button>
        <p className="helper-text">Pilih bidang sambung pada kedua model, misalnya cincin di pangkal pin dan cincin di mulut soket. “Tempelkan” menyatukan kedua bidang itu sehingga pin masuk ke soket. Pemeriksaan tabrakan antar-geometri belum ada; simulasi ini visual.</p>
      </section>
    </aside>
  </div>;
}
