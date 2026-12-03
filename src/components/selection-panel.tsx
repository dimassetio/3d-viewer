'use client';

import { useEffect, useState } from 'react';
import type { SelectionInfo } from '@/lib/model-session';

const palette = ['#B6EF78', '#EF4444', '#F59E0B', '#3B82F6', '#A855F7', '#FFFFFF', '#222222'];

export default function SelectionPanel({ selection, disabled, onColor, onReset, onFocus, onIsolate, onShowAll }: {
  selection: SelectionInfo | null; disabled: boolean;
  onColor: (hex: string) => void; onReset: (all: boolean) => void;
  onFocus: () => void; onIsolate: () => void; onShowAll: () => void;
}) {
  const [hex, setHex] = useState('#B6EF78');
  useEffect(() => { setHex(selection?.color ?? '#B6EF78'); }, [selection?.id, selection?.color]);
  return <section className="sidebar-section selection-panel">
    <div className="section-title"><h3>OBJEK TERPILIH</h3></div>
    {selection ? <>
      <strong className="selected-name">{selection.name}</strong>
      <div className="action-grid"><button disabled={disabled} className="button button-secondary" onClick={onFocus}>Fokus objek</button><button disabled={disabled} className="button button-secondary" onClick={onIsolate}>Isolasi objek</button></div>
      <label className="field-label" htmlFor="object-color">Warna objek</label>
      <div className="color-fields"><input id="object-color" aria-label="Pilih warna objek" type="color" disabled={disabled} value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#B6EF78'} onChange={event => onColor(event.target.value)} /><form onSubmit={event => { event.preventDefault(); if (/^#[0-9a-f]{6}$/i.test(hex)) onColor(hex); }}><input aria-label="Kode HEX warna" value={hex} disabled={disabled} maxLength={7} pattern="#[0-9A-Fa-f]{6}" onChange={event => setHex(event.target.value)} /><button disabled={disabled || !/^#[0-9a-f]{6}$/i.test(hex)} type="submit">Terapkan</button></form></div>
      <div className="color-palette">{palette.map(color => <button key={color} disabled={disabled} aria-label={`Warna ${color}`} title={color} style={{ background: color }} onClick={() => onColor(color)} />)}</div>
      <button className="text-button" disabled={disabled || !selection.color} onClick={() => onReset(false)}>Reset warna objek</button>
    </> : <p className="helper-text">Klik model atau pilih objek di daftar untuk mulai memeriksa dan memberi warna.</p>}
    <div className="selection-global"><button className="text-button" disabled={disabled} onClick={onShowAll}>Tampilkan semua</button><button className="text-button" disabled={disabled} onClick={() => onReset(true)}>Reset semua warna</button></div>
  </section>;
}
