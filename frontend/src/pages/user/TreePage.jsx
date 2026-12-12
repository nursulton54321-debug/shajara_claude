import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ReactFlow, Background, MiniMap,
  useNodesState, useEdgesState, useReactFlow, useNodesInitialized,
  ReactFlowProvider, Panel,
} from '@xyflow/react'
import { toPng } from 'html-to-image'
import jsPDF from 'jspdf'
import { createPortal } from 'react-dom'
import '@xyflow/react/dist/style.css'
import {
  createShareLink, getShareLinks, deleteShareLink, getTree, getStatistics,
} from '../../api/persons'
import useThemeStore from '../../store/themeStore'
import useAuthStore from '../../store/authStore'
import toast from 'react-hot-toast'
import AnimCount from '../../components/AnimCount'

// Daraxtning qolgan qismlari — har biri o'z faylida
import { POS_KEY, HoverCtx, calcAge, savePosToLS } from './tree/treeConstants'
import { nodeTypes, edgeTypes } from './tree/TreeNodes'
import {
  focusFilter, computeGenerations, centerRows, buildLayout,
} from './tree/treeLayout'
import { StatPanel } from './tree/StatPanel'
import { PersonDetailModal } from './tree/PersonDetailModal'
import { MobileListView } from './tree/MobileListView'
import { TreeEmptyState, FAMILY_QUOTES } from './tree/TreeEmptyState'

