import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readSrc = (relPath) => readFile(new URL(`../src/${relPath}`, import.meta.url), 'utf8')

test('TemplateGallery does not call db.listTemplates() and preserves starter favorites loading with retry guard', async () => {
  const gallerySrc = await readSrc('components/projects/TemplateGallery.tsx')

  assert.doesNotMatch(
    gallerySrc,
    /\bdb\.listTemplates\s*\(/,
    'TemplateGallery must reuse the in-memory templates prop instead of scanning IndexedDB with db.listTemplates()',
  )

  assert.match(
    gallerySrc,
    /db\.getSetting\(STARTER_FAVORITES_SETTING_KEY\)[\s\S]*?LEGACY_STARTER_FAVORITES_SETTING_KEY/,
    'TemplateGallery must load starter favorites from STARTER_FAVORITES_SETTING_KEY with legacy fallback',
  )

  assert.match(
    gallerySrc,
    /const \[favoritesLoaded, setFavoritesLoaded\] = useState\(false\)/,
    'TemplateGallery must preserve the favoritesLoaded guard',
  )

  assert.match(
    gallerySrc,
    /if \(!favoritesLoaded\) setFavoriteLoadAttempt\(\(attempt\) => attempt \+ 1\)/,
    'TemplateGallery must preserve retry behavior when loading starter favorites fails',
  )

  assert.match(
    gallerySrc,
    /savedFavorites\[template\.id\] \?\? template\.favorite \?\? false/,
    'TemplateGallery must initialize saved favorites from the templates prop with local savedFavorites fallback',
  )
})

test('TemplateGallery memoizes TemplateThumbnail and HtmlTemplateThumbnail with valid React Hook order and stable template refs', async () => {
  const gallerySrc = await readSrc('components/projects/TemplateGallery.tsx')

  assert.match(
    gallerySrc,
    /const HtmlTemplateThumbnail = (?:React\.)?memo\(/,
    'HtmlTemplateThumbnail must be wrapped in React.memo / memo',
  )

  assert.match(
    gallerySrc,
    /const TemplateThumbnail = (?:React\.)?memo\(/,
    'TemplateThumbnail must be wrapped in React.memo / memo',
  )

  // Ensure useMemo runs before any early return in HtmlTemplateThumbnail
  const htmlThumbMatch = gallerySrc.match(
    /const HtmlTemplateThumbnail = (?:React\.)?memo\([\s\S]*?\n\}\)/,
  )
  assert.ok(htmlThumbMatch, 'Could not locate HtmlTemplateThumbnail definition')
  const htmlThumbBody = htmlThumbMatch[0]
  const htmlUseMemoIdx = htmlThumbBody.indexOf('useMemo(')
  const htmlFirstReturnIdx = htmlThumbBody.indexOf('return ')
  assert.ok(htmlUseMemoIdx !== -1 && htmlFirstReturnIdx !== -1, 'HtmlTemplateThumbnail must call useMemo and return JSX')
  assert.ok(
    htmlUseMemoIdx < htmlFirstReturnIdx,
    'HtmlTemplateThumbnail must call useMemo before any early return',
  )

  // Ensure useMemo runs before any early return in TemplateThumbnail
  const thumbMatch = gallerySrc.match(
    /const TemplateThumbnail = (?:React\.)?memo\([\s\S]*?\n\}\)/,
  )
  assert.ok(thumbMatch, 'Could not locate TemplateThumbnail definition')
  const thumbBody = thumbMatch[0]
  const thumbUseMemoIdx = thumbBody.indexOf('useMemo(')
  const thumbFirstReturnIdx = thumbBody.indexOf('return ')
  assert.ok(thumbUseMemoIdx !== -1 && thumbFirstReturnIdx !== -1, 'TemplateThumbnail must call useMemo and return JSX')
  assert.ok(
    thumbUseMemoIdx < thumbFirstReturnIdx,
    'TemplateThumbnail must call useMemo before any early return',
  )

  // Ensure entry.template references stay stable across favorite/search/category updates
  assert.match(
    gallerySrc,
    /const STARTER_TEMPLATE_DATA = new Map/,
    'Starter template data should be precomputed once to keep entry.template references stable',
  )
  assert.match(
    gallerySrc,
    /const savedTemplateDataCache = new WeakMap/,
    'Saved template data should be cached by Template reference to keep entry.template stable',
  )
})

test('TemplateGallery memoizes categoryCounts in a single pass and reuses it in select options and category pills', async () => {
  const gallerySrc = await readSrc('components/projects/TemplateGallery.tsx')

  assert.match(
    gallerySrc,
    /const categoryCounts = useMemo\(\(\) => \{[\s\S]*?for \(const entry of entries\)[\s\S]*?\}, \[entries\]\)/,
    'TemplateGallery must compute categoryCounts in a single useMemo pass over entries',
  )

  const countLookups = gallerySrc.match(/categoryCounts\.get\(/g) ?? []
  assert.ok(
    countLookups.length >= 2,
    `Expected categoryCounts.get(...) to be reused in both select options and category pills, found ${countLookups.length}`,
  )

  assert.doesNotMatch(
    gallerySrc,
    /entries\.filter\(\(e\) => e\.category ===/,
    'TemplateGallery must not run entries.filter per category during render',
  )
})

test('Saved favorite toggles sync back through TemplateGallery, TemplateDropdown, and App.tsx', async () => {
  const [gallerySrc, dropdownSrc, appSrc] = await Promise.all([
    readSrc('components/projects/TemplateGallery.tsx'),
    readSrc('components/projects/TemplateDropdown.tsx'),
    readSrc('App.tsx'),
  ])

  assert.match(
    gallerySrc,
    /onToggleTemplateFavorite\?:\s*\(id:\s*string,\s*favorite:\s*boolean\)\s*=>\s*void/,
    'TemplateGalleryProps must accept optional onToggleTemplateFavorite callback',
  )

  assert.match(
    gallerySrc,
    /await db\.updateTemplate\(entry\.id, \{ favorite: nextFavorite \}\)[\s\S]*?onToggleTemplateFavorite\?\.\(entry\.id, nextFavorite\)/,
    'TemplateGallery must invoke onToggleTemplateFavorite after db.updateTemplate succeeds',
  )

  assert.match(
    dropdownSrc,
    /onToggleTemplateFavorite\?:\s*\(id:\s*string,\s*favorite:\s*boolean\)\s*=>\s*void/,
    'TemplateDropdownProps must accept optional onToggleTemplateFavorite callback',
  )

  assert.match(
    dropdownSrc,
    /<TemplateGallery[\s\S]*?onToggleTemplateFavorite=\{onToggleTemplateFavorite\}[\s\S]*?\/>/,
    'TemplateDropdown must forward onToggleTemplateFavorite to TemplateGallery',
  )

  assert.match(
    appSrc,
    /const handleToggleTemplateFavorite = useCallback\(\(id:\s*string,\s*favorite:\s*boolean\)\s*=>\s*\{[\s\S]*?setTemplates\(/,
    'App.tsx must define handleToggleTemplateFavorite to update templates state',
  )

  assert.match(
    appSrc,
    /<TemplateDropdown[\s\S]*?onToggleTemplateFavorite=\{handleToggleTemplateFavorite\}[\s\S]*?\/>/,
    'App.tsx must pass handleToggleTemplateFavorite to TemplateDropdown',
  )

  assert.match(
    appSrc,
    /<TemplateGallery[\s\S]*?onToggleTemplateFavorite=\{handleToggleTemplateFavorite\}[\s\S]*?\/>/,
    'App.tsx must pass handleToggleTemplateFavorite to TemplateGallery',
  )
})
