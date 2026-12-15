import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSearch } from '../src/lib/search-text.ts'

test('normalizeSearch ignora acentos, caixa e espaços nas pontas', () => {
  assert.equal(normalizeSearch('  Comemoração '), 'comemoracao')
  assert.equal(normalizeSearch('LÁPIS'), normalizeSearch('lapis'))
})
