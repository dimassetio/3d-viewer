'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Upload, ChevronDown, ChevronRight, Check, Layers3, Scan, RotateCcw, Grid2X2, Network, Eye, EyeOff, X, MousePointer2, Move, ZoomIn, ShieldCheck, FileBox, LoaderCircle, AlertCircle, PanelRightClose, PanelRightOpen, FolderOpen, Maximize2 } from 'lucide-react';
import type { ViewerEngine, ModelInfo, View } from '@/lib/viewer-engine';
import type { SelectionInfo } from '@/lib/model-session';
import SelectionPanel from './selection-panel';
import InspectionPanel from './inspection-panel';
import { defaultSection, type Section, type Unit, type Measurement } from '@/lib/inspection';
import type { InputUnit } from '@/lib/model';
import HistoryPanel from './history-panel';
import { createPortal } from 'react-dom';
import { downloadCanvas } from '@/lib/comparison';

type ActiveModel = ModelInfo & { name: string; bytes: number };
const count = new Intl.NumberFormat('id-ID');
const bytes = (value: number) => value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(2)} MB` : `${(value / 1024).toFixed(1)} KB`;
const views: { id: View; label: string; short: string }[] = [
  { id: 'perspective', label: 'Perspektif', short: '3D' },
  { id: 'front', label: 'Depan', short: 'D' },
  { id: 'top', label: 'Atas', short: 'A' },
  { id: 'side', label: 'Samping', short: 'S' },
];

export default function Viewer({ slot = 'A', comparison = false, active = true, onActivate, panelHost, registerEngine, onModel, onCompareCapture }: {
  slot?: 'A'|'B'; comparison?: boolean; active?: boolean; onActivate?: () => void; panelHost?: HTMLElement | null;
  registerEngine?: (engine: ViewerEngine | null) => void; onModel?: (model: ActiveModel | null) => void; onCompareCapture?: () => Promise<void>;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const engine = useRef<ViewerEngine | null>(null);
  const sequence = useRef(0);
  const dragDepth = useRef(0);
  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState<ActiveModel | null>(null);
  const [grid, setGrid] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [view, setView] = useState<View>('perspective');
  const [dragging, setDragging] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [objectsOpen, setObjectsOpen] = useState(true);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [unit, setUnit] = useState<Unit>('mm');
  const [measuring, setMeasuring] = useState(false);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [pending, setPending] = useState(false);
  const [section, setSection] = useState<Section>({ ...defaultSection });
  const [inputUnit, setInputUnit] = useState<InputUnit>('mm');
  const [saveLocal, setSaveLocal] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [phase, setPhase] = useState('Membaca file…');
  const [exploded, setExploded] = useState(0);
  const sourceFile = useRef<File | null>(null);
  const abortController = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    let instance: ViewerEngine | null = null;
    import('@/lib/viewer-engine').then(({ ViewerEngine }) => {
      if (cancelled || !mount.current) return;
      try {
        instance = new ViewerEngine(mount.current, () => {
          sequence.current++;
          setBusy(false);
          setReady(false);
          setFatal('Koneksi grafis terputus. Muat ulang halaman untuk memulai viewer kembali.');
        });
        engine.current = instance;
        registerEngine?.(instance);
        instance.onSelection = setSelection;
        instance.onMeasurements = (items, hasStart) => { setMeasurements(items); setPending(hasStart); };
        setReady(true);
      } catch {
        setFatal('WebGL tidak tersedia. Gunakan browser modern dengan akselerasi hardware aktif.');
      }
    }).catch(() => { if (!cancelled) setFatal('Viewer gagal dimuat. Muat ulang halaman dan coba kembali.'); });
    return () => { cancelled = true; sequence.current++; abortController.current?.abort(); registerEngine?.(null); instance?.dispose(); engine.current = null; };
  }, [registerEngine]);
  useEffect(() => { onModel?.(model); }, [model, onModel]);

  const loadFile = useCallback(async (file: File, sourceUnit: InputUnit = inputUnit) => {
    if (!engine.current || !ready) return;
    const ticket = ++sequence.current;
    abortController.current?.abort();
    const controller = new AbortController(); abortController.current = controller;
    setError(null);
    setBusy(true);
    try {
      const { loadLocalModel } = await import('@/lib/model-loader');
      const parsed = await loadLocalModel(file, sourceUnit, value => { if (ticket === sequence.current) setPhase(value); }, controller.signal);
      if (ticket !== sequence.current || !engine.current) { const { disposeObject } = await import('@/lib/model'); disposeObject(parsed.root); return; }
      const info = engine.current.install(parsed);
      sourceFile.current = file;
      setExploded(0); setMeasuring(false); engine.current.setMeasureMode(false);
      engine.current.setWireframe(wireframe);
      engine.current.setGrid(grid);
      setModel({ ...info, name: file.name, bytes: file.size });
      setView('perspective');
      if (saveLocal) {
        try { const { saveHistory } = await import('@/lib/history'); await saveHistory(file); setHistoryRevision(current => current + 1); }
        catch { setError('Model berhasil dibuka, tetapi tidak dapat disimpan. Penyimpanan lokal mungkin penuh atau tidak tersedia.'); }
      }
    } catch (cause) {
      if (ticket !== sequence.current) return;
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      const message = cause instanceof Error ? cause.message : '';
      const known = /^(Format |File |Isi file |Arsip |Data XML |Satuan |Model memuat |Dimensi )/.test(message);
      setError(known ? message : 'File model tidak dapat dibaca. File mungkin rusak atau menggunakan fitur yang belum didukung.');
    } finally {
      if (ticket === sequence.current) setBusy(false);
    }
  }, [ready, grid, wireframe, inputUnit, saveLocal]);

  const openExample = async () => {
    if (!ready || busy) return;
    const ticket = ++sequence.current;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/models/spiral_book_stand_A1.3mf');
      if (!response.ok) throw new Error('Contoh tidak tersedia.');
      const data = await response.blob();
      if (ticket !== sequence.current) return;
      await loadFile(new File([data], 'spiral_book_stand_A1.3mf'));
    } catch {
      if (ticket === sequence.current) { setError('Model contoh gagal dibuka. Coba kembali.'); setBusy(false); }
    }
  };

  const switchView = (next: View) => { engine.current?.fit(next); setView(next); };
  const toggleObject = (id: string, visible: boolean) => {
    engine.current?.setVisible(id, visible);
    setModel(current => current ? { ...current, objects: current.objects.map(object => object.id === id ? { ...object, visible } : object) } : null);
  };
  const usable = ready && !!model && !busy;
  const syncVisibility = () => {
    const visibility = new Map(engine.current?.visibility().map(object => [object.id, object.visible]));
    setModel(current => current ? { ...current, objects: current.objects.map(object => ({ ...object, visible: visibility.get(object.id) ?? object.visible })) } : null);
  };
  const visibleCount = model?.objects.filter(object => object.visible).length ?? 0;
  const cancelLoad = () => { sequence.current++; abortController.current?.abort(); setBusy(false); };
  const capture = async () => {
    if (onCompareCapture) { await onCompareCapture(); return; }
    try {
      const canvas = await engine.current?.capture();
      if (!canvas) return;
      await downloadCanvas(canvas, `${model?.name.replace(/\.[^.]+$/, '') ?? 'model'}-preview.png`);
    } catch { setError('Gambar tidak dapat disimpan. Coba kembali setelah model selesai dimuat.'); }
  };

  const sidebar = (
    <aside className={`sidebar ${panelOpen ? 'sidebar-open' : ''}`} aria-label="Panel model">
          <div className="sidebar-heading"><h2>Panel model</h2><Layers3 size={17} /><button className="icon-button close-panel" aria-label="Tutup panel" onClick={() => setPanelOpen(false)}><X size={18} /></button></div>
          <section className="sidebar-section"><div className="section-title"><h3>FILE AKTIF</h3>{model && <span className="file-type">{model.name.split('.').pop()?.toUpperCase()}</span>}</div>
            {model ? <div className="active-file"><span className="file-icon"><FileBox size={22} /></span><div><strong title={model.name}>{model.name}</strong><small>{bytes(model.bytes)} <span>·</span> File lokal</small></div><Check size={16} className="success-icon" /></div> : <div className="no-file"><FileBox size={27} strokeWidth={1.3} /><p>Belum ada model</p><span>Model yang Anda buka akan tampil di sini.</span></div>}
            <button className="button button-secondary full" disabled={!ready || busy} onClick={() => input.current?.click()}><Upload size={15} />{model ? 'Ganti model' : 'Upload 3MF / STL / OBJ'}</button>
            <label className="checkbox-label"><input type="checkbox" checked={saveLocal} onChange={event => setSaveLocal(event.target.checked)} />Simpan di perangkat ini</label>
            {model && !/\.3mf$/i.test(model.name) && <><label className="field-label" htmlFor="input-unit">Satuan file STL/OBJ</label><select id="input-unit" disabled={!usable} value={inputUnit} onChange={event => { const value = event.target.value as InputUnit; setInputUnit(value); if (sourceFile.current) void loadFile(sourceFile.current, value); }}><option value="mm">Milimeter (default)</option><option value="cm">Sentimeter</option><option value="in">Inci</option></select><p className="helper-text">Mengganti satuan membaca ulang file asli dan mereset perubahan preview.</p></>}
          </section>

          <section className="sidebar-section model-information"><div className="section-title"><h3>INFORMASI MODEL</h3><Box size={14} /></div><dl><div><dt>Objek</dt><dd>{model ? count.format(model.objects.length) : '—'}</dd></div><div><dt>Segitiga</dt><dd>{model ? count.format(model.triangles) : '—'}</dd></div><div><dt>Ukuran file</dt><dd>{model ? bytes(model.bytes) : '—'}</dd></div></dl><div className="dimensions-label">Dimensi <span>mm · X × Y × Z</span></div><div className="dimension-values">{['X', 'Y', 'Z'].map((axis, index) => <div key={axis}><span className={`dimension-${axis.toLowerCase()}`}>{axis}</span><strong>{model ? model.dimensions[index].toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '—'}</strong></div>)}</div></section>

          <section className="sidebar-section objects-section"><button className="section-title object-disclosure" aria-expanded={objectsOpen} onClick={() => setObjectsOpen(!objectsOpen)}><h3>DAFTAR OBJEK <span className="object-count">{model?.objects.length ?? 0}</span></h3>{objectsOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>{objectsOpen && (model ? <div className="objects-list">{model.objects.map(object => <div key={object.id} className={`object-row ${!object.visible ? 'object-hidden' : ''} ${selection?.id === object.id ? 'object-selected' : ''}`}><Box size={16} /><button className="object-select" disabled={!usable} aria-label={`Pilih ${object.name}`} aria-pressed={selection?.id === object.id} onClick={() => engine.current?.select(object.id)}>{object.name}<small>{count.format(object.triangles)} segitiga</small></button><button disabled={!usable} title={object.visible ? 'Sembunyikan objek' : 'Tampilkan objek'} aria-label={`${object.visible ? 'Sembunyikan' : 'Tampilkan'} ${object.name}`} aria-pressed={object.visible} onClick={() => toggleObject(object.id, !object.visible)}>{object.visible ? <Eye size={17} /> : <EyeOff size={17} />}</button></div>)}</div> : <div className="objects-empty"><Layers3 size={25} strokeWidth={1.2} /><p>Belum ada objek untuk ditampilkan</p></div>)}</section>
          <SelectionPanel selection={selection} disabled={!usable} onColor={color => engine.current?.setColor(color)} onReset={all => engine.current?.resetColor(all)} onFocus={() => { engine.current?.focusSelected(); syncVisibility(); }} onIsolate={() => { engine.current?.isolateSelected(); syncVisibility(); }} onShowAll={() => { engine.current?.showAll(); syncVisibility(); }} />
          <section className="sidebar-section"><div className="section-title"><h3>EXPLODED VIEW</h3></div><label className="field-label" htmlFor="explode-amount">Pemisahan komponen: {exploded}%</label><input id="explode-amount" className="full-range" type="range" min="0" max="100" value={exploded} disabled={!usable || (model?.objects.length ?? 0) < 2} onChange={event => { const value = Number(event.target.value); setExploded(value); if (value > 0) setMeasuring(false); engine.current?.setExploded(value / 100); }} /><button className="text-button" disabled={!usable || !exploded} onClick={() => { setExploded(0); engine.current?.setExploded(0); }}>Reset posisi komponen</button><p className="helper-text">{(model?.objects.length ?? 0) < 2 ? 'Memerlukan model dengan minimal dua objek terpisah.' : 'Pengukuran baru dinonaktifkan selama komponen terpisah. Dimensi tetap berdasarkan model asli.'}</p></section>
          <InspectionPanel disabled={!usable} selection={selection} unit={unit} onUnit={value => { setUnit(value); engine.current?.setUnit(value); }} measuring={measuring} onMeasuring={value => { if (exploded) { setError('Reset exploded view sebelum membuat pengukuran.'); return; } setMeasuring(value); engine.current?.setMeasureMode(value); }} measurements={measurements} pending={pending} onClear={() => engine.current?.clearMeasurements()} section={section} onSection={value => { setSection(value); engine.current?.setSection(value); }} onCapture={() => void capture()} />
          <HistoryPanel disabled={!ready || busy} revision={historyRevision} onOpen={file => void loadFile(file)} onError={setError} />

          <div className="sidebar-footer"><div className="privacy-note"><ShieldCheck size={19} /><div><strong>Model Anda tetap milik Anda.</strong><p>File diproses di browser, tanpa upload ke server. Penyimpanan lokal hanya jika Anda memilihnya.</p></div></div><a href="https://threejs.org/docs/pages/ThreeMFLoader.html" target="_blank" rel="noreferrer" className="format-note">Mendukung geometri & material 3MF <Maximize2 size={12} /></a></div>
        </aside>
  );

  return (
    <div className={`app-shell ${comparison ? 'comparison-viewer' : ''} ${active ? 'viewer-active' : 'viewer-inactive'}`} data-slot={slot} onPointerDownCapture={onActivate} onFocusCapture={onActivate}>
      <header className="app-header">
        {comparison && <button className={`slot-label ${active ? 'slot-active' : ''}`} aria-pressed={active} onClick={onActivate}>Model {slot}{active ? ' · aktif' : ' · pilih'}</button>}
        <a className="brand" href="/" aria-label="Forma beranda"><span className="brand-symbol"><Box size={23} strokeWidth={1.6} /></span><span>forma<span className="brand-period">.</span></span></a>
        <span className="header-divider" /><div className="product-name">3D Viewer <span className="version-badge">BETA</span></div>
        <div className="header-right"><span className="local-label"><ShieldCheck size={15} /> Diproses di perangkat Anda</span><button className="button button-primary header-upload" disabled={!ready || busy} onClick={() => input.current?.click()}><Upload size={16} /> Upload model</button></div>
      </header>

      <main className="workspace">
        <section className={`viewport ${dragging ? 'is-dragging' : ''}`}
          aria-label="Area viewer 3D"
          onDragEnter={event => { event.preventDefault(); if (event.dataTransfer.types.includes('Files')) { dragDepth.current++; setDragging(true); } }}
          onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = ready && !busy ? 'copy' : 'none'; }}
          onDragLeave={event => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }}
          onDrop={event => { event.preventDefault(); onActivate?.(); dragDepth.current = 0; setDragging(false); if (!ready || busy) return; if (event.dataTransfer.files.length !== 1) { setError('Pilih satu file model setiap kali upload.'); return; } void loadFile(event.dataTransfer.files[0]); }}>

          <div className="viewport-heading"><span className="workspace-icon"><Box size={16} /></span><div><h1>Ruang model</h1><p>{model ? model.name : 'Bawa ide Anda ke dalam dimensi baru'}</p></div></div>
          <button className="icon-button panel-toggle" aria-label={panelOpen ? 'Tutup panel model' : 'Buka panel model'} aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)}>{panelOpen ? <PanelRightClose size={19} /> : <PanelRightOpen size={19} />}</button>

          <div className="canvas-mount" ref={mount} />
          {!model && !busy && !fatal && <div className="empty-state">
            <div className="model-emblem"><div className="emblem-ring ring-one" /><div className="emblem-ring ring-two" /><Box size={60} strokeWidth={1} /><span className="emblem-spark" /></div>
            <span className="eyebrow">IDE ANDA. PERSPEKTIF BARU.</span>
            <h2>Setiap model punya cerita.<br /><span>Lihat dari semua sisi.</span></h2>
            <p>Upload file 3MF, STL, atau OBJ dan jelajahi setiap detailnya<br className="desktop-break" /> dalam ruang 3D interaktif.</p>
            <button className="button button-primary large" disabled={!ready} onClick={() => input.current?.click()}><Upload size={17} /> {ready ? 'Pilih file model' : 'Menyiapkan viewer…'}</button>
            <span className="drop-hint">atau tarik dan lepas file di sini <span>·</span> Maks. 50 MB</span>
            <div className="example-divider"><span />BELUM PUNYA MODEL?<span /></div>
            <button className="example-card" disabled={!ready} onClick={() => void openExample()}><span className="example-thumbnail"><img src="/images/preview_spiral_book_stand.png" alt="" /></span><span><strong>Coba model contoh</strong><small>Spiral book stand <span>·</span> 3MF</small></span><FolderOpen size={18} /></button>
          </div>}

          {fatal && <div className="fatal-state" role="alert"><AlertCircle size={30} /><h2>Viewer belum tersedia</h2><p>{fatal}</p><button className="button button-secondary" onClick={() => window.location.reload()}>Muat ulang</button></div>}
          {busy && <div className="loading-overlay" role="status"><LoaderCircle size={30} className="spin" /><strong>Menyiapkan model Anda</strong><span>{phase}</span><button className="button button-secondary" onClick={cancelLoad}>Batalkan pemuatan</button></div>}
          {dragging && <div className="drop-overlay"><Upload size={40} /><h2>Lepaskan model Anda di sini</h2><p>Satu file 3MF, STL, atau OBJ, maksimum 50 MB</p></div>}
          {error && <div className="error-toast" role="alert"><AlertCircle size={19} /><span>{error}</span><button aria-label="Tutup pesan kesalahan" onClick={() => setError(null)}><X size={16} /></button></div>}
          {model && !fatal && <div className="view-cube" aria-label="Pilihan sudut pandang"><span className="eyebrow">SUDUT PANDANG</span><div>{views.map(option => <button key={option.id} disabled={!usable} className={view === option.id ? 'active' : ''} title={option.label} aria-label={`Tampak ${option.label.toLowerCase()}`} onClick={() => switchView(option.id)}>{option.short}</button>)}</div></div>}

          <div className="viewport-bottom"><div className="axis-indicator" aria-label="Sumbu model"><span className="axis-y">Y</span><span className="axis-z">Z</span><span className="axis-x">X</span><i /><b /><em /></div><div className="viewport-toolbar" aria-label="Kontrol tampilan">
            <button disabled={!usable} title="Fit model ke layar" aria-label="Fit model ke layar" onClick={() => engine.current?.fit()}><Scan size={18} /><span>Fit</span></button>
            <button disabled={!usable} title="Reset kamera" aria-label="Reset kamera" onClick={() => switchView('perspective')}><RotateCcw size={17} /></button><span className="toolbar-divider" />
            <button disabled={!ready || busy} className={grid ? 'selected' : ''} aria-label="Tampilkan grid" aria-pressed={grid} onClick={() => { engine.current?.setGrid(!grid); setGrid(!grid); }}><Grid2X2 size={18} /></button>
            <button disabled={!usable} className={wireframe ? 'selected' : ''} aria-label="Tampilkan wireframe" aria-pressed={wireframe} onClick={() => { engine.current?.setWireframe(!wireframe); setWireframe(!wireframe); }}><Network size={18} /></button>
          </div><span className="viewport-tag">{wireframe ? 'WIREFRAME' : 'SOLID VIEW'}</span></div>
        </section>

        {comparison ? (active && panelHost ? createPortal(sidebar, panelHost) : null) : sidebar}
      </main>

      <footer className="app-footer"><div className="interaction-hints"><span><MousePointer2 size={13} /><b>Putar</b> Klik kiri + geser</span><span><Move size={13} /><b>Geser</b> Klik kanan + geser</span><span><ZoomIn size={13} /><b>Zoom</b> Scroll</span></div><div className="status"><span className={`status-dot ${busy ? 'working' : fatal ? 'failed' : ''}`} /><span>{fatal ? 'Viewer tidak tersedia' : busy ? 'Memproses model' : model ? `${visibleCount}/${model.objects.length} objek terlihat` : ready ? 'Siap menjelajah' : 'Memuat viewer'}</span><span className="footer-separator" /><span>Three.js</span></div></footer>
      <input className="sr-only" ref={input} type="file" accept=".3mf,.stl,.obj" aria-label="Pilih file model 3MF, STL, atau OBJ" onChange={event => { const file = event.target.files?.[0]; if (file) void loadFile(file); event.target.value = ''; }} />
    </div>
  );
}
