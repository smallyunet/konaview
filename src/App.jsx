import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Grid2X2,
  Heart,
  Image as ImageIcon,
  Info,
  Maximize2,
  Minimize2,
  RefreshCw,
  Rows3,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Tags,
  Trophy,
  X,
  ZoomIn,
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://konachan-browser-api.smallyu.workers.dev'
const FAVORITES_KEY = 'konaview:favorites'
const SEEN_KEY = 'konaview:seen'
const HIDE_SEEN_KEY = 'konaview:hide-seen'
const HOVER_PREVIEW_KEY = 'konaview:hover-preview'
const CARD_DETAILS_KEY = 'konaview:card-details'
const LAYOUT_KEY = 'konaview:layout'
const SEEN_HISTORY_LIMIT = 20_000
const LOADING_FEEDBACK_DELAY = 300
const INITIAL_VISIBLE_POST_TARGET = 12
const MAX_POST_PAGE = 1000

const views = [
  { id: 'latest', label: 'Latest' },
  { id: 'popular', label: 'Popular' },
  { id: 'random', label: 'Random' },
  { id: 'tags', label: 'Tags' },
  { id: 'favorites', label: 'Favorites' },
]

const popularPeriods = [
  { id: '1d', label: '1D' },
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
  { id: '1y', label: '1Y' },
]

const trendingTagPeriods = [
  { id: 'day', label: '1D' },
  { id: 'week', label: '1W' },
  { id: 'month', label: '1M' },
]

const aspectOptions = [
  { id: 'all', label: 'All formats' },
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'ultrawide', label: 'Ultrawide' },
]

const scoreOptions = [
  { value: 0, label: 'Any' },
  { value: 10, label: '10+' },
  { value: 25, label: '25+' },
  { value: 50, label: '50+' },
  { value: 100, label: '100+' },
  { value: 250, label: '250+' },
]

const initialMinScores = Object.fromEntries(views.map(item => [item.id, 0]))

function readFavorites() {
  try {
    return JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
  } catch {
    return []
  }
}

function readSeen() {
  try {
    const ids = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')
    return Array.isArray(ids) ? ids.filter(Number.isFinite) : []
  } catch {
    return []
  }
}

function readHideSeen() {
  try {
    return localStorage.getItem(HIDE_SEEN_KEY) !== 'false'
  } catch {
    return true
  }
}

function readHoverPreview() {
  try {
    return localStorage.getItem(HOVER_PREVIEW_KEY) !== 'false'
  } catch {
    return true
  }
}

function readCardDetails() {
  try {
    return localStorage.getItem(CARD_DETAILS_KEY) === 'true'
  } catch {
    return false
  }
}

function readLayout() {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'single' ? 'single' : 'grid'
  } catch {
    return 'grid'
  }
}

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null
}

function canUseFullscreen() {
  if (typeof document === 'undefined') return false
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled
  if (enabled === false) return false
  return Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)
}

function scrollToPageTop(smooth = true) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: smooth && !reduceMotion ? 'smooth' : 'auto',
  })
}

function positionHoverPreview(event) {
  const card = event.currentTarget
  const bounds = card.getBoundingClientRect()
  const scaledOverflow = bounds.width * 0.26
  const safeInset = 16
  let origin = 'center center'

  if (bounds.left < scaledOverflow + safeInset) origin = 'left center'
  else if (window.innerWidth - bounds.right < scaledOverflow + safeInset) origin = 'right center'

  card.style.setProperty('--hover-preview-origin', origin)
}

