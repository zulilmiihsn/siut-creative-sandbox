export const GESTURE_LABELS = Object.freeze({
  rock: 'Batu',
  scissors: 'Gunting',
  paper: 'Kertas'
})

export const IDLE_CAMERA_MS = 45000
export const RESULT_OVERLAY_MS = 3000
export const INVITE_FEEDBACK_MS = 2500

export const CAMERA_STATE_COPY = Object.freeze({
  off: ['Kamera mati', 'Aktifkan saat kamu siap. Video hanya tampil di perangkatmu.'],
  idle: ['Kamera diistirahatkan', 'Kamera mati otomatis untuk menghemat baterai.'],
  pending: ['Menunggu kamera', 'Izinkan akses kamera di browser.'],
  denied: ['Izin kamera ditolak', 'Izinkan kamera di pengaturan situs dan pengaturan privasi perangkat.'],
  busy: ['Kamera tidak tersedia', 'Tutup aplikasi kamera lain. Periksa penutup lensa dan tombol privasi kamera.'],
  interrupted: ['Gambar kamera terputus', 'Periksa tombol privasi atau pilih kamera lain.'],
  error: ['Deteksi tangan belum siap', 'Periksa koneksi dan aktifkan akselerasi grafis di browser, lalu coba lagi.']
})

export const FAILED_CAMERA_STATES = new Set(['denied', 'busy', 'interrupted', 'error'])
