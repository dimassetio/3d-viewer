'use client';

import { useEffect, useState } from 'react';
import { listHistory, clearHistory, removeHistory, type HistoryEntry } from '@/lib/history';

export default function HistoryPanel({ disabled, revision, onOpen, onError }: { disabled: boolean; revision: number; onOpen: (file: File) => void; onError: (message: string) => void }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [working, setWorking] = useState(false);
  const refresh = async () => { try { setEntries(await listHistory()); } catch { onError('Riwayat lokal tidak tersedia pada browser ini. Preview tetap dapat digunakan.'); } };
  useEffect(() => { let active = true; void listHistory().then(value => { if (active) setEntries(value); }).catch(() => {}); return () => { active = false; }; }, [revision]);
  const remove = async (id?: string) => {
    setWorking(true);
    try { if (id) await removeHistory(id); else await clearHistory(); await refresh(); }
    catch { onError('Riwayat tidak dapat dihapus. Coba kembali.'); }
    finally { setWorking(false); }
  };
  return <section className="sidebar-section"><div className="section-title"><h3>RIWAYAT LOKAL</h3></div><p className="helper-text">File asli tersimpan hanya di browser ini. Warna dan pengaturan preview tidak disimpan.</p>{!entries.length && <p className="helper-text">Belum ada file tersimpan.</p>}<div className="history-list">{entries.map(item => <div className="history-row" key={item.id}><button disabled={disabled || working} title={item.name} onClick={() => onOpen(new File([item.file], item.name))}>{item.name}<small>{(item.size / 1024).toFixed(1)} KB · {new Date(item.savedAt).toLocaleDateString('id-ID')}</small></button><button className="text-button" disabled={working} aria-label={`Hapus ${item.name}`} onClick={() => void remove(item.id)}>Hapus</button></div>)}</div><button className="text-button" disabled={!entries.length || working} onClick={() => void remove()}>Hapus semua riwayat</button></section>;
}