function formatBytes(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown'
  const units = ['B', 'KB', 'MB', 'GB']
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const amount = bytes / (1024 ** unitIndex)
  return `${amount.toFixed(amount >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

function formatDate(value) {
  if (!value) return 'Unknown'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Unknown'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function sourceLabel(value) {
  try {
    return new URL(value).hostname.replace(/^www\./, '')
  } catch {
    return 'Original source'
  }
}

function tagTypeLabel(type) {
  if (type === 1) return 'Artist'
  if (type === 3) return 'Series'
  if (type === 4) return 'Character'
  return 'Tag'
}

function getMasonryColumnCount() {
  if (typeof window === 'undefined') return 4
  if (window.matchMedia('(max-width: 420px)').matches) return 1
  if (window.matchMedia('(width < 960px)').matches) return 2
  if (window.matchMedia('(width < 1440px)').matches) return 3
  return 4
}

function getWallpaperAspect(post) {
  const hasSampleDimensions = post.sampleWidth > 0 && post.sampleHeight > 0
  const width = hasSampleDimensions ? post.sampleWidth : post.width
  const height = hasSampleDimensions ? post.sampleHeight : post.height
  return width > 0 && height > 0 ? width / height : 1
}

function distributePostsIntoColumns(posts, columnCount) {
  const columns = Array.from({ length: columnCount }, () => [])
  const columnHeights = Array(columnCount).fill(0)

  posts.forEach(post => {
    let shortestColumn = 0
    for (let index = 1; index < columnCount; index += 1) {
      if (columnHeights[index] < columnHeights[shortestColumn]) shortestColumn = index
    }

    columns[shortestColumn].push(post)
    // The normalized gap keeps columns balanced without measuring the DOM. Since
    // posts are processed in order, appending a new batch never moves old cards.
    columnHeights[shortestColumn] += 1 / getWallpaperAspect(post) + 0.05
  })

  return columns
}

function App() {
  const [view, setView] = useState('latest')
  const [aspect, setAspect] = useState('all')
  const [minScores, setMinScores] = useState(initialMinScores)
  const [query, setQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [postBatches, setPostBatches] = useState([])
  const [favorites, setFavorites] = useState(readFavorites)
  const [seenIds, setSeenIds] = useState(readSeen)
  const [hideSeen, setHideSeen] = useState(readHideSeen)
  const [hoverPreview, setHoverPreview] = useState(readHoverPreview)
  const [showCardDetails, setShowCardDetails] = useState(readCardDetails)
  const [layout, setLayout] = useState(readLayout)
  const [fullscreenSupported] = useState(canUseFullscreen)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [seenFilterBaseline, setSeenFilterBaseline] = useState(readSeen)
  const [page, setPage] = useState(1)
  // The first request starts in an effect, so treat the initial render as
  // pending to avoid briefly showing the empty state before that effect runs.
  const [loading, setLoading] = useState(true)
  const [showLoadingFeedback, setShowLoadingFeedback] = useState(false)
  const [unseenSearchTarget, setUnseenSearchTarget] = useState(INITIAL_VISIBLE_POST_TARGET)
  const [manualRefreshRequested, setManualRefreshRequested] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [randomKey, setRandomKey] = useState(0)
  const [popularPeriod, setPopularPeriod] = useState('1w')
  const [tagRankingMode, setTagRankingMode] = useState('trending')
  const [trendingTagPeriod, setTrendingTagPeriod] = useState('week')
  const [rankedTags, setRankedTags] = useState([])
  const [rankedTagsLoading, setRankedTagsLoading] = useState(false)
  const [rankedTagsError, setRankedTagsError] = useState('')
  const [tagSuggestions, setTagSuggestions] = useState([])
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [masonryColumnCount, setMasonryColumnCount] = useState(getMasonryColumnCount)
  const galleryRef = useRef(null)
  const enteredGalleryImages = useRef(new WeakMap())
  const sentinelRef = useRef(null)
  const requestGenerationRef = useRef(0)
  const minScore = minScores[view] ?? 0
  const setMinScore = value => {
    setMinScores(current => ({ ...current, [view]: value }))
  }

  useEffect(() => {
    const updateColumnCount = () => setMasonryColumnCount(getMasonryColumnCount())
    window.addEventListener('resize', updateColumnCount)
    return () => window.removeEventListener('resize', updateColumnCount)
  }, [])

  useEffect(() => {
    if (!fullscreenSupported) return undefined
    const syncFullscreenState = () => setIsFullscreen(Boolean(getFullscreenElement()))
    document.addEventListener('fullscreenchange', syncFullscreenState)
    document.addEventListener('webkitfullscreenchange', syncFullscreenState)
    syncFullscreenState()
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState)
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState)
    }
  }, [fullscreenSupported])

  const fetchPosts = useCallback(async (nextPage, replace = false) => {
    if (view === 'favorites' || view === 'tags') return
    const generation = replace ? requestGenerationRef.current + 1 : requestGenerationRef.current
    if (replace) {
      requestGenerationRef.current = generation
      setUnseenSearchTarget(INITIAL_VISIBLE_POST_TARGET)
      setPostBatches([])
      setHasMore(true)
    }
    setLoading(true)
    setError('')

    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: '36',
        sort: view,
        aspect,
      })
      if (activeQuery) params.set('tags', activeQuery)
      if (minScore > 0) params.set('minScore', String(minScore))
      if (view === 'random') params.set('shuffle', String(randomKey))
      if (view === 'popular') {
        params.set('period', popularPeriod)
      }

      const response = await fetch(`${API_BASE}/posts?${params}`)
      if (!response.ok) throw new Error(`Request failed with ${response.status}`)
      const data = await response.json()
      if (generation !== requestGenerationRef.current) return
      setPostBatches(current => {
        if (replace) return data.posts.length > 0 ? [data.posts] : []
        const existingIds = new Set(current.flatMap(batch => batch.map(post => post.id)))
        const nextBatch = data.posts.filter(post => !existingIds.has(post.id))
        return nextBatch.length > 0 ? [...current, nextBatch] : current
      })
      setHasMore(data.posts.length > 0 && data.hasMore)
    } catch {
      if (generation !== requestGenerationRef.current) return
      setError('KonaView could not reach the image service. Please try again in a moment.')
    } finally {
      if (generation === requestGenerationRef.current) setLoading(false)
    }
  }, [activeQuery, aspect, minScore, popularPeriod, randomKey, view])

  useEffect(() => {
    if (view === 'favorites' || view === 'tags') {
      requestGenerationRef.current += 1
      setLoading(false)
      return
    }
    setSeenFilterBaseline(seenIds)
    setPage(1)
    setHasMore(true)
    fetchPosts(1, true)
    // Refresh the seen snapshot only when the list context changes. Newly seen
    // cards stay in place for the rest of the current browsing session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPosts, view])

  const fetchRankedTags = useCallback(async signal => {
    setRankedTagsLoading(true)
    setRankedTagsError('')
    setRankedTags([])

    try {
      const params = new URLSearchParams({ mode: tagRankingMode, limit: '60' })
      if (tagRankingMode === 'trending') params.set('period', trendingTagPeriod)
      const response = await fetch(`${API_BASE}/tag-rankings?${params}`, { signal })
      if (!response.ok) throw new Error(`Request failed with ${response.status}`)
      const data = await response.json()
      setRankedTags(Array.isArray(data.tags) ? data.tags : [])
    } catch (fetchError) {
      if (fetchError.name !== 'AbortError') {
        setRankedTags([])
        setRankedTagsError('KonaView could not load tag rankings. Please try again in a moment.')
      }
    } finally {
      if (!signal.aborted) setRankedTagsLoading(false)
    }
  }, [tagRankingMode, trendingTagPeriod])

  useEffect(() => {
    if (view !== 'tags') return undefined
    const controller = new AbortController()
    fetchRankedTags(controller.signal)
    return () => controller.abort()
  }, [fetchRankedTags, view])

  useEffect(() => {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites))
  }, [favorites])

  useEffect(() => {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seenIds))
  }, [seenIds])

  useEffect(() => {
    localStorage.setItem(HIDE_SEEN_KEY, String(hideSeen))
  }, [hideSeen])

  useEffect(() => {
    localStorage.setItem(HOVER_PREVIEW_KEY, String(hoverPreview))
  }, [hoverPreview])

  useEffect(() => {
    localStorage.setItem(CARD_DETAILS_KEY, String(showCardDetails))
  }, [showCardDetails])

  useEffect(() => {
    localStorage.setItem(LAYOUT_KEY, layout)
  }, [layout])

  const sourcePosts = useMemo(
    () => view === 'favorites' ? favorites : postBatches.flat(),
    [favorites, postBatches, view],
  )
  const scoreFilteredPosts = useMemo(
    () => minScore > 0 ? sourcePosts.filter(post => post.score >= minScore) : sourcePosts,
    [minScore, sourcePosts],
  )
  const aspectFilteredPosts = useMemo(() => scoreFilteredPosts.filter(post => {
    const ratio = post.width / post.height
    if (aspect === 'landscape') return ratio >= 1.2
    if (aspect === 'portrait') return ratio < 0.9
    if (aspect === 'ultrawide') return ratio >= 1.75
    return true
  }), [aspect, scoreFilteredPosts])
  const seenSet = useMemo(() => new Set(seenIds), [seenIds])
  const filteredSeenSet = useMemo(
    () => new Set(seenFilterBaseline),
    [seenFilterBaseline],
  )
  const visiblePosts = useMemo(
    () => view === 'favorites' || !hideSeen
      ? aspectFilteredPosts
      : aspectFilteredPosts.filter(post => !filteredSeenSet.has(post.id)),
    [aspectFilteredPosts, filteredSeenSet, hideSeen, view],
  )
  const hiddenSeenCount = view === 'favorites' || !hideSeen
    ? 0
    : aspectFilteredPosts.length - visiblePosts.length
  const shouldAutoFillUnseen = view !== 'favorites'
    && view !== 'tags'
    && !error
    && hideSeen
    && visiblePosts.length < unseenSearchTarget
    && hasMore
    && page < MAX_POST_PAGE
  const loadingFeedbackPending = loading || shouldAutoFillUnseen
  const searchingPastSeen = hideSeen
    && hiddenSeenCount > 0
    && visiblePosts.length < unseenSearchTarget
  const galleryColumnCount = layout === 'single' ? 1 : masonryColumnCount
  const masonryColumns = useMemo(
    () => distributePostsIntoColumns(visiblePosts, galleryColumnCount),
    [galleryColumnCount, visiblePosts],
  )

  const selectedIndex = visiblePosts.findIndex(post => post.id === selectedId)
  const selectedPost = selectedIndex >= 0 ? visiblePosts[selectedIndex] : null
  const showGallery = view !== 'tags' && !error && visiblePosts.length > 0
  const observeGallery = showGallery && !selectedPost

  useEffect(() => {
    if (!loadingFeedbackPending) {
      setShowLoadingFeedback(false)
      return undefined
    }

    const timer = window.setTimeout(() => {
      setShowLoadingFeedback(true)
    }, LOADING_FEEDBACK_DELAY)

    return () => window.clearTimeout(timer)
  }, [loadingFeedbackPending])

  useEffect(() => {
    if (!loadingFeedbackPending && !rankedTagsLoading) {
      setManualRefreshRequested(false)
    }
  }, [loadingFeedbackPending, rankedTagsLoading])

  useEffect(() => {
    if (loading || !shouldAutoFillUnseen) return
    const nextPage = page + 1
    setPage(nextPage)
    fetchPosts(nextPage)
  }, [fetchPosts, loading, page, shouldAutoFillUnseen])

  useEffect(() => {
    if (
      !sentinelRef.current
      || loading
      || shouldAutoFillUnseen
      || visiblePosts.length === 0
      || !hasMore
      || page >= MAX_POST_PAGE
      || error
      || view === 'favorites'
      || view === 'tags'
    ) return
    const observer = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) return
      // Keep one search active across pages containing only seen wallpapers.
      // End it when at least one new wallpaper arrives, or pagination stops.
      setUnseenSearchTarget(Math.max(INITIAL_VISIBLE_POST_TARGET, visiblePosts.length + 1))
      const nextPage = page + 1
      setPage(nextPage)
      fetchPosts(nextPage)
    }, { rootMargin: '500px' })
    observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [error, fetchPosts, hasMore, loading, page, shouldAutoFillUnseen, view, visiblePosts.length])

  const openViewer = postId => setSelectedId(postId)

  const markSeen = useCallback((...postIds) => {
    setSeenIds(current => {
      const seen = new Set(current)
      const added = postIds.filter(id => !seen.has(id))
      return added.length > 0 ? [...added, ...current].slice(0, SEEN_HISTORY_LIMIT) : current
    })
  }, [])

  useEffect(() => {
    if (!observeGallery) {
      enteredGalleryImages.current = new WeakMap()
      return
    }
    const gallery = galleryRef.current
    const unseenImage = '.wallpaper-card:not(.seen) img[data-post-id]'
    const observer = new IntersectionObserver(entries => {
      if (document.visibilityState !== 'visible') return
      const postIds = new Set()
      const scrollY = window.scrollY
      const enteredImages = enteredGalleryImages.current
      for (const entry of entries) {
        const image = entry.target
        const entryScrollY = enteredImages.get(image)
        const passedViewport = entry.rootBounds && entry.boundingClientRect.bottom <= entry.rootBounds.top
        if (entry.isIntersecting && !passedViewport) {
          if (entryScrollY === undefined) enteredImages.set(image, scrollY)
          continue
        }

        enteredImages.delete(image)
        if (passedViewport && entryScrollY !== undefined && scrollY > entryScrollY) {
          postIds.add(Number(image.dataset.postId))
          observer.unobserve(image)
        }
      }
      if (postIds.size > 0) markSeen(...postIds)
    })

    const handleImageLoad = event => {
      if (document.visibilityState === 'visible' && event.target.matches(unseenImage)) {
        observer.observe(event.target)
      }
    }
    const updateObservedImages = () => {
      observer.disconnect()
      observer.takeRecords()
      if (document.visibilityState !== 'visible') return
      for (const image of gallery.querySelectorAll(unseenImage)) {
        if (image.complete && image.naturalWidth > 0) observer.observe(image)
      }
    }
    const handleVisibilityChange = () => {
      enteredGalleryImages.current = new WeakMap()
      updateObservedImages()
    }

    gallery.addEventListener('load', handleImageLoad, true)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    updateObservedImages()
    return () => {
      gallery.removeEventListener('load', handleImageLoad, true)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      observer.disconnect()
      observer.takeRecords()
    }
  }, [markSeen, masonryColumns, observeGallery])

  const closeViewer = useCallback(() => {
    setSelectedId(null)
  }, [])

  const toggleHideSeen = () => {
    if (!hideSeen) setSeenFilterBaseline(seenIds)
    setHideSeen(current => !current)
  }

  useEffect(() => {
    const token = query.trim().split(/\s+/).at(-1) || ''
    if (token.length < 2) {
      setTagSuggestions([])
      setActiveSuggestion(-1)
      return undefined
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${API_BASE}/tags?query=${encodeURIComponent(token)}`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Request failed with ${response.status}`)
        const data = await response.json()
        setTagSuggestions(Array.isArray(data.tags) ? data.tags : [])
        setActiveSuggestion(-1)
      } catch (fetchError) {
        if (fetchError.name !== 'AbortError') setTagSuggestions([])
      }
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  useEffect(() => {
    if (selectedPost) markSeen(selectedPost.id)
  }, [markSeen, selectedPost])

  useEffect(() => {
    if (!selectedPost) return
    const handleKey = event => {
      if (event.key === 'Escape') closeViewer()
      if (event.key === 'ArrowLeft' && selectedIndex > 0) {
        setSelectedId(visiblePosts[selectedIndex - 1].id)
      }
      if (event.key === 'ArrowRight' && selectedIndex < visiblePosts.length - 1) {
        setSelectedId(visiblePosts[selectedIndex + 1].id)
      }
    }
    window.addEventListener('keydown', handleKey)
    document.body.classList.add('modal-open')
    return () => {
      window.removeEventListener('keydown', handleKey)
      document.body.classList.remove('modal-open')
    }
  }, [closeViewer, selectedIndex, selectedPost, visiblePosts])

  const toggleFavorite = post => {
    setFavorites(current => current.some(item => item.id === post.id)
      ? current.filter(item => item.id !== post.id)
      : [post, ...current])
  }

  const saveFavorite = post => {
    setFavorites(current => current.some(item => item.id === post.id)
      ? current
      : [post, ...current])
  }

  const searchFor = value => {
    const nextQuery = value.trim()
    setQuery(nextQuery)
    setActiveQuery(nextQuery)
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    if (view !== 'latest') setView('latest')
  }

  const selectSuggestion = name => {
    const tokens = query.trim().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) tokens.push(name)
    else tokens[tokens.length - 1] = name
    searchFor(tokens.join(' '))
  }

  const submitSearch = event => {
    event.preventDefault()
    if (suggestionsOpen && activeSuggestion >= 0 && tagSuggestions[activeSuggestion]) {
      selectSuggestion(tagSuggestions[activeSuggestion].name)
      return
    }
    searchFor(query)
  }

  const handleSearchKeyDown = event => {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveSuggestion(-1)
      return
    }
    if (tagSuggestions.length === 0 || !suggestionsOpen) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveSuggestion(current => (current + 1) % tagSuggestions.length)
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveSuggestion(current => current <= 0 ? tagSuggestions.length - 1 : current - 1)
    }
  }

  const refreshCurrentView = () => {
    if (view !== 'favorites') setManualRefreshRequested(true)
    scrollToPageTop(false)
    if (view === 'random') {
      setRandomKey(current => current + 1)
      return
    }
    if (view === 'tags') {
      fetchRankedTags(new AbortController().signal)
      return
    }
    if (view === 'favorites') {
      setFavorites(readFavorites())
      return
    }

    setSeenFilterBaseline(seenIds)
    setPage(1)
    setHasMore(true)
    fetchPosts(1, true)
  }

  const refreshPending = manualRefreshRequested || (view === 'tags' && rankedTagsLoading)
  const refreshing = manualRefreshRequested && (view === 'tags' || showLoadingFeedback)

  const toggleFullscreen = async () => {
    if (!fullscreenSupported) return
    try {
      if (getFullscreenElement()) {
        const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen
        await exitFullscreen?.call(document)
        return
      }
      const root = document.documentElement
      const requestFullscreen = root.requestFullscreen || root.webkitRequestFullscreen
      await requestFullscreen?.call(root)
    } catch {
      // Fullscreen can still be denied by browser or embedding permissions.
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#gallery-content">Skip to gallery</a>
      <header className="topbar">
        <a className="brand" href="./" aria-label="KonaView home">
          <span className="brand-mark"><Sparkles size={18} strokeWidth={2.2} /></span>
          <span>KonaView</span>
        </a>

        <form
          className="search"
          onSubmit={submitSearch}
          onFocus={() => setSuggestionsOpen(true)}
          onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSuggestionsOpen(false)
          }}
          role="search"
        >
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="search-input">Search characters, series, or artists</label>
          <input
            id="search-input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search characters, series, artists…"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestionsOpen && tagSuggestions.length > 0}
            aria-controls="tag-suggestions"
            aria-activedescendant={activeSuggestion >= 0 ? `tag-suggestion-${activeSuggestion}` : undefined}
          />
          {query && (
            <button type="button" className="icon-button compact" onClick={() => { setQuery(''); setActiveQuery(''); setTagSuggestions([]) }} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
          <kbd>Enter</kbd>
          {suggestionsOpen && tagSuggestions.length > 0 && (
            <div className="tag-suggestions" id="tag-suggestions" role="listbox" aria-label="Tag suggestions">
              {tagSuggestions.map((tag, index) => (
                <button
                  type="button"
                  role="option"
                  id={`tag-suggestion-${index}`}
                  aria-selected={activeSuggestion === index}
                  className={activeSuggestion === index ? 'active' : ''}
                  key={tag.name}
                  onMouseEnter={() => setActiveSuggestion(index)}
                  onClick={() => selectSuggestion(tag.name)}
                >
                  <span><strong>{tag.name.replaceAll('_', ' ')}</strong><small>{tagTypeLabel(tag.type)}</small></span>
                  <span className="suggestion-count">{tag.count.toLocaleString()}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="topbar-end">
          <button
            type="button"
            className="icon-button topbar-action topbar-scroll-top"
            onClick={() => scrollToPageTop()}
            aria-label="Back to top"
            title="Back to top"
          >
            <ArrowUp size={17} aria-hidden="true" />
          </button>
          {fullscreenSupported && (
            <button
              type="button"
              className={`icon-button topbar-action topbar-fullscreen ${isFullscreen ? 'active' : ''}`}
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen
                ? <Minimize2 size={17} aria-hidden="true" />
                : <Maximize2 size={17} aria-hidden="true" />}
            </button>
          )}
          <button
            type="button"
            className={`icon-button topbar-action topbar-refresh ${refreshing ? 'refreshing' : ''}`}
            onClick={refreshCurrentView}
            disabled={refreshPending}
            aria-label="Refresh current view"
            title="Refresh current view"
          >
            <RefreshCw size={17} aria-hidden="true" />
          </button>
          <a className="source-link" href="https://konachan.net" target="_blank" rel="noreferrer" aria-label="Konachan">
            Konachan <ExternalLink size={14} />
          </a>
        </div>
      </header>

      <main id="gallery-content">
        <h1 className="sr-only">KonaView wallpaper gallery</h1>
        <section className="gallery-toolbar" aria-label="Gallery controls">
          <div className="view-tabs" role="tablist" aria-label="Gallery view">
            {views.map(item => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={view === item.id}
                className={view === item.id ? 'active' : ''}
                onClick={() => {
                  if (item.id === 'random' && view === 'random') {
                    setRandomKey(current => current + 1)
                    return
                  }
                  if (item.id === 'popular' || item.id === 'tags') {
                    setQuery('')
                    setActiveQuery('')
                  }
                  setView(item.id)
                }}
                aria-label={item.id === 'random' && view === 'random' ? 'Random, shuffle again' : item.label}
              >
                {item.id === 'latest' && <Clock3 size={15} />}
                {item.id === 'popular' && <Flame size={15} />}
                {item.id === 'random' && <Shuffle size={15} />}
                {item.id === 'tags' && <Tags size={15} />}
                {item.id === 'favorites' && <Heart size={15} />}
                {item.label}
                {item.id === 'favorites' && favorites.length > 0 && <span className="count">{favorites.length}</span>}
              </button>
            ))}
          </div>

          <div className="toolbar-actions">
            {view === 'popular' && (
              <div className="period-filter" role="group" aria-label="Popular period">
                {popularPeriods.map(period => (
                  <button
                    key={period.id}
                    type="button"
                    className={popularPeriod === period.id ? 'active' : ''}
                    aria-pressed={popularPeriod === period.id}
                    onClick={() => setPopularPeriod(period.id)}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
            )}
            {view === 'tags' && (
              <>
                <div className="period-filter" role="group" aria-label="Tag ranking">
                  <button
                    type="button"
                    className={tagRankingMode === 'trending' ? 'active' : ''}
                    aria-pressed={tagRankingMode === 'trending'}
                    onClick={() => setTagRankingMode('trending')}
                  >
                    Trending
                  </button>
                  <button
                    type="button"
                    className={tagRankingMode === 'top' ? 'active' : ''}
                    aria-pressed={tagRankingMode === 'top'}
                    onClick={() => setTagRankingMode('top')}
                  >
                    Top
                  </button>
                </div>
                {tagRankingMode === 'trending' && (
                  <div className="period-filter" role="group" aria-label="Trending tags period">
                    {trendingTagPeriods.map(period => (
                      <button
                        key={period.id}
                        type="button"
                        className={trendingTagPeriod === period.id ? 'active' : ''}
                        aria-pressed={trendingTagPeriod === period.id}
                        onClick={() => setTrendingTagPeriod(period.id)}
                      >
                        {period.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            {view !== 'favorites' && view !== 'tags' && (
              <button
                type="button"
                className={`seen-filter ${hideSeen ? 'active' : ''}`}
                aria-pressed={hideSeen}
                onClick={toggleHideSeen}
                title={hideSeen && hiddenSeenCount > 0 ? `${hiddenSeenCount} seen hidden` : undefined}
              >
                <EyeOff size={16} aria-hidden="true" />
                Hide seen
                {hideSeen && hiddenSeenCount > 0 && <span className="count">{hiddenSeenCount}</span>}
              </button>
            )}
            {view !== 'tags' && (
              <button
                type="button"
                className={`preference-toggle hover-preview-toggle ${hoverPreview ? 'active' : ''}`}
                aria-label="Hover zoom"
                aria-pressed={hoverPreview}
                onClick={() => setHoverPreview(current => !current)}
                title={`${hoverPreview ? 'Disable' : 'Enable'} enlarged previews on hover`}
              >
                <ZoomIn size={16} aria-hidden="true" />
                <span className="hover-preference-label">Hover zoom</span>
              </button>
            )}
            {view !== 'tags' && (
              <button
                type="button"
                className={`preference-toggle card-details-toggle ${showCardDetails ? 'active' : ''}`}
                aria-label="Card details"
                aria-pressed={showCardDetails}
                onClick={() => setShowCardDetails(current => !current)}
                title={`${showCardDetails ? 'Hide' : 'Show'} image details`}
              >
                <Info size={16} aria-hidden="true" />
                <span className="hover-preference-label">Card details</span>
              </button>
            )}
            {view !== 'tags' && (
              <button
                type="button"
                className={`preference-toggle layout-toggle ${layout === 'single' ? 'active' : ''}`}
                aria-label="Single column"
                aria-pressed={layout === 'single'}
                onClick={() => setLayout(current => current === 'single' ? 'grid' : 'single')}
                title={`Switch to ${layout === 'single' ? 'grid' : 'single-column'} layout`}
              >
                {layout === 'single'
                  ? <Rows3 size={16} aria-hidden="true" />
                  : <Grid2X2 size={16} aria-hidden="true" />}
                <span className="preference-label">Single column</span>
              </button>
            )}
            {view !== 'tags' && (
              <div className="format-filter score-filter">
                <Trophy size={16} aria-hidden="true" />
                <label htmlFor="score-filter">Score</label>
                <select id="score-filter" value={minScore} onChange={event => setMinScore(Number(event.target.value))}>
                  {scoreOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </div>
            )}
            {view !== 'tags' && (
              <div className="format-filter">
                <SlidersHorizontal size={16} aria-hidden="true" />
                <label className="sr-only" htmlFor="aspect-filter">Image format</label>
                <select id="aspect-filter" value={aspect} onChange={event => setAspect(event.target.value)}>
                  {aspectOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </div>
            )}
          </div>
        </section>

        {view !== 'tags' && activeQuery && (
          <div className="query-banner">
            <span>Showing results for</span>
            <strong>{activeQuery.replaceAll('_', ' ')}</strong>
            <button type="button" onClick={() => { setQuery(''); setActiveQuery('') }}>Clear</button>
          </div>
        )}

        {view === 'tags' && (
          <section className="tag-explorer" aria-labelledby="tag-explorer-title">
            <header className="tag-explorer-header">
              <div>
                <p className="eyebrow"><span></span>{tagRankingMode === 'trending' ? 'What is rising now' : 'All-time index'}</p>
                <h2 id="tag-explorer-title">{tagRankingMode === 'trending' ? 'Trending Tags' : 'Top Tags'}</h2>
                <p>{tagRankingMode === 'trending'
                  ? 'Popular tags in Konachan uploads during the selected period.'
                  : 'The most-used tags across the complete Konachan catalog.'}</p>
              </div>
              {tagRankingMode === 'top' ? <Trophy size={30} aria-hidden="true" /> : <Flame size={30} aria-hidden="true" />}
            </header>

            {rankedTagsError && (
              <div className="state-card error-state">
                <Tags size={24} />
                <p>{rankedTagsError}</p>
                <button type="button" onClick={() => fetchRankedTags(new AbortController().signal)}>Try again</button>
              </div>
            )}

            {!rankedTagsError && rankedTagsLoading && rankedTags.length === 0 && (
              <div className="tag-ranking-skeleton" aria-label="Loading tag rankings" aria-busy="true">
                {Array.from({ length: 12 }, (_, index) => <span key={index}></span>)}
              </div>
            )}

            {!rankedTagsError && rankedTags.length > 0 && (
              <ol className="tag-ranking-grid" aria-live="polite">
                {rankedTags.map((tag, index) => (
                  <li key={tag.name}>
                    <button type="button" onClick={() => searchFor(tag.name)} aria-label={`Search for ${tag.name.replaceAll('_', ' ')}`}>
                      <span className="tag-rank">{String(index + 1).padStart(2, '0')}</span>
                      <span className="tag-ranking-copy">
                        <strong>{tag.name.replaceAll('_', ' ')}</strong>
                        <small>{tag.count.toLocaleString()} {tagRankingMode === 'top' ? 'total ' : ''}posts</small>
                      </span>
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {!rankedTagsLoading && !rankedTagsError && rankedTags.length === 0 && (
              <div className="state-card">
                <Tags size={24} />
                <h2>No tags found</h2>
                <p>Try another ranking or time period.</p>
              </div>
            )}
          </section>
        )}

        {view !== 'tags' && error && (
          <div className="state-card error-state">
            <ImageIcon size={24} />
            <p>{error}</p>
            <button type="button" onClick={() => fetchPosts(1, true)}>Try again</button>
          </div>
        )}

        {showGallery && (
          <div ref={galleryRef} className={`gallery-batches ${layout === 'single' ? 'single-column-layout' : ''} ${hoverPreview ? 'hover-preview-enabled' : ''} ${showCardDetails ? 'card-details-enabled' : ''}`} aria-live="polite" aria-label="Wallpaper gallery">
            <section
              className={`masonry ${layout === 'single' ? 'single-column' : ''}`}
              style={{ '--masonry-column-count': galleryColumnCount }}
              aria-label="Wallpapers"
            >
              {masonryColumns.map((column, columnIndex) => (
                <div className="masonry-column" role="presentation" key={columnIndex}>
                  {column.map(post => (
                    <article
                      className={`wallpaper-card ${seenSet.has(post.id) ? 'seen' : ''}`}
                      key={post.id}
                      style={layout === 'single' ? { '--wallpaper-aspect': getWallpaperAspect(post) } : undefined}
                      onPointerEnter={event => {
                        if (event.pointerType !== 'touch') positionHoverPreview(event)
                      }}
                    >
                      <button
                        type="button"
                        className="image-button"
                        onClick={() => openViewer(post.id)}
                        aria-label={`Open wallpaper ${post.id}${seenSet.has(post.id) ? ', seen' : ''}`}
                      >
                        <img
                          data-post-id={post.id}
                          src={post.sampleUrl || post.previewUrl}
                          alt={post.displayTags.slice(0, 4).join(', ')}
                          width={post.sampleWidth || post.width}
                          height={post.sampleHeight || post.height}
                          loading="lazy"
                        />
                        {seenSet.has(post.id) && <span className="seen-badge"><Eye size={13} aria-hidden="true" /> Seen</span>}
                        {showCardDetails && (
                          <>
                            <span className="card-scrim"></span>
                            <span className="resolution">{post.width} × {post.height}</span>
                            <span className="card-copy">
                              <strong>{post.displayTags.slice(0, 2).join(' · ') || `Post ${post.id}`}</strong>
                              <small>{post.score} score</small>
                            </span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`favorite-button ${favorites.some(item => item.id === post.id) ? 'saved' : ''}`}
                        onClick={() => toggleFavorite(post)}
                        aria-label={favorites.some(item => item.id === post.id) ? 'Remove from favorites' : 'Save to favorites'}
                      >
                        <Heart size={17} fill="currentColor" />
                      </button>
                    </article>
                  ))}
                </div>
              ))}
            </section>
          </div>
        )}

        {view !== 'tags' && !loadingFeedbackPending && !error && visiblePosts.length === 0 && (
          <div className="state-card">
            <Grid2X2 size={24} />
            <h2>{hideSeen && hiddenSeenCount > 0
              ? 'No unseen wallpapers found'
              : minScore > 0
              ? `No wallpapers score ${minScore}+`
              : view === 'favorites'
              ? 'Your collection starts here'
              : hiddenSeenCount > 0
                ? "You're all caught up"
                : view === 'popular'
                  ? 'No Safe wallpapers in this period'
                  : 'No wallpapers found'}</h2>
            <p>{hideSeen && hiddenSeenCount > 0
              ? `Searched ${page} pages; ${hiddenSeenCount} matching wallpapers are already in your seen history.`
              : minScore > 0
              ? 'Try a lower score threshold.'
              : view === 'favorites'
              ? 'Tap the heart on any wallpaper to keep it close.'
              : hiddenSeenCount > 0
                ? `${hiddenSeenCount} seen ${hiddenSeenCount === 1 ? 'wallpaper is' : 'wallpapers are'} hidden.`
                : view === 'popular'
                  ? "Konachan's official rolling list has no Safe-rated results for this window."
                  : 'Try a different tag or image format.'}</p>
            {((view !== 'favorites' && hiddenSeenCount > 0) || (minScore > 0 && hiddenSeenCount === 0)) && (
              <div className="state-actions">
                {view !== 'favorites' && hiddenSeenCount > 0 && (
                  <button type="button" onClick={() => setHideSeen(false)}>Show seen</button>
                )}
                {minScore > 0 && hiddenSeenCount === 0 && (
                  <button type="button" onClick={() => setMinScore(0)}>Show all scores</button>
                )}
              </div>
            )}
          </div>
        )}

        {view !== 'tags' && loadingFeedbackPending && visiblePosts.length === 0 && (
          <section
            className={`skeleton-grid ${layout === 'single' ? 'single-column' : ''} ${aspect} ${showLoadingFeedback ? 'visible' : ''}`}
            style={{ '--masonry-column-count': galleryColumnCount }}
            aria-label={showLoadingFeedback
              ? searchingPastSeen ? 'Searching past seen wallpapers' : `Loading ${aspect} wallpapers`
              : undefined}
            aria-busy={showLoadingFeedback ? 'true' : undefined}
            aria-hidden={!showLoadingFeedback}
          >
            {Array.from({ length: 12 }, (_, index) => <span key={index}></span>)}
          </section>
        )}

        {view !== 'tags' && view !== 'favorites' && !error && visiblePosts.length > 0 && (
          <div className="loading-row">
            <div
              className={`loading-row-content ${loadingFeedbackPending && showLoadingFeedback ? 'visible' : ''}`}
              role="status"
              aria-hidden={!loadingFeedbackPending || !showLoadingFeedback}
            >
              {loadingFeedbackPending && showLoadingFeedback && (
                <><span className="spinner" aria-hidden="true"></span> {searchingPastSeen ? 'Searching past seen wallpapers…' : 'Loading more artwork…'}</>
              )}
            </div>
          </div>
        )}
        <div ref={sentinelRef} className="sentinel" aria-hidden="true"></div>
      </main>

      <footer>
        <span>KonaView is an independent interface.</span>
        <span>Images and metadata are provided by Konachan.</span>
      </footer>

      {selectedPost && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Wallpaper viewer" onMouseDown={event => {
          if (event.target === event.currentTarget) closeViewer()
        }}>
          <button type="button" className="lightbox-close icon-button" onClick={closeViewer} aria-label="Close viewer"><X /></button>
          {selectedIndex > 0 && (
            <button type="button" className="lightbox-nav previous icon-button" onClick={() => setSelectedId(visiblePosts[selectedIndex - 1].id)} aria-label="Previous wallpaper"><ChevronLeft /></button>
          )}
          <div className="lightbox-panel">
            <button type="button" className="lightbox-image-wrap" onClick={closeViewer} aria-label="Close viewer">
              <img src={selectedPost.sampleUrl || selectedPost.fileUrl} alt={selectedPost.displayTags.join(', ')} draggable="false" />
            </button>
            <aside className="lightbox-meta">
              <div>
                <p className="eyebrow"><span></span> Wallpaper {selectedPost.id}</p>
                <h2>{selectedPost.displayTags.slice(0, 3).join(' · ')}</h2>
                <p className="dimensions">{selectedPost.width} × {selectedPost.height} · {selectedPost.fileExt.toUpperCase()}</p>
              </div>
              <dl className="post-details">
                <div><dt>Author</dt><dd>{selectedPost.author || 'Unknown'}</dd></div>
                <div><dt>Uploaded</dt><dd>{formatDate(selectedPost.createdAt)}</dd></div>
                <div><dt>Original size</dt><dd>{formatBytes(selectedPost.fileSize)}</dd></div>
                {selectedPost.sourceUrl && (
                  <div>
                    <dt>Artwork source</dt>
                    <dd><a href={selectedPost.sourceUrl} target="_blank" rel="noreferrer">{sourceLabel(selectedPost.sourceUrl)} <ExternalLink size={12} /></a></dd>
                  </div>
                )}
              </dl>
              <div className="tag-list">
                {selectedPost.displayTags.slice(0, 12).map(tag => (
                  <button key={tag} type="button" onClick={() => { closeViewer(); searchFor(tag) }}>{tag.replaceAll('_', ' ')}</button>
                ))}
              </div>
              <div className="lightbox-actions">
                <button type="button" className="primary-action" onClick={() => toggleFavorite(selectedPost)}>
                  <Heart size={17} fill={favorites.some(item => item.id === selectedPost.id) ? 'currentColor' : 'none'} />
                  {favorites.some(item => item.id === selectedPost.id) ? 'Saved' : 'Save'}
                </button>
                <a href={selectedPost.fileUrl} target="_blank" rel="noreferrer" onClick={() => saveFavorite(selectedPost)}><ArrowDownToLine size={17} /> Original</a>
                <a href={selectedPost.postUrl} target="_blank" rel="noreferrer"><ExternalLink size={17} /> Konachan</a>
              </div>
              <p className="viewer-hint">Use ← → to browse · Esc to close</p>
            </aside>
          </div>
          {selectedIndex < visiblePosts.length - 1 && (
            <button type="button" className="lightbox-nav next icon-button" onClick={() => setSelectedId(visiblePosts[selectedIndex + 1].id)} aria-label="Next wallpaper"><ChevronRight /></button>
          )}
        </div>
      )}
    </div>
  )
}

export default App
