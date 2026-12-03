'use client';

import { formatLength, type Unit, type Section, type Measurement } from '@/lib/inspection';
import type { SelectionInfo } from '@/lib/model-session';

export default function InspectionPanel({ disabled, selection, unit, onUnit, measuring, onMeasuring, measurements, pending, onClear, section, onSection, onCapture }: {
  disabled: boolean; selection: SelectionInfo | null; unit: Unit; onUnit: (unit: Unit) => void;
  measuring: boolean; onMeasuring: (enabled: boolean) => void; measurements: Measurement[]; pending: boolean; onClear: () => void;
  section: Section; onSection: (section: Section) => void; onCapture: () => void;
}) {
  return <>
    <section className="sidebar-section inspection-panel"><div className="section-title"><h3>PENGUKURAN</h3><select aria-label="Satuan pengukuran" value={unit} onChange={event => onUnit(event.target.value as Unit)}>{['mm', 'cm', 'in'].map(value => <option key={value}>{value}</option>)}</select></div>
      {selection && <div className="helper-text">Dimensi {selection.name}<br />{selection.dimensions.map(value => formatLength(value, unit)).join(' × ')}</div>}
      <button className={`button full ${measuring ? 'button-primary' : 'button-secondary'}`} disabled={disabled} aria-pressed={measuring} onClick={() => onMeasuring(!measuring)}>{measuring ? 'Selesai mengukur' : 'Ukur dua titik'}</button>
      {measuring && <p className="helper-text">{pending ? 'Pilih titik kedua pada permukaan model.' : 'Pilih titik pertama pada permukaan model.'} Jarak dihitung lurus dalam ruang 3D.</p>}
      <ol className="measurement-list">{measurements.map(item => <li key={item.id}>Jarak {item.id}: <strong>{formatLength(item.distance, unit)}</strong></li>)}</ol>
      <button className="text-button" disabled={disabled || (!measurements.length && !pending)} onClick={onClear}>Hapus pengukuran</button>
    </section>
    <section className="sidebar-section inspection-panel"><div className="section-title"><h3>POTONGAN MELINTANG</h3></div><label className="checkbox-label"><input type="checkbox" checked={section.enabled} disabled={disabled} onChange={event => onSection({ ...section, enabled: event.target.checked })} />Aktifkan potongan</label>
      <div className="section-axis">{(['X', 'Y', 'Z'] as const).map(axis => <button disabled={disabled || !section.enabled} className={`button ${section.axis === axis ? 'button-primary' : 'button-secondary'}`} aria-pressed={section.axis === axis} key={axis} onClick={() => onSection({ ...section, axis })}>{axis}</button>)}</div>
      <label className="field-label" htmlFor="section-position">Posisi: {section.position}%</label><input id="section-position" className="full-range" type="range" min="0" max="100" value={section.position} disabled={disabled || !section.enabled} onChange={event => onSection({ ...section, position: Number(event.target.value) })} />
      <label className="checkbox-label"><input type="checkbox" checked={section.flipped} disabled={disabled || !section.enabled} onChange={event => onSection({ ...section, flipped: event.target.checked })} />Balik arah potongan</label>
      <button className="text-button" disabled={disabled} onClick={() => onSection({ enabled: false, axis: 'Z', position: 50, flipped: false })}>Reset potongan</button><p className="helper-text">Sumbu mengikuti model. Potongan tidak mengubah geometri dan belum memiliki permukaan penutup.</p>
    </section>
    <section className="sidebar-section"><button className="button button-secondary full" disabled={disabled} onClick={onCapture}>Simpan gambar PNG</button><p className="helper-text">Gambar menyertakan warna, grid, potongan, serta penanda pengukuran yang terlihat.</p></section>
  </>;
}
