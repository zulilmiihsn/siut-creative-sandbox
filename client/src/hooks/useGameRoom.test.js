import { describe, expect, test } from 'bun:test'
import { getArenaHint, getArenaStatus, getMatchupLabel, getOutcomeLabel } from './useGameRoom.js'

describe('useGameRoom pure copy helpers', () => {
  test('resolves matchup even when rival disconnected after round-result', () => {
    const result = {
      players: ['p1', 'p2'],
      gestures: { p1: 'rock', p2: 'scissors' },
      result: { type: 'win', winner: 'p1' }
    }
    expect(getMatchupLabel(result, 'p1', undefined)).toBe('Batu vs Gunting')
    expect(getOutcomeLabel(result, 'p1')).toBe('Kamu menang!')
    expect(getOutcomeLabel(result, 'p2')).toBe('Kamu kalah!')
  })

  test('formats draw outcome cleanly', () => {
    const result = {
      players: ['p1', 'p2'],
      gestures: { p1: 'paper', p2: 'paper' },
      result: { type: 'draw', winner: null }
    }
    expect(getOutcomeLabel(result, 'p1')).toBe('Seri!')
    expect(getMatchupLabel(result, 'p1', 'p2')).toBe('Kertas vs Kertas')
  })

  test('computes arena status and hints across lifecycle states', () => {
    expect(getArenaStatus({ connected: false })).toBe('Menyambung ulang…')
    expect(getArenaStatus({ connected: true, self: null })).toBe('Masuk arena…')
    expect(getArenaStatus({ connected: true, self: { id: 'a' }, rival: null })).toBe('Menunggu lawan')
    expect(getArenaStatus({ connected: true, self: { id: 'a' }, rival: { id: 'b' }, countdown: 2 })).toBe('Bersiap!')
    expect(getArenaStatus({ connected: true, self: { id: 'a' }, rival: { id: 'b' }, countdown: 0, playing: true, submitted: false })).toBe('Tunjukkan tanganmu!')
    expect(getArenaStatus({ connected: true, self: { id: 'a' }, rival: { id: 'b' }, countdown: 0, playing: true, submitted: true })).toBe('Terkunci! Tunggu lawan.')
    expect(getArenaHint({ rival: null })).toContain('Ajak teman')
    expect(getArenaHint({ rival: { id: 'b' }, camera: false })).toContain('Aktifkan kamera')
  })
})
