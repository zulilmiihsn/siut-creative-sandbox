export const PLAYER_ALIASES = Object.freeze([
  'Si Gesit',
  'Jago Kertas',
  'Batu Karang',
  'Sang Juara',
  'Gunting Kilat',
  'Si Tangkas'
])

export const ROOM_CODE_PATTERN = /^[a-zA-Z0-9_-]{6}$/
export const MAX_NAME_LENGTH = 18
export const DEFAULT_PLAYER_NAME = 'Penantang'

const NAME_STORAGE_KEY = 'siut-name'
const SOUND_STORAGE_KEY = 'siut-sound'

export function getSavedPlayerName() {
  try {
    return sessionStorage.getItem(NAME_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setSavedPlayerName(name) {
  try {
    sessionStorage.setItem(NAME_STORAGE_KEY, name)
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function getStoredSoundEnabled() {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setStoredSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off')
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}