// ── TreeFlow ───────────────────────────────────────────────────
function TreeFlow({ rawPersons, stats }) {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  // 6.1 — Lazy rendering performance counters
  const [visibleCount, setVisibleCount] = useState(0)
  const [collapsed, setCollapsed]        = useState(new Set())
  const [dimDeceased, setDimDeceased]    = useState(false)
  const [search, setSearch]              = useState('')
  const [loading, setLoading]            = useState(true)
  const [selectedPersonId, setSelectedPersonId] = useState(null)
  const [exporting, setExporting]        = useState(false)
  const [isMobile, setIsMobile]          = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)
  const [focusId, setFocusId]            = useState(null)
  const [focusGen, setFocusGen]          = useState(3)
  const [hoveredId, setHoveredId]        = useState(null)
  // Mobil ko'rinish: 'tree' | 'list'
  const [viewMode, setViewMode]          = useState(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'tree'
  )
  // Foydalanuvchi qo'lda viewMode tanlagan bo'lsa, auto-switch ishlamasin.
  // userPickedView = true bo'lganda matchMedia handler o'zgartirmaydi.
  const userPickedView = useRef(false)
  const setViewModeManual = useCallback((mode) => {
    userPickedView.current = true
    setViewMode(mode)
  }, [])

  // Auto-switch: faqat foydalanuvchi qo'lda tanlamagan holda ishlaydi.
  // Brauzer 768px chegarasini kesib o'tganda boshlang'ich holat tiklash uchun —
  // desktop ga qaytganda tree, mobilga o'tganda list taklif qilinadi,
  // lekin faqat user o'zi tanlamagan bo'lsa.
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const handler = (e) => {
      if (userPickedView.current) return
      setViewMode(e.matches ? 'list' : 'tree')
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])
  // 5.3 — Filter panel
  const [showFilters, setShowFilters]    = useState(false)
  const [filterAlive,  setFilterAlive]   = useState(false)   // faqat tiriklar
  const [filterGender, setFilterGender]  = useState('all')   // 'all'|'male'|'female'
  const [filterGen,    setFilterGen]     = useState(0)       // 0 = hammasi, N = N-avlod
  // ── Qo'shimcha statistikalar (ribbon uchun) ───────────────────
  const extraStats = useMemo(() => {
    if (!rawPersons.length) return null
    const genMap    = computeGenerations(rawPersons)
    const genVals   = Object.values(genMap)
    const genCount  = genVals.length ? Math.max(...genVals) + 1 : 1
    const alive     = rawPersons.filter(p => !p.death_date && !p.deceased && !p.is_deceased)
    const dead      = rawPersons.filter(p => p.death_date || p.deceased || p.is_deceased)
    const ages      = alive.map(p => calcAge(p.birth_date, null)).filter(a => a != null && a >= 0)
    const avgAge    = ages.length ? Math.round(ages.reduce((s, a) => s + a, 0) / ages.length) : null
    const males     = rawPersons.filter(p => p.gender === 'male').length
    const malesPct  = rawPersons.length ? Math.round(males / rawPersons.length * 100) : null
    const maxAgeP   = alive.reduce((best, p) => {
      const a = calcAge(p.birth_date, null)
      return (a != null && (!best || a > best.age)) ? { ...p, age: a } : best
    }, null)
    const total     = rawPersons.length
    const alivePct  = total ? Math.round(alive.length / total * 100) : 0
    const deadPct   = total ? Math.round(dead.length  / total * 100) : 0
    const deadMales = dead.filter(p => p.gender === 'male').length
    const avgDeadAge = (() => {
      const da = dead.map(p => calcAge(p.birth_date, p.death_date)).filter(a => a != null && a > 0)
      return da.length ? Math.round(da.reduce((s,a)=>s+a,0)/da.length) : null
    })()
    return { genCount, avgAge, malesPct, maxAge: maxAgeP?.age ?? null,
      aliveCount: alive.length, deadCount: dead.length, alivePct, deadPct,
      deadMales, avgDeadAge, total }
  }, [rawPersons])

  const quote = useMemo(() => FAMILY_QUOTES[Math.floor(Math.random() * FAMILY_QUOTES.length)], [])

  // 12. Share link modal
  const [showShare, setShowShare]       = useState(false)
  const [shareLinks, setShareLinks]     = useState([])
  const [shareLoading, setShareLoading] = useState(false)
  const [shareCreating, setShareCreating] = useState(false)

  const loadShareLinks = useCallback(async () => {
    setShareLoading(true)
    try { const r = await getShareLinks(); setShareLinks(r.data) }
    catch { /* ignore */ }
    finally { setShareLoading(false) }
  }, [])

  const handleCreateShareLink = useCallback(async () => {
    setShareCreating(true)
    try {
      await createShareLink({})
      await loadShareLinks()
      toast.success('🔗 Havola yaratildi!')
    } catch { toast.error('Xato yuz berdi') }
    finally { setShareCreating(false) }
  }, [loadShareLinks])

  const handleDeleteShareLink = useCallback(async (id) => {
    try {
      await deleteShareLink(id)
      setShareLinks(prev => prev.filter(l => l.id !== id))
      toast.success('🗑️ Havola o\'chirildi')
    } catch { toast.error('Xato yuz berdi') }
  }, [])

  const handleCopyLink = useCallback((token) => {
    const url = `${window.location.origin}/s/${token}`
    navigator.clipboard.writeText(url).then(() => toast.success('📋 Havola nusxalandi!'))
  }, [])

  useEffect(() => { if (showShare) loadShareLinks() }, [showShare, loadShareLinks])

  // Oxirgi bosilgan shaxs — modal yopilgandan keyin ham saqlanadi (Focus uchun)
  const lastClickedId = useRef(null)
  // Saqlangan pozitsiyalar (localStorage)
  const savedPosRef = useRef({})
  // Eski saqlangan pozitsiyalarni o'chirish — layout har doim markazlangan bo'lsin
  useEffect(() => { try { localStorage.removeItem(POS_KEY) } catch {} }, [])
  const { isDark } = useThemeStore()
  const { fitView, zoomIn, zoomOut, getViewport } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const flowRef = useRef(null)

  // viewMode ref — window resize handler'da stale closure muammosini hal qiladi
  const viewModeRef = useRef(viewMode)
  useEffect(() => { viewModeRef.current = viewMode }, [viewMode])

  // Node'lar o'lchanib tayyor bo'lganda (useNodesInitialized → true):
  //   1. fitView — viewport'ni to'g'ri joyga qo'yadi
  //   2. setNodes(n.map) → ReactFlow handle koordinatalarini qayta hisoblab,
  //      edglar to'g'ri sourceX/targetX oladi → strelka (polygon) ko'rinadi.
  //
  // Sabab: faqat setEdges(e.map) yetarli emas — bu handles'ni qayta hisoblamaydi.
  // setNodes yangi node objectlari bilan chaqirilganda ReactFlow ichki store'da
  // handle bog'lamlarini qayta hisoblaydi va edglar avtomatik yangilanadi.
  // setEdges(150ms) esa zaxira sifatida qo'shilgan.
  // Birinchi yuklanishda strelkalarni avtomatik ko'rsatish uchun faqat bir marta ishlaydi.
  // resetPositions(silent=true) layout'ni qayta qurib, handle pozitsiyalarini to'g'rilab,
  // strelkali bog'lanishni kafolatlaydi (xuddi foydalanuvchi tugmani bosganidek).
  const _autoArrowDone = useRef(false)
  useEffect(() => {
    if (!nodesInitialized) return
    fitView({ padding: 0.12, duration: 600 })
    if (!_autoArrowDone.current) {
      _autoArrowDone.current = true
      const id = setTimeout(() => resetPositions(true), 80)
      return () => clearTimeout(id)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodesInitialized, fitView])

  // viewMode 'tree' ga o'tganda fitView — faqat shu trigger uchun.
  // nodesInitialized layout rebuild'dan keyingi fitView'ni o'z zimmasiga oladi,
  // lekin viewMode o'zgarganda node'lar o'zgarmaydi → nodesInitialized qayta ishlamaydi.
  // Shuning uchun bu effect alohida kerak.
  const prevViewMode = useRef(viewMode)
  useEffect(() => {
    if (viewMode !== 'tree' || prevViewMode.current === 'tree') {
      prevViewMode.current = viewMode
      return
    }
    prevViewMode.current = viewMode
    const t = setTimeout(() => fitView({ padding: 0.12, duration: 500 }), 80)
    return () => clearTimeout(t)
  }, [viewMode, fitView])

  // Brauzer o'lchami o'zgarganda silliq moslashish
  useEffect(() => {
    let debounce = null
    const handler = () => {
      clearTimeout(debounce)
      debounce = setTimeout(() => {
        if (viewModeRef.current === 'tree') fitView({ padding: 0.12, duration: 500 })
      }, 180)
    }
    window.addEventListener('resize', handler, { passive: true })
    return () => { window.removeEventListener('resize', handler); clearTimeout(debounce) }
  }, [fitView])

  const toggleCouple = useCallback((coupleId) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(coupleId) ? next.delete(coupleId) : next.add(coupleId)
      return next
    })
  }, [])

  const handlePersonClick = useCallback((id) => {
    lastClickedId.current = id
    setSelectedPersonId(id)
  }, [])

  const handleFocusClick = useCallback((id) => {
    setFocusId(prev => prev === id ? null : id)
    setSelectedPersonId(null)
  }, [])

  // Node drag tugaganda pozitsiyani saqlash
  const handleNodeDragStop = useCallback((_event, node) => {
    savedPosRef.current = { ...savedPosRef.current, [node.id]: node.position }
    savePosToLS(savedPosRef.current)
  }, [])

  // Barcha saqlangan pozitsiyalarni tozalash
  const resetPositions = useCallback((silent = false) => {
    savedPosRef.current = {}
    savePosToLS({})
    if (!silent) toast.success('♻️ Tartib tiklandi')
    // Rebuild layout
    const pool = rawPersons
    const filtered = focusFilter(pool, null, focusGen)
    const { nodes: n, edges: e } = buildLayout(filtered, collapsed, toggleCouple, dimDeceased, handlePersonClick, focusId, handleFocusClick)
    setNodes(centerRows(n))
    setEdges(e)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawPersons, collapsed, dimDeceased, toggleCouple, handlePersonClick, focusGen])

  useEffect(() => {
    if (!rawPersons.length) return
    setLoading(false)

    // 5.3 — Apply filters before focusFilter
    let pool = rawPersons
    if (filterAlive)            pool = pool.filter(p => !p.death_date)
    if (filterGender !== 'all') pool = pool.filter(p => p.gender === filterGender)
    if (filterGen > 0) {
      // Avlod hisoblash
      const genMap = computeGenerations(rawPersons)  // rawPersons dan hisoblaymiz
      pool = pool.filter(p => genMap[p.id] === filterGen - 1)
    }

    const filtered = focusFilter(pool, focusId, focusGen)
    const { nodes: n, edges: e } = buildLayout(filtered, collapsed, toggleCouple, dimDeceased, handlePersonClick, focusId, handleFocusClick)
    const centered = centerRows(n)
    setNodes(centered)
    setEdges(e)
    setVisibleCount(centered.filter(x => x.type === 'personNode').length)
  }, [rawPersons, collapsed, dimDeceased, toggleCouple, handlePersonClick, handleFocusClick,
      focusId, focusGen, filterAlive, filterGender, filterGen])

  // PNG export — katta daraxtlar uchun adaptive pixelRatio
  const handleExport = useCallback(async () => {
    const el = document.querySelector('.react-flow__viewport')?.closest('.react-flow')
    if (!el) return
    setExporting(true)
    try {
      await fitView({ padding: 0.08, duration: 400 })
      await new Promise(r => setTimeout(r, 500))
      // Joriy zoom darajasiga qarab pixelRatio ni kuchaytirish
      // kichik zoom = kichik kartalar → pixelRatio oshiramiz
      const { zoom } = getViewport()
      const adaptiveRatio = Math.max(2, Math.min(6, Math.round(1.2 / zoom)))
      const dataUrl = await toPng(el, {
        quality: 1.0,
        pixelRatio: adaptiveRatio,
        backgroundColor: isDark ? '#0f172a' : '#f1f5fd',
        filter: node => !node.classList?.contains('react-flow__minimap') &&
                        !node.classList?.contains('react-flow__controls') &&
                        !node.classList?.contains('react-flow__attribution'),
        style: { fontFamily: 'system-ui, -apple-system, sans-serif' },
      })
      const a = document.createElement('a')
      a.href   = dataUrl
      a.download = `shajara-${new Date().toISOString().slice(0,10)}.png`
      a.click()
    } finally {
      setExporting(false)
    }
  }, [fitView, isDark, getViewport])

  // PDF export — adaptive pixel ratio, A3 max formatga to'g'ridan qo'yish
  const handleExportPDF = useCallback(async () => {
    const el = document.querySelector('.react-flow__viewport')?.closest('.react-flow')
    if (!el) return
    setExporting(true)
    try {
      await fitView({ padding: 0.08, duration: 400 })
      await new Promise(r => setTimeout(r, 500))
      const { zoom } = getViewport()
      const adaptiveRatio = Math.max(2, Math.min(5, Math.round(1.0 / zoom)))
      const dataUrl = await toPng(el, {
        quality: 1.0, pixelRatio: adaptiveRatio,
        backgroundColor: isDark ? '#0f172a' : '#f8f9ff',
        filter: node => !node.classList?.contains('react-flow__minimap') &&
                        !node.classList?.contains('react-flow__controls') &&
                        !node.classList?.contains('react-flow__attribution'),
        style: { fontFamily: 'system-ui, -apple-system, sans-serif' },
      })
      const img = new Image()
      img.src = dataUrl
      await new Promise(r => { img.onload = r })
      const pw = img.naturalWidth, ph = img.naturalHeight
      // PDF sahifa o'lchami: har doim mm formatida hisoblash
      const mmW = pw * 0.2646, mmH = ph * 0.2646  // px → mm (96dpi)
      const landscape = mmW > mmH
      const pdf = new jsPDF({
        orientation: landscape ? 'landscape' : 'portrait',
        unit: 'mm',
        format: [Math.min(mmW, 594), Math.min(mmH, 420)],  // max A2
      })
      const pW = pdf.internal.pageSize.getWidth()
      const pH = pdf.internal.pageSize.getHeight()
      pdf.addImage(dataUrl, 'PNG', 0, 0, pW, pH, undefined, 'FAST')
      pdf.save(`shajara-${new Date().toISOString().slice(0, 10)}.pdf`)
    } finally {
      setExporting(false)
    }
  }, [fitView, isDark, getViewport])

  // 5.3 — max generation for dropdown
  const maxGen = rawPersons.length
    ? Math.max(...Object.values(computeGenerations(rawPersons))) + 1
    : 1
  const activeFilters = (filterAlive ? 1 : 0) + (filterGender !== 'all' ? 1 : 0) + (filterGen > 0 ? 1 : 0)

  // Hover-highlight: hoveredId bo'lganda barcha ajdodlar, avlodlar va juftlar
  const hoveredConnectedIds = useMemo(() => {
    if (!hoveredId) return null
    const pid = parseInt(hoveredId.replace('p-', ''), 10)
    const pm2 = {}
    rawPersons.forEach(p => { pm2[p.id] = p })
    if (!pm2[pid]) return null

    const ids = new Set()
    const visitedAnc = new Set()
    const visitedDesc = new Set()

    // Barcha ajdodlarni rekursiv qo'shish (yuqoriga)
    const addAncestors = (id) => {
      if (visitedAnc.has(id)) return
      visitedAnc.add(id)
      ids.add(String(id))
      const p = pm2[id]
      if (!p) return
      ;(p.families || []).forEach(f => { if (f.partner_id) ids.add(String(f.partner_id)) })
      if (p.father_id) addAncestors(p.father_id)
      if (p.mother_id) addAncestors(p.mother_id)
    }

    // Barcha avlodlarni rekursiv qo'shish (pastga)
    const addDescendants = (id) => {
      if (visitedDesc.has(id)) return
      visitedDesc.add(id)
      ids.add(String(id))
      const p = pm2[id]
      if (!p) return
      ;(p.families || []).forEach(f => { if (f.partner_id) ids.add(String(f.partner_id)) })
      rawPersons.forEach(child => {
        if (child.father_id === id || child.mother_id === id) addDescendants(child.id)
      })
    }

    addAncestors(pid)
    addDescendants(pid)
    return ids
  }, [hoveredId, rawPersons])

  const baseNodes = search.trim()
    ? nodes.map(n => {
        if (n.type !== 'personNode') return n
        const match = n.data.full_name?.toLowerCase().includes(search.toLowerCase())
        return { ...n, style: match
          ? { filter:'drop-shadow(0 0 12px rgba(249,115,22,0.8))' }
          : { opacity:0.12 } }
      })
    : nodes

  // Hover: edge dimming — bog'liq bo'lmagan qirralar xiralashadi
  const hoveredEdges = useMemo(() => {
    if (!hoveredId || !hoveredConnectedIds) return edges
    return edges.map(e => {
      // Edge source yoki target connected bo'lsa — yorqin, aks holda xiralash
      const srcPid = e.source.startsWith('p-') ? e.source.replace('p-', '') : null
      const tgtPid = e.target.startsWith('p-') ? e.target.replace('p-', '') : null
      const connected = (srcPid && hoveredConnectedIds.has(srcPid))
        || (tgtPid && hoveredConnectedIds.has(tgtPid))
      if (connected) return { ...e, style: { ...e.style, opacity: 1 } }
      return { ...e, style: { ...e.style, opacity: 0.08 } }
    })
  }, [hoveredId, hoveredConnectedIds, edges])

  const visibleNodes = baseNodes

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100%', background:'linear-gradient(135deg,#eef2ff,#fdf4ff)' }}>
      <div style={{ textAlign:'center' }}>
        <div style={{ fontSize:'calc(64px * var(--fs, 1))', marginBottom:16 }}>🌳</div>
        <div style={{ color:'#6366f1', fontWeight:700, fontSize:'calc(16px * var(--fs, 1))' }}>Shajara daraxti yuklanmoqda...</div>
        <div style={{ color:'#94a3b8', fontSize:'calc(13px * var(--fs, 1))', marginTop:4 }}>Iltimos kuting</div>
      </div>
    </div>
  )

  return (
    <div style={{ height:'100%', display:'flex', flexDirection:'column' }}>
      {/* Modal */}
      <PersonDetailModal
        personId={selectedPersonId}
        onClose={() => setSelectedPersonId(null)}
        navigate={navigate}
        onFocus={(id) => {
          if (focusId === id) { setFocusId(null); lastClickedId.current = null }
          else setFocusId(id)
        }}
        isFocused={focusId === selectedPersonId}
      />

      {/* Stats ribbon */}
      {stats && (
        <div className="stats-ribbon" style={{
          display: 'grid',
          gridTemplateColumns: 'auto 1fr auto',
          alignItems: 'center',
          background: 'linear-gradient(135deg,#1e1b4b 0%,#312e81 30%,#4f46e5 65%,#7c3aed 100%)',
          position: 'relative', overflow: 'hidden',
          minHeight: 60, flexShrink: 0,
        }}>
          <style>{`
            @keyframes statFadeIn {
              0%   { opacity:0; transform:translateY(-50%) translateX(var(--stat-dx,0)) scale(0.88) }
              100% { opacity:1; transform:translateY(-50%) translateX(0) scale(1) }
            }
            @keyframes ribbonShimmer {
              0%   { background-position:-200% center }
              100% { background-position: 200% center }
            }
            @keyframes treePulse {
              0%,100% { transform:scale(1) rotate(-4deg) }
              50%      { transform:scale(1.15) rotate(4deg) }
            }
            @keyframes quoteSlide {
              0%   { opacity:0; transform:translateY(6px) }
              100% { opacity:1; transform:translateY(0) }
            }
            .rb-stat:hover { background:rgba(255,255,255,0.1) !important; border-radius:12px }
            .rb-stat:hover .rb-val { transform:scale(1.08) }
            .rb-val { transition: transform 0.18s }
            @media (max-width: 768px) {
              .rb-left { overflow-x: auto; scrollbar-width: none; }
              .rb-left::-webkit-scrollbar { display: none; }
              .rb-stat { padding: 0 12px !important; min-width: 72px; }
            }
          `}</style>

          {/* Bg glows */}
          <div style={{ position:'absolute', top:-40, left:10, width:140, height:140, borderRadius:'50%',
            background:'radial-gradient(circle,rgba(255,255,255,0.07) 0%,transparent 70%)', pointerEvents:'none' }}/>
          <div style={{ position:'absolute', bottom:-50, right:'35%', width:160, height:160, borderRadius:'50%',
            background:'radial-gradient(circle,rgba(168,85,247,0.2) 0%,transparent 70%)', pointerEvents:'none' }}/>

          {/* ── LEFT: 4 stat ── */}
          <div className="rb-left" style={{ display:'flex', alignItems:'stretch' }}>
            {[
              { icon:'👥', label:"Jami a'zolar", value:stats.total,                         suffix:'',      glow:'rgba(255,255,255,0.18)' },
              { icon:'💚', label:'Tiriklar',      value:stats.alive,                         suffix:'',      glow:'rgba(16,185,129,0.3)'  },
              { icon:'🕯️', label:'Vafot etgan',   value:stats.deceased ?? (stats.total - (stats.alive||0)), suffix:'', glow:'rgba(148,163,184,0.3)' },
              { icon:'🌿', label:'Avlodlar',      value:extraStats?.genCount ?? '—',         suffix:' ta',   glow:'rgba(34,197,94,0.3)'   },
              { icon:'📊', label:"O'rtacha yosh", value:extraStats?.avgAge ?? '—',           suffix:' yosh', glow:'rgba(251,191,36,0.3)'  },
            ].map(({ icon, label, value, suffix, glow }, i) => (
              <div key={label} className="rb-stat" style={{
                display:'flex', alignItems:'center', gap:9,
                padding:'0 18px', color:'white', cursor:'default',
                borderRight:'1px solid rgba(255,255,255,0.1)',
                transition:'background 0.18s',
                minHeight: 60,
              }}>
                <div style={{
                  width:32, height:32, borderRadius:10, flexShrink:0,
                  background:'rgba(255,255,255,0.13)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  fontSize:'calc(16px * var(--fs, 1))', border:'1px solid rgba(255,255,255,0.2)',
                  boxShadow:`0 2px 10px ${glow}`,
                }}>{icon}</div>
                <div>
                  <div className="rb-val" style={{
                    fontSize:'calc(20px * var(--fs, 1))', fontWeight:900, lineHeight:1,
                    letterSpacing:'-0.5px', whiteSpace:'nowrap',
                  }}>
                    {typeof value === 'number' ? <AnimCount to={value} /> : value}{typeof value === 'number' ? suffix : ''}
                  </div>
                  <div style={{ fontSize:'calc(9.5px * var(--fs, 1))', opacity:0.65, fontWeight:600, marginTop:2, whiteSpace:'nowrap' }}>{label}</div>
                </div>
              </div>
            ))}
          </div>

          {/* ── CENTER: Aforizm ── */}
          <div className="rb-center" style={{
            display:'flex', alignItems:'center', justifyContent:'center',
            padding:'0 28px', color:'white',
            borderLeft:'1px solid rgba(255,255,255,0.1)',
            borderRight:'1px solid rgba(255,255,255,0.1)',
            minHeight: 60, position:'relative', overflow:'hidden',
            animation:'quoteSlide 0.5s ease',
          }}>
            <div style={{
              position:'absolute', inset:0, pointerEvents:'none',
              background:'linear-gradient(105deg,transparent 30%,rgba(255,255,255,0.05) 50%,transparent 70%)',
              backgroundSize:'200% 100%', animation:'ribbonShimmer 6s ease infinite',
            }}/>
            <div style={{ textAlign:'center', zIndex:1, maxWidth: 480 }}>
              <div style={{
                fontSize:'calc(13.5px * var(--fs, 1))', fontWeight:700, lineHeight:1.5,
                fontStyle:'italic', opacity:0.96,
                letterSpacing:'0.01em',
                textShadow:'0 1px 8px rgba(0,0,0,0.3)',
              }}>❝ {quote.text} ❞</div>
              <div style={{
                fontSize:'calc(10.5px * var(--fs, 1))', opacity:0.58, fontWeight:600, marginTop:4,
                letterSpacing:'0.06em', textTransform:'uppercase',
              }}>{quote.author}</div>
            </div>
          </div>

          {/* ── RIGHT: Oila nomi ── */}
          <div className="rb-right" style={{
            display:'flex', alignItems:'center', gap:12,
            padding:'0 24px', minHeight:60,
            position:'relative', overflow:'hidden',
          }}>
            <div style={{
              position:'absolute', inset:0, pointerEvents:'none',
              background:'linear-gradient(105deg,transparent 25%,rgba(255,255,255,0.08) 50%,transparent 75%)',
              backgroundSize:'200% 100%', animation:'ribbonShimmer 4s ease infinite',
            }}/>
            <div style={{
              width:42, height:42, borderRadius:13, flexShrink:0,
              background:'linear-gradient(135deg,rgba(255,255,255,0.26),rgba(255,255,255,0.09))',
              border:'1.5px solid rgba(255,255,255,0.32)',
              display:'flex', alignItems:'center', justifyContent:'center',
              fontSize:'calc(22px * var(--fs, 1))', boxShadow:'0 5px 18px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.3)',
              animation:'treePulse 3.5s ease infinite',
              position:'relative', zIndex:1,
            }}>🌳</div>
            <div style={{ position:'relative', zIndex:1 }}>
              <div style={{
                fontSize:'calc(16px * var(--fs, 1))', fontWeight:900, color:'white', lineHeight:1.15,
                letterSpacing:'-0.2px', textShadow:'0 2px 10px rgba(0,0,0,0.4)',
                whiteSpace:'nowrap',
              }}>
                Matayev <span style={{
                  background:'linear-gradient(135deg,#fde68a,#fbbf24)',
                  WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent',
                  fontSize:'calc(14px * var(--fs, 1))',
                }}>&amp;</span> Abdumannonovlar
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:4 }}>
                <div style={{ flex:1, height:1.5, borderRadius:2, background:'linear-gradient(90deg,rgba(253,230,138,0.7),transparent)' }}/>
                <span style={{ fontSize:'calc(8.5px * var(--fs, 1))', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', color:'rgba(253,230,138,0.8)' }}>✦ Shajarasi ✦</span>
                <div style={{ flex:1, height:1.5, borderRadius:2, background:'linear-gradient(90deg,transparent,rgba(253,230,138,0.7))' }}/>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="tree-toolbar-row" style={{ display:'flex', alignItems:'center', flexWrap:'wrap', gap:8, padding:'8px 12px',
        background: isDark ? '#1e293b' : 'white',
        borderBottom: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
        boxShadow: isDark ? '0 1px 10px rgba(0,0,0,0.3)' : '0 1px 10px rgba(0,0,0,0.05)',
        flexShrink:0 }}>

        <div style={{ display:'flex', alignItems:'center', gap:6, color:'#4f46e5', fontWeight:700, fontSize:'calc(14px * var(--fs, 1))', flexShrink:0 }}>
          <span style={{ fontSize:'calc(17px * var(--fs, 1))' }}>🌲</span>
          <span className="hide-mobile" style={{ color: isDark ? '#818cf8' : '#4f46e5' }}>
            Shajara daraxti
            {focusId && <span style={{ marginLeft:6, fontSize:'calc(11px * var(--fs, 1))', background:'#f59e0b22', color:'#f59e0b', padding:'1px 7px', borderRadius:8, fontWeight:700 }}>
              Focus rejim
            </span>}
          </span>
        </div>

        {/* View toggle: daraxt / ro'yxat */}
        <div style={{ display:'flex', gap:3, padding:'3px', borderRadius:11,
          background: isDark ? '#0f172a' : '#f1f5f9',
          border:`1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
          flexShrink:0 }}>
          {[['tree','🌲','Daraxt'],['list','☰','Ro\'yxat']].map(([mode, icon, label]) => (
            <button key={mode} onClick={() => setViewModeManual(mode)}
              title={label}
              style={{ padding:'4px 10px', borderRadius:8, border:'none', cursor:'pointer',
                fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, transition:'all .15s',
                background: viewMode===mode
                  ? 'linear-gradient(135deg,#6366f1,#7c3aed)'
                  : 'transparent',
                color: viewMode===mode ? 'white' : (isDark ? '#64748b' : '#94a3b8'),
                boxShadow: viewMode===mode ? '0 2px 8px rgba(99,102,241,.3)' : 'none',
              }}>
              {icon} <span style={{ fontSize:'calc(10px * var(--fs, 1))' }}>{label}</span>
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="tree-toolbar-search" style={{ position:'relative', width:200, flexShrink:0 }}>
          <svg style={{ position:'absolute', top:'50%', transform:'translateY(-50%)', left:8,
            color:'#94a3b8', width:13, height:13, pointerEvents:'none' }}
            fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
          </svg>
          <input type="text" placeholder="Ism yoki familiya..."
            value={search} onChange={e => setSearch(e.target.value)}
            className="form-input"
            style={{ paddingLeft:26, paddingTop:5, paddingBottom:5, fontSize:'calc(12px * var(--fs, 1))' }}/>
          {search && (
            <button onClick={() => setSearch('')}
              style={{ position:'absolute', top:'50%', transform:'translateY(-50%)',
                right:7, color:'#94a3b8', cursor:'pointer', fontSize:'calc(10px * var(--fs, 1))', background:'none', border:'none' }}>✕</button>
          )}
        </div>

        {/* Right side buttons */}
        <div className="tree-toolbar-right" style={{ display:'flex', alignItems:'center', gap:6, marginLeft:'auto', flexWrap:'wrap' }}>

          {/* Add person — faqat login qilganlarga */}
          {user && (
            <button onClick={() => navigate('/persons/add')}
              style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 14px',
                borderRadius:10, fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'none',
                background:'linear-gradient(135deg,#10b981,#059669)', color:'white',
                boxShadow:'0 3px 10px rgba(16,185,129,0.35)', whiteSpace:'nowrap' }}>
              ➕ <span className="hide-mobile">Yangi shaxs</span>
            </button>
          )}

          {/* Export buttons group */}
          <div style={{ display:'flex', gap:4 }}>
            <button onClick={handleExport} disabled={exporting}
              className="png-export-btn"
              aria-label="PNG sifatida yuklab olish" title="PNG sifatida yuklab olish"
              style={{ display:'flex', alignItems:'center', gap:4, padding:'6px 11px',
                borderRadius:10, fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'none',
                background: exporting ? (isDark?'#1e293b':'#e2e8f0') : 'linear-gradient(135deg,#3b82f6,#6366f1)',
                color: exporting ? '#94a3b8' : 'white',
                boxShadow: exporting ? 'none' : '0 3px 10px rgba(59,130,246,0.35)' }}>
              {exporting ? '⏳' : '📷'} <span className="hide-mobile">{exporting ? '...' : 'PNG'}</span>
            </button>
            <button onClick={handleExportPDF} disabled={exporting}
              aria-label="PDF sifatida yuklab olish" title="PDF sifatida yuklab olish"
              style={{ display:'flex', alignItems:'center', gap:4, padding:'6px 11px',
                borderRadius:10, fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'none',
                background: exporting ? (isDark?'#1e293b':'#e2e8f0') : 'linear-gradient(135deg,#ef4444,#dc2626)',
                color: exporting ? '#94a3b8' : 'white',
                boxShadow: exporting ? 'none' : '0 3px 10px rgba(239,68,68,0.35)' }}>
              {exporting ? '⏳' : '📄'} <span className="hide-mobile">{exporting ? '...' : 'PDF'}</span>
            </button>
          </div>

          {/* Focus mode */}
          {focusId ? (
            <div style={{ display:'flex', alignItems:'center', gap:4 }}>
              {/* Fokus shaxsi nomi */}
              {(() => {
                const fp = rawPersons.find(p => p.id === focusId)
                return fp ? (
                  <span style={{ fontSize:'calc(11px * var(--fs, 1))', fontWeight:700, color:'#92400e',
                    background:'#fef3c7', padding:'4px 8px', borderRadius:8,
                    border:'1px solid #fde68a', maxWidth:120, overflow:'hidden',
                    textOverflow:'ellipsis', whiteSpace:'nowrap' }}
                    title={fp.full_name}>
                    🎯 {fp.full_name?.split(' ')[0]}
                  </span>
                ) : null
              })()}
              <select value={focusGen} onChange={e => setFocusGen(Number(e.target.value))}
                style={{ padding:'4px 8px', borderRadius:8, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700,
                  border:'1.5px solid #f59e0b', background: isDark ? '#1e293b' : '#fffbeb',
                  color:'#92400e', cursor:'pointer', outline:'none' }}>
                {[1,2,3,4,5].map(g => <option key={g} value={g}>{g} avlod</option>)}
              </select>
              <button onClick={() => { setFocusId(null); lastClickedId.current = null }}
                style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 10px',
                  borderRadius:9, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700, cursor:'pointer',
                  border:'1.5px solid #f59e0b', background:'#fef3c7', color:'#92400e' }}>
                ✕ <span className="hide-mobile">Focus</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                if (lastClickedId.current) {
                  setFocusId(lastClickedId.current)
                  setSelectedPersonId(null)
                } else {
                  toast('Avval daraxtdagi shaxs kartasini bosing, so\'ng 🎯 Focus ni bosing', { icon: '💡' })
                }
              }}
              title="Focus rejimi — bitta shaxs atrofida ko'rish"
              style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 12px',
                borderRadius:9, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700, cursor:'pointer',
                border:`1.5px solid ${isDark ? '#334155' : '#e2e8f0'}`,
                background: isDark ? '#1e293b' : '#f8fafc',
                color: isDark ? '#94a3b8' : '#64748b', transition:'all 0.2s' }}
              onMouseEnter={e => { e.currentTarget.style.borderColor='#f59e0b'; e.currentTarget.style.color='#92400e' }}
              onMouseLeave={e => { e.currentTarget.style.borderColor=isDark?'#334155':'#e2e8f0'; e.currentTarget.style.color=isDark?'#94a3b8':'#64748b' }}>
              🎯 <span className="hide-mobile">Focus</span>
            </button>
          )}

          {/* Dim deceased */}
          <button onClick={() => setDimDeceased(v => !v)}
            style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 12px',
              borderRadius:9, fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:600, cursor:'pointer', border:'1.5px solid',
              background: dimDeceased ? '#1e293b' : '#f8fafc',
              color: dimDeceased ? 'white' : '#64748b',
              borderColor: dimDeceased ? '#1e293b' : '#e2e8f0', transition:'all 0.2s' }}>
            🌿 <span className="hide-mobile">{dimDeceased ? 'Asl holat' : 'Vafot etgan'}</span>
          </button>

          {/* 12. Share button */}
          <button onClick={() => setShowShare(v => !v)}
            title="Shajarani ulashish"
            style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 12px',
              borderRadius:9, fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'1.5px solid',
              background: showShare
                ? 'linear-gradient(135deg,#0ea5e9,#6366f1)'
                : (isDark ? '#1e293b' : '#f8fafc'),
              color: showShare ? 'white' : (isDark ? '#94a3b8' : '#64748b'),
              borderColor: showShare ? '#0ea5e9' : (isDark ? '#334155' : '#e2e8f0'),
              transition:'all 0.2s' }}>
            🔗 <span className="hide-mobile">Ulashish</span>
          </button>

          {/* 5.3 Filter button */}
          <button onClick={() => setShowFilters(v => !v)}
            style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 12px',
              borderRadius:9, fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'1.5px solid',
              background: showFilters || activeFilters > 0
                ? 'linear-gradient(135deg,#6366f1,#7c3aed)'
                : (isDark ? '#1e293b' : '#f8fafc'),
              color: showFilters || activeFilters > 0 ? 'white' : (isDark ? '#94a3b8' : '#64748b'),
              borderColor: showFilters || activeFilters > 0 ? '#6366f1' : (isDark ? '#334155' : '#e2e8f0'),
              transition:'all 0.2s', position: 'relative' }}>
            🔧 <span className="hide-mobile">Filter</span>
            {activeFilters > 0 && (
              <span style={{ position:'absolute', top:-6, right:-6, width:16, height:16,
                borderRadius:'50%', background:'#ef4444', color:'white',
                fontSize:'calc(9px * var(--fs, 1))', fontWeight:900, display:'flex', alignItems:'center', justifyContent:'center',
                border:'2px solid white' }}>
                {activeFilters}
              </span>
            )}
          </button>
        </div>

        {/* Legend */}
        <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:'calc(10.5px * var(--fs, 1))', color:'#64748b',
          paddingLeft:8, borderLeft:'1px solid #e2e8f0', flexShrink:0 }} className="hide-mobile">
          <span style={{ display:'flex', alignItems:'center', gap:3 }}>
            <span style={{ width:10, height:10, borderRadius:3, border:'2px solid #6366f1', display:'inline-block' }}/> Erkak
          </span>
          <span style={{ display:'flex', alignItems:'center', gap:3 }}>
            <span style={{ width:10, height:10, borderRadius:3, border:'2px solid #ec4899', display:'inline-block' }}/> Ayol
          </span>
          <span style={{ color:'#f43f5e', fontWeight:700 }}>⚭ Juftlar</span>
        </div>
      </div>

      {/* 5.3 Filter panel */}
      {showFilters && (
        <div style={{
          display:'flex', flexWrap:'wrap', alignItems:'center', gap:12,
          padding:'10px 14px', flexShrink:0,
          background: isDark ? '#0f172a' : '#f8fafc',
          borderBottom: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
        }}>
          <span style={{ fontSize:'calc(11px * var(--fs, 1))', fontWeight:800, color: isDark ? '#818cf8' : '#6366f1',
            letterSpacing:'0.06em', textTransform:'uppercase' }}>
            🔧 Filtrlar
          </span>

          {/* Alive toggle */}
          <button onClick={() => setFilterAlive(v => !v)}
            style={{ display:'flex', alignItems:'center', gap:5, padding:'5px 12px',
              borderRadius:20, fontSize:'calc(12px * var(--fs, 1))', fontWeight:600, cursor:'pointer',
              border:`1.5px solid ${filterAlive ? '#10b981' : (isDark ? '#334155' : '#e2e8f0')}`,
              background: filterAlive ? '#d1fae5' : 'transparent',
              color: filterAlive ? '#065f46' : (isDark ? '#94a3b8' : '#64748b'),
              transition:'all 0.2s' }}>
            💚 Faqat tiriklar
            {filterAlive && <span style={{ fontSize:'calc(10px * var(--fs, 1))', background:'#10b981', color:'white',
              borderRadius:'50%', width:14, height:14, display:'flex', alignItems:'center',
              justifyContent:'center', fontWeight:900 }}>✓</span>}
          </button>

          {/* Gender filter */}
          <div style={{ display:'flex', gap:4 }}>
            {[['all','👥 Hammasi'],['male','👨 Erkaklar'],['female','👩 Ayollar']].map(([val, label]) => (
              <button key={val} onClick={() => setFilterGender(val)}
                style={{ padding:'5px 10px', borderRadius:20, fontSize:'calc(11px * var(--fs, 1))', fontWeight:600,
                  cursor:'pointer', border:'1.5px solid',
                  borderColor: filterGender===val ? (val==='male' ? '#6366f1' : val==='female' ? '#ec4899' : '#6366f1') : (isDark ? '#334155' : '#e2e8f0'),
                  background: filterGender===val
                    ? (val==='male' ? '#eef2ff' : val==='female' ? '#fff0f8' : '#eef2ff')
                    : 'transparent',
                  color: filterGender===val
                    ? (val==='male' ? '#4f46e5' : val==='female' ? '#db2777' : '#4f46e5')
                    : (isDark ? '#94a3b8' : '#64748b'),
                  transition:'all 0.15s' }}>
                {label}
              </button>
            ))}
          </div>

          {/* Generation filter */}
          <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <span style={{ fontSize:'calc(11px * var(--fs, 1))', color: isDark ? '#94a3b8' : '#64748b', fontWeight:600 }}>
              Avlod:
            </span>
            <div style={{ display:'flex', gap:3 }}>
              <button onClick={() => setFilterGen(0)}
                style={{ padding:'4px 10px', borderRadius:20, fontSize:'calc(11px * var(--fs, 1))', fontWeight:600,
                  cursor:'pointer', border:`1.5px solid ${filterGen===0 ? '#6366f1' : (isDark ? '#334155' : '#e2e8f0')}`,
                  background: filterGen===0 ? '#eef2ff' : 'transparent',
                  color: filterGen===0 ? '#4f46e5' : (isDark ? '#94a3b8' : '#64748b'),
                  transition:'all 0.15s' }}>
                Barchasi
              </button>
              {Array.from({ length: maxGen }, (_, i) => i + 1).map(g => (
                <button key={g} onClick={() => setFilterGen(g)}
                  style={{ padding:'4px 8px', borderRadius:20, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700,
                    cursor:'pointer', border:`1.5px solid ${filterGen===g ? '#7c3aed' : (isDark ? '#334155' : '#e2e8f0')}`,
                    background: filterGen===g ? 'linear-gradient(135deg,#6366f1,#7c3aed)' : 'transparent',
                    color: filterGen===g ? 'white' : (isDark ? '#94a3b8' : '#64748b'),
                    transition:'all 0.15s', minWidth:28, textAlign:'center' }}>
                  {g}
                </button>
              ))}
            </div>
          </div>

          {/* Reset */}
          {activeFilters > 0 && (
            <button onClick={() => { setFilterAlive(false); setFilterGender('all'); setFilterGen(0) }}
              style={{ marginLeft:'auto', padding:'5px 12px', borderRadius:20, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700,
                cursor:'pointer', border:'1.5px solid #ef4444',
                background:'#fee2e2', color:'#dc2626', transition:'all 0.15s' }}>
              ✕ Filtrlarni tozalash
            </button>
          )}
        </div>
      )}

      {/* 12. Share panel */}
      {showShare && (
        <div style={{
          padding:'14px 16px', flexShrink:0,
          background: isDark ? '#0f172a' : '#f0f9ff',
          borderBottom: `1px solid ${isDark ? '#1e3a5f' : '#bae6fd'}`,
        }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
              <span style={{ fontSize:'calc(15px * var(--fs, 1))' }}>🔗</span>
              <span style={{ fontSize:'calc(12px * var(--fs, 1))', fontWeight:800, color: isDark ? '#38bdf8' : '#0369a1',
                textTransform:'uppercase', letterSpacing:'0.06em' }}>Shajarani ulashish</span>
              <span style={{ fontSize:'calc(11px * var(--fs, 1))', color: isDark ? '#64748b' : '#94a3b8', fontWeight:500 }}>
                (7 kunlik vaqtinchalik havola)
              </span>
            </div>
            <button onClick={handleCreateShareLink} disabled={shareCreating}
              style={{ display:'flex', alignItems:'center', gap:5, padding:'6px 14px',
                borderRadius:9, fontSize:'calc(12px * var(--fs, 1))', fontWeight:700, cursor:'pointer', border:'none',
                background: shareCreating ? '#e2e8f0' : 'linear-gradient(135deg,#0ea5e9,#6366f1)',
                color: shareCreating ? '#94a3b8' : 'white',
                boxShadow: shareCreating ? 'none' : '0 3px 10px rgba(14,165,233,0.35)',
                transition:'all 0.2s' }}>
              {shareCreating ? '⏳' : '➕'} Yangi havola
            </button>
          </div>

          {shareLoading ? (
            <div style={{ fontSize:'calc(12px * var(--fs, 1))', color:'#94a3b8', padding:'8px 0' }}>Yuklanmoqda...</div>
          ) : shareLinks.length === 0 ? (
            <div style={{ fontSize:'calc(12px * var(--fs, 1))', color: isDark ? '#64748b' : '#94a3b8', padding:'6px 0' }}>
              Hozircha havolalar yo'q. "Yangi havola" tugmasini bosing.
            </div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
              {shareLinks.map(lnk => {
                const url = `${window.location.origin}/s/${lnk.token}`
                const exp = new Date(lnk.expires_at)
                const expired = new Date() > exp
                return (
                  <div key={lnk.id} style={{
                    display:'flex', alignItems:'center', gap:10, padding:'8px 12px',
                    borderRadius:11, background: isDark ? '#1e293b' : 'white',
                    border: `1.5px solid ${expired ? '#fca5a5' : (isDark ? '#1e3a5f' : '#bae6fd')}`,
                    opacity: expired ? 0.6 : 1,
                  }}>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:'calc(11.5px * var(--fs, 1))', fontWeight:700,
                        color: isDark ? '#f1f5f9' : '#0f172a',
                        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                        {url}
                      </div>
                      <div style={{ fontSize:'calc(10px * var(--fs, 1))', color: expired ? '#ef4444' : (isDark ? '#64748b' : '#94a3b8'), marginTop:1 }}>
                        {expired ? '⛔ Muddati tugagan' : `✅ Amal qilish muddati: ${exp.toLocaleDateString('uz-UZ')}`}
                        {' · '}👁 {lnk.view_count} marta ko'rildi
                      </div>
                    </div>
                    <button onClick={() => handleCopyLink(lnk.token)}
                      style={{ padding:'5px 10px', borderRadius:8, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700,
                        border:'none', cursor:'pointer',
                        background:'linear-gradient(135deg,#0ea5e9,#6366f1)', color:'white',
                        flexShrink:0 }}>
                      📋 Nusxa
                    </button>
                    <button onClick={() => handleDeleteShareLink(lnk.id)}
                      style={{ padding:'5px 10px', borderRadius:8, fontSize:'calc(11px * var(--fs, 1))', fontWeight:700,
                        border:'1.5px solid #fca5a5', cursor:'pointer',
                        background: isDark ? '#1e293b' : '#fee2e2', color:'#ef4444',
                        flexShrink:0 }}>
                      🗑️
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* List view (mobil yoki toggle) */}
      {viewMode === 'list' && (
        <MobileListView
          rawPersons={rawPersons}
          onPersonClick={handlePersonClick}
          toolbarSearch={search}
          user={user}
        />
      )}

      {/* Canvas — har doim DOM da, lekin list rejimida joy egallamas */}
      <HoverCtx.Provider value={{ hoveredId, connectedIds: hoveredConnectedIds }}>
      <div
        style={{
          flex: viewMode === 'tree' ? 1 : 0,
          minHeight: 0,
          overflow: viewMode === 'tree' ? 'visible' : 'hidden',
          position:'relative',
          opacity: viewMode !== 'tree' ? 0 : (loading ? 0 : 1),
          pointerEvents: viewMode !== 'tree' ? 'none' : 'auto',
          transition: 'opacity 0.45s ease',
          zIndex: viewMode !== 'tree' ? -1 : 0,
        }}
        ref={flowRef}
      >
        <ReactFlow
          nodes={visibleNodes} edges={hoveredEdges}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          minZoom={0.04} maxZoom={2.5}
          attributionPosition="bottom-left"
          onlyRenderVisibleElements={rawPersons.length > 60}
          nodesDraggable={true}
          onNodeDragStop={handleNodeDragStop}
          onNodeMouseEnter={(_e, node) => { if (node.type === 'personNode') setHoveredId(node.id) }}
          onNodeMouseLeave={() => setHoveredId(null)}
          style={{ background: isDark
            ? 'linear-gradient(150deg,#1e1b4b 0%,#1e1433 50%,#1e1428 100%)'
            : 'linear-gradient(150deg,#eef2ff 0%,#f5f0ff 50%,#fdf4ff 100%)' }}
        >
          <Background variant="dots" color={isDark ? '#4f46e580' : '#c7d2fe'} gap={30} size={1.4} />
          {/* Custom silliq Controls */}
          <div style={{
            position: 'absolute', bottom: isMobile ? 66 : 24, left: isMobile ? 10 : 16, zIndex: 5,
            display: 'flex', flexDirection: 'column', gap: isMobile ? 3 : 4,
          }}>
            {[
              { icon: '+', title: "Kattalashtirish",  onClick: () => zoomIn({ duration: 350 }) },
              { icon: '−', title: "Kichiklashtirish", onClick: () => zoomOut({ duration: 350 }) },
              { icon: '⊡', title: "Ekranga moslashtirish", onClick: () => fitView({ padding: 0.12, duration: 700 }) },
            ].map(({ icon, title, onClick }) => (
              <button
                key={icon}
                title={title}
                onClick={onClick}
                className="tree-zoom-btn"
                style={{
                  width: 32, height: 32,
                  borderRadius: 10,
                  border: isDark ? '1.5px solid rgba(99,102,241,0.3)' : '1.5px solid rgba(99,102,241,0.22)',
                  background: isDark ? 'rgba(30,27,75,0.82)' : 'rgba(255,255,255,0.92)',
                  color: isDark ? '#a5b4fc' : '#6366f1',
                  backdropFilter: 'blur(10px)',
                  boxShadow: isDark ? '0 2px 10px rgba(0,0,0,0.4)' : '0 2px 10px rgba(99,102,241,0.15)',
                  cursor: 'pointer',
                  fontSize: icon === '+' || icon === '−' ? 20 : 14,
                  fontWeight: 700,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.15s, border-color 0.15s, transform 0.12s, color 0.15s',
                  lineHeight: 1,
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.background = isDark ? 'rgba(99,102,241,0.55)' : 'rgba(99,102,241,0.12)'
                  e.currentTarget.style.borderColor = '#818cf8'
                  e.currentTarget.style.color = isDark ? '#fff' : '#4f46e5'
                  e.currentTarget.style.transform = 'scale(1.1)'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.background = isDark ? 'rgba(30,27,75,0.82)' : 'rgba(255,255,255,0.92)'
                  e.currentTarget.style.borderColor = isDark ? 'rgba(99,102,241,0.3)' : 'rgba(99,102,241,0.22)'
                  e.currentTarget.style.color = isDark ? '#a5b4fc' : '#6366f1'
                  e.currentTarget.style.transform = 'scale(1)'
                }}
              >
                {icon}
              </button>
            ))}
          </div>
          {!isMobile && (
            <MiniMap
              nodeColor={n => {
                if (n.type === 'coupleNode') return '#f97316'
                if (n.type === 'genLabel')   return '#6366f1'
                return n.data?.gender === 'male' ? '#818cf8' : '#f472b6'
              }}
              nodeStrokeWidth={0}
              maskColor={isDark ? 'rgba(15,23,42,0.72)' : 'rgba(241,245,253,0.72)'}
              style={{
                right: 14, bottom: 120, top: 'auto',
                width: 130, height: 80,
                borderRadius: 12,
                background: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.88)',
                backdropFilter: 'blur(10px)',
                border: isDark ? '1px solid rgba(99,102,241,0.25)' : '1px solid rgba(99,102,241,0.18)',
                boxShadow: isDark
                  ? '0 4px 20px rgba(0,0,0,0.45)'
                  : '0 4px 20px rgba(99,102,241,0.15)',
              }}
            />
          )}
          {/* Mobile: Shajara nomi — faqat mobil ekranda ko'rinadi */}
          {isMobile && !loading && rawPersons.length > 0 && (
            <Panel position="top-center" style={{ marginTop: 8 }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 7,
                background: isDark
                  ? 'rgba(30,27,75,0.88)'
                  : 'rgba(255,255,255,0.92)',
                border: `1.5px solid rgba(99,102,241,0.35)`,
                borderRadius: 20, padding: '5px 14px',
                backdropFilter: 'blur(12px)',
                boxShadow: isDark
                  ? '0 4px 20px rgba(0,0,0,0.5)'
                  : '0 4px 20px rgba(99,102,241,0.18)',
              }}>
                <span style={{ fontSize: 'calc(14px * var(--fs, 1))', lineHeight: 1 }}>🌳</span>
                <span style={{
                  fontSize: 'calc(12px * var(--fs, 1))', fontWeight: 900,
                  background: 'linear-gradient(135deg,#818cf8,#c084fc)',
                  WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                  letterSpacing: '-0.2px', whiteSpace: 'nowrap',
                }}>Matayev &amp; Abdumannonovlar</span>
                <span style={{
                  fontSize: 'calc(9px * var(--fs, 1))', fontWeight: 700, letterSpacing: '0.12em',
                  textTransform: 'uppercase', color: '#f59e0b', opacity: 0.9,
                }}>✦ Shajarasi ✦</span>
              </div>
            </Panel>
          )}

          {focusId && !loading && (
            <Panel position="bottom-center" style={{ marginBottom: 8 }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10,
                background: isDark ? 'rgba(30,20,0,0.92)' : 'rgba(255,255,255,0.96)',
                border: '2px solid #f59e0b',
                borderRadius: 14, padding: '9px 18px',
                boxShadow: '0 4px 24px rgba(245,158,11,0.25)',
                fontSize: 'calc(13px * var(--fs, 1))', fontWeight: 500, whiteSpace: 'nowrap',
                color: isDark ? '#fde68a' : '#92400e',
              }}>
                <span style={{ fontSize: 'calc(16px * var(--fs, 1))' }}>🎯</span>
                <span>
                  <b>Focus rejimi faol.</b>{' '}
                  Chiqish uchun: kartadagi <b>🎯</b> tugmasini bosing yoki
                </span>
                <button
                  onClick={() => { setFocusId(null); lastClickedId.current = null }}
                  style={{
                    padding: '4px 13px', borderRadius: 9, border: '1.5px solid #f59e0b',
                    background: '#f59e0b', color: 'white', fontWeight: 700,
                    cursor: 'pointer', fontSize: 'calc(12px * var(--fs, 1))',
                  }}>
                  ✕ Chiqish
                </button>
              </div>
            </Panel>
          )}
        </ReactFlow>

        {/* ── Mobile FAB: tree view'da shaxs qo'shish tugmasi ── */}
        {isMobile && viewMode === 'tree' && createPortal(
          <button
            onClick={() => navigate('/persons/add')}
            style={{
              position: 'fixed', right: 16, bottom: 80, zIndex: 9998,
              width: 52, height: 52, borderRadius: '50%',
              background: 'linear-gradient(135deg,#6366f1,#7c3aed)',
              border: 'none', cursor: 'pointer', color: 'white',
              fontSize: 'calc(26px * var(--fs, 1))', fontWeight: 900,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 20px rgba(99,102,241,0.55)',
              animation: 'fabBounce 0.4s cubic-bezier(.16,1,.3,1) both',
            }}
            title="Yangi shaxs qo'shish"
          >
            <style>{`
              @keyframes fabBounce {
                from { opacity:0; transform:scale(0.5) }
                to   { opacity:1; transform:scale(1) }
              }
            `}</style>
            +
          </button>,
          document.body
        )}

        {/* ── Deceased stat panels — rendered into document.body so position:fixed works ── */}
        {dimDeceased && extraStats && viewMode === 'tree' && createPortal(
          <>
            <style>{`
              @keyframes statSlideL {
                from { opacity:0; transform:translateY(-50%) translateX(-40px) scale(0.9) }
                to   { opacity:1; transform:translateY(-50%) translateX(0)     scale(1)   }
              }
              @keyframes statSlideR {
                from { opacity:0; transform:translateY(-50%) translateX(40px)  scale(0.9) }
                to   { opacity:1; transform:translateY(-50%) translateX(0)     scale(1)   }
              }
              @keyframes statSlideUp {
                from { opacity:0; transform:translateY(20px) scale(0.92) }
                to   { opacity:1; transform:translateY(0)    scale(1)    }
              }
            `}</style>

            {isMobile ? (
              /* ── MOBIL: ikkala panel pastki qismda yonma-yon, kichik ── */
              <div style={{
                position:'fixed', left:8, right:8, bottom:72,
                zIndex:9999, pointerEvents:'none',
                display:'flex', gap:8,
                animation:'statSlideUp 0.45s cubic-bezier(.16,1,.3,1) both',
              }}>
                <StatPanel compact
                  accent="#22c55e" title="💚 Tiriklar"
                  count={extraStats.aliveCount} pct={extraStats.alivePct}
                  sub1label="👨" sub1val={rawPersons.filter(p=>p.gender==='male'&&!p.death_date&&!p.deceased&&!p.is_deceased).length}
                  sub2label="👩" sub2val={rawPersons.filter(p=>p.gender!=='male'&&!p.death_date&&!p.deceased&&!p.is_deceased).length}
                  extra={extraStats.avgAge ? `~${extraStats.avgAge} yosh` : null}
                  isDark={isDark}
                />
                <StatPanel compact
                  accent="#94a3b8" title="🕯️ Vafot etgan"
                  count={extraStats.deadCount} pct={extraStats.deadPct}
                  sub1label="👨" sub1val={extraStats.deadMales}
                  sub2label="👩" sub2val={extraStats.deadCount - extraStats.deadMales}
                  extra={extraStats.avgDeadAge ? `~${extraStats.avgDeadAge} yosh` : null}
                  isDark={isDark}
                />
              </div>
            ) : (
              <>
                {/* DESKTOP LEFT — Tiriklar */}
                <div style={{
                  position:'fixed', left:190, top:'50%',
                  transform:'translateY(calc(-50% + 54px))',
                  zIndex:9999, pointerEvents:'none',
                  display:'flex', flexDirection:'column', gap:10,
                  animation:'statSlideL 0.55s cubic-bezier(.16,1,.3,1) both',
                }}>
                  <StatPanel
                    accent="#22c55e" title="💚 Tiriklar"
                    count={extraStats.aliveCount} pct={extraStats.alivePct}
                    sub1label="👨 Erkak" sub1val={rawPersons.filter(p=>p.gender==='male'&&!p.death_date&&!p.deceased&&!p.is_deceased).length}
                    sub2label="👩 Ayol"  sub2val={rawPersons.filter(p=>p.gender!=='male'&&!p.death_date&&!p.deceased&&!p.is_deceased).length}
                    extra={extraStats.avgAge ? `O'rtacha yosh: ${extraStats.avgAge}` : null}
                    isDark={isDark}
                  />
                </div>

                {/* DESKTOP RIGHT — Vafot etganlar */}
                <div style={{
                  position:'fixed', right:16, top:'50%',
                  transform:'translateY(calc(-50% + 54px))',
                  zIndex:9999, pointerEvents:'none',
                  display:'flex', flexDirection:'column', gap:10,
                  animation:'statSlideR 0.55s cubic-bezier(.16,1,.3,1) both',
                }}>
                  <StatPanel
                    accent="#94a3b8" title="🕯️ Vafot etganlar"
                    count={extraStats.deadCount} pct={extraStats.deadPct}
                    sub1label="👨 Erkak" sub1val={extraStats.deadMales}
                    sub2label="👩 Ayol"  sub2val={extraStats.deadCount - extraStats.deadMales}
                    extra={extraStats.avgDeadAge ? `O'rtacha umr: ${extraStats.avgDeadAge} yosh` : null}
                    isDark={isDark}
                  />
                </div>
              </>
            )}
          </>,
          document.body
        )}

        {!loading && rawPersons.length === 0 && (
          <TreeEmptyState navigate={navigate} isDark={isDark} />
        )}
      </div>
      </HoverCtx.Provider>
    </div>
  )
}

export default function TreePage() {
  const [rawPersons, setRawPersons] = useState([])
  const [stats, setStats] = useState(null)
  useEffect(() => {
    getTree().then(r => setRawPersons(r.data.nodes.map(n => n.data)))
    getStatistics().then(r => setStats(r.data))
  }, [])
  return (
    <div style={{ height:'100vh' }}>
      <ReactFlowProvider>
        <TreeFlow rawPersons={rawPersons} stats={stats} />
      </ReactFlowProvider>
    </div>
  )
}
